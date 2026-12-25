'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const c4 = require('../games/connect4');
const c4Bot = require('../bots/connect4');

function newState(opts) {
  const s = c4.createState();
  s._options = Object.assign({}, opts);
  c4.initGame(s, 2);
  return s;
}

function emptyBoard() {
  return Array.from({ length: 6 }, () => Array(7).fill(null));
}

function fullNonWinningBoard() {
  // Alternating 2-row blocks: no 4-in-a-row horizontally, vertically, or diagonally
  const b = emptyBoard();
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
      // Shift pattern every 2 rows so neither player connects 4 anywhere
      b[r][c] = (Math.floor(r / 2) + c) % 2;
    }
  }
  return b;
}

test('default options off: pop and bomb refused, drop works identically', () => {
  const s = newState({});
  assert.equal(c4.handleMove({ col: 3 }, s, 0), null);
  assert.equal(s.board[5][3], 0);
  assert.equal(s.currentPlayer, 1);

  assert.equal(c4.handleMove({ type: 'pop', col: 3 }, s, 1), 'c4_pop_disabled');
  assert.equal(c4.handleMove({ type: 'bomb', row: 5, col: 3 }, s, 1), 'c4_bomb_disabled');
  assert.equal(c4.handleMove({ type: 'unknown', col: 0 }, s, 1), 'g_invalid_action');

  const v = c4.playerView(s, 1);
  assert.equal(v.popEnabled, false);
  assert.equal(v.bombEnabled, false);
  assert.deepEqual(v.popMoves, []);
  assert.deepEqual(v.bombMoves, []);
  assert.deepEqual(v.legalMoves, [0, 1, 2, 3, 4, 5, 6]);
});

test('string option values "true" enable pop and bomb', () => {
  const s = newState({ c4Pop: 'true', c4Bomb: 'true' });
  const v = c4.playerView(s, 0);
  assert.equal(v.popEnabled, true);
  assert.equal(v.bombEnabled, true);
  assert.equal(c4.handleMove({ col: 0 }, s, 0), null);
  assert.equal(c4.handleMove({ type: 'bomb', row: 5, col: 0 }, s, 1), null);
  assert.equal(s.board[5][0], null);
  assert.equal(s.bombUsed[1], true);
});

test('playerView before initGame guards unset fields and does not mutate', () => {
  const s = c4.createState();
  s._options = { c4Pop: true, c4Bomb: true };
  const before = JSON.stringify(s);
  const v = c4.playerView(s, 0);
  assert.equal(JSON.stringify(s), before);
  assert.equal(v.board, null);
  assert.deepEqual(v.legalMoves, []);
  assert.deepEqual(v.popMoves, []);
  assert.deepEqual(v.bombMoves, []);
  assert.deepEqual(v.bombUsed, [false, false]);
});

test('pop out validation and gravity shift', () => {
  const s = newState({ c4Pop: true });
  s.board[5][2] = 0;
  s.board[4][2] = 1;
  s.board[3][2] = 0;
  s.board[5][1] = 1;

  assert.equal(c4.handleMove({ type: 'pop', col: 0 }, s, 0), 'c4_cannot_pop');
  assert.equal(c4.handleMove({ type: 'pop', col: 1 }, s, 0), 'c4_cannot_pop');
  assert.equal(c4.handleMove({ type: 'pop', col: 7 }, s, 0), 'c4_invalid_column');

  const v0 = c4.playerView(s, 0);
  assert.deepEqual(v0.popMoves, [2]);
  assert.deepEqual(c4.playerView(s, 1).popMoves, []);

  assert.equal(c4.handleMove({ type: 'pop', col: 2 }, s, 0), null);
  assert.equal(s.board[5][2], 1);
  assert.equal(s.board[4][2], 0);
  assert.equal(s.board[3][2], null);
  assert.equal(s.currentPlayer, 1);
  assert.equal(s.lastMove.type, 'pop');
  assert.equal(s.lastMove.col, 2);
});

test('pop out simultaneous four-in-a-row favors mover; opponent-only gives opponent win', () => {
  // Before pop: row 5 = [1,1,1,0], row 4 = [0,0,0,1], row 3 = [1,1,1,0], row 2 col 3 = 1 (no 4 anywhere)
  // After popping (5,3)=0: row 5 becomes [1,1,1,1] AND row 4 becomes [0,0,0,0]
  const s1 = newState({ c4Pop: true });
  s1.board[5][0] = 1; s1.board[5][1] = 1; s1.board[5][2] = 1; s1.board[5][3] = 0;
  s1.board[4][0] = 0; s1.board[4][1] = 0; s1.board[4][2] = 0; s1.board[4][3] = 1;
  s1.board[3][0] = 1; s1.board[3][1] = 1; s1.board[3][2] = 1; s1.board[3][3] = 0;
  s1.board[2][3] = 1;
  s1.currentPlayer = 0;

  assert.equal(c4.handleMove({ type: 'pop', col: 3 }, s1, 0), null);
  assert.equal(s1.winner, 0);

  // Only seat 1 completes horizontal 4 on row 5 when col 3 pops seat 0
  const s2 = newState({ c4Pop: true });
  s2.board[5][0] = 1; s2.board[5][1] = 1; s2.board[5][2] = 1;
  s2.board[4][3] = 1;
  s2.board[5][3] = 0;
  s2.currentPlayer = 0;

  assert.equal(c4.handleMove({ type: 'pop', col: 3 }, s2, 0), null);
  assert.equal(s2.winner, 1);
});

test('bomb rules: once per game, opponent disc only, simultaneous win favors mover', () => {
  const s = newState({ c4Bomb: true });
  s.board[5][0] = 0; s.board[5][1] = 0; s.board[5][2] = 0;
  s.board[4][3] = 0;
  s.board[5][3] = 1;
  s.board[4][0] = 1; s.board[4][1] = 1; s.board[4][2] = 1;
  s.board[3][3] = 1;

  assert.equal(c4.handleMove({ type: 'bomb', row: 5, col: 0 }, s, 0), 'c4_cannot_bomb');
  assert.equal(c4.handleMove({ type: 'bomb', row: 0, col: 0 }, s, 0), 'c4_cannot_bomb');
  assert.equal(c4.handleMove({ type: 'bomb', row: -1, col: 0 }, s, 0), 'c4_invalid_target');

  assert.equal(c4.handleMove({ type: 'bomb', row: 5, col: 3 }, s, 0), null);
  assert.equal(s.winner, 0);
  assert.equal(s.bombUsed[0], true);

  // Cannot bomb twice in the same game
  const s2 = newState({ c4Bomb: true });
  s2.board[5][0] = 1;
  s2.board[5][1] = 1;
  assert.equal(c4.handleMove({ type: 'bomb', row: 5, col: 0 }, s2, 0), null);
  assert.equal(c4.handleMove({ col: 2 }, s2, 1), null);
  assert.deepEqual(c4.playerView(s2, 0).bombMoves, []);
  assert.equal(c4.handleMove({ type: 'bomb', row: 5, col: 1 }, s2, 0), 'c4_bomb_used');

  // initGame resets bombUsed for best-of-N matches
  c4.initGame(s2, 2);
  assert.deepEqual(s2.bombUsed, [false, false]);
});

test('bomb that only completes opponent 4 gives opponent the win', () => {
  // Before bomb: row 5 = [0,1,0,1], row 4 = [1,1,1,0], row 3 col 3 = 1 (no 4 anywhere).
  // Seat 0 bombs (5,3)=1: row 5 becomes [0,1,0,0] (no 4), row 4 becomes [1,1,1,1] (opponent wins).
  const u = newState({ c4Bomb: true });
  u.board[5][0] = 0; u.board[5][1] = 1; u.board[5][2] = 0; u.board[5][3] = 1;
  u.board[4][0] = 1; u.board[4][1] = 1; u.board[4][2] = 1; u.board[4][3] = 0;
  u.board[3][3] = 1;
  assert.equal(c4.handleMove({ type: 'bomb', row: 5, col: 3 }, u, 0), null);
  assert.equal(u.winner, 1);
});

test('full board continues when pop or bomb is legal, otherwise draws', () => {
  // No options: full board draws on the final drop
  const sDraw = newState({});
  sDraw.board = fullNonWinningBoard();
  sDraw.board[0][6] = null;
  sDraw.currentPlayer = 0;
  assert.equal(c4.handleMove({ col: 6 }, sDraw, 0), null);
  assert.equal(sDraw.winner, -1);

  // Pop enabled and next player has a bottom disc: continues!
  const sPop = newState({ c4Pop: true });
  sPop.board = fullNonWinningBoard();
  sPop.board[0][6] = null;
  sPop.currentPlayer = 0;
  assert.equal(c4.handleMove({ col: 6 }, sPop, 0), null);
  assert.equal(sPop.winner, null);
  assert.equal(sPop.currentPlayer, 1);

  // Bomb enabled and next player has unused bomb: continues!
  const sBomb = newState({ c4Bomb: true });
  sBomb.board = fullNonWinningBoard();
  sBomb.board[0][6] = null;
  sBomb.currentPlayer = 0;
  assert.equal(c4.handleMove({ col: 6 }, sBomb, 0), null);
  assert.equal(sBomb.winner, null);
  assert.equal(sBomb.currentPlayer, 1);

  // Bomb enabled but next player already used bomb (and pop off): draws!
  const sBombSpent = newState({ c4Bomb: true });
  sBombSpent.board = fullNonWinningBoard();
  sBombSpent.board[0][6] = null;
  sBombSpent.bombUsed = [false, true];
  sBombSpent.currentPlayer = 0;
  assert.equal(c4.handleMove({ col: 6 }, sBombSpent, 0), null);
  assert.equal(sBombSpent.winner, -1);
});

test('draw after 200 total moves', () => {
  const s = newState({ c4Pop: true });
  s.moveHistory = Array.from({ length: 199 }, (_, i) => ({ row: 5, col: i % 7, player: i % 2 }));
  s.currentPlayer = 1;
  assert.equal(c4.handleMove({ col: 3 }, s, 1), null);
  assert.equal(s.moveHistory.length, 200);
  assert.equal(s.winner, -1);
});

test('bot finds immediate winning pop and bomb, blocks opponent immediate win, never mutates state', () => {
  // Immediate winning pop (unique winning move: pop col 3 gives seat 0 row 4 [0,0,0,0])
  for (const diff of ['easy', 'normal', 'hard', 'nightmare']) {
    const s = newState({ c4Pop: true, difficulty: diff });
    s.board[5][0] = 1; s.board[5][1] = 1; s.board[5][2] = 1; s.board[5][3] = 0;
    s.board[4][0] = 0; s.board[4][1] = 0; s.board[4][2] = 0; s.board[4][3] = 1;
    s.board[3][0] = 1; s.board[3][1] = 1; s.board[3][2] = 1; s.board[3][3] = 0;
    s.board[2][3] = 1;
    s.currentPlayer = 0;
    const before = JSON.stringify(s);
    const mv = c4Bot.createBot(0).getMove(s);
    assert.equal(JSON.stringify(s), before);
    assert.equal(mv.type, 'pop', diff + ' must choose winning pop');
    assert.equal(mv.col, 3);
    const after = JSON.parse(before);
    assert.equal(c4.handleMove(mv, after, 0), null);
    assert.equal(after.winner, 0, diff + ' must take immediate winning move');
  }

  // Immediate winning bomb (works on playerView without _options)
  for (const diff of ['easy', 'normal', 'hard']) {
    const s = newState({ c4Bomb: true, difficulty: diff });
    s.board[5][0] = 0; s.board[5][1] = 0; s.board[5][2] = 0;
    s.board[4][3] = 0;
    s.board[5][3] = 1;
    s.currentPlayer = 0;
    const v = c4.playerView(s, 0);
    v._options = { difficulty: diff };
    const before = JSON.stringify(v);
    const mv = c4Bot.createBot(0).getMove(v);
    assert.equal(JSON.stringify(v), before);
    assert.equal(mv.type, 'bomb', diff + ' must take immediate winning bomb');
    assert.equal(mv.row, 5);
    assert.equal(mv.col, 3);
  }

  // Hard bot blocks opponent immediate winning drop
  const sBlk = newState({ c4Pop: true, c4Bomb: true, difficulty: 'hard' });
  sBlk.board[5][0] = 1; sBlk.board[5][1] = 1; sBlk.board[5][2] = 1;
  sBlk.board[5][6] = 0;
  sBlk.currentPlayer = 0;
  const mvBlk = c4Bot.createBot(0).getMove(sBlk);
  const copyBlk = JSON.parse(JSON.stringify(sBlk));
  assert.equal(c4.handleMove(mvBlk, copyBlk, 0), null);
  assert.equal(copyBlk.winner, null);
  // Verify opponent (1) has no immediate winning drop/pop/bomb after bot's move
  const v1 = c4.playerView(copyBlk, 1);
  const oppMoves = v1.legalMoves.map((col) => ({ col }))
    .concat(v1.popMoves.map((col) => ({ type: 'pop', col })))
    .concat(v1.bombMoves.map((p) => ({ type: 'bomb', row: p.row, col: p.col })));
  for (const om of oppMoves) {
    const tmp = JSON.parse(JSON.stringify(copyBlk));
    assert.equal(c4.handleMove(om, tmp, 1), null);
    assert.notEqual(tmp.winner, 1, 'hard bot left opponent winning reply: ' + JSON.stringify(om));
  }
});

test('bots finish full games via server state and playerView with options on', () => {
  const configs = [
    { c4Pop: true, difficulty: 'easy' },
    { c4Bomb: true, difficulty: 'normal' },
    { c4Pop: true, c4Bomb: true, difficulty: 'hard' },
  ];
  for (const opts of configs) {
    const s = newState(opts);
    const bots = [c4Bot.createBot(0), c4Bot.createBot(1)];
    for (let step = 0; step < 210 && s.winner === null; step++) {
      const p = s.currentPlayer;
      const input = opts.difficulty === 'normal' ? c4.playerView(s, p) : s;
      const before = JSON.stringify(input);
      const mv = bots[p].getMove(input);
      assert.equal(JSON.stringify(input), before, 'bot must not mutate input');
      assert.ok(mv, 'bot must return a move');
      const err = c4.handleMove(mv, s, p);
      assert.equal(err, null, 'illegal bot move: ' + JSON.stringify(mv) + ' err=' + err);
    }
    assert.notEqual(s.winner, null, 'game must finish for ' + JSON.stringify(opts));
  }
});
