const test = require('node:test');
const assert = require('node:assert/strict');
const cc = require('../games/chinesechess');
const ccBot = require('../bots/chinesechess');
const hint = require('../games/lib/hint');

const ROWS = 10, COLS = 9;

function emptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function makeJieqiState(optVal = true) {
  const s = cc.createState();
  s._options = { xqJieqi: optVal };
  cc.initGame(s, 2);
  return s;
}

function countTypes(pieces) {
  const counts = {};
  for (const p of pieces) counts[p.type] = (counts[p.type] || 0) + 1;
  return counts;
}

test('xqJieqi off preserves standard opening and view', () => {
  const s = cc.createState();
  s._options = {};
  cc.initGame(s, 2);

  assert.equal(s.jieqi, undefined);
  assert.deepEqual(s.board[9][0], { type: 'R', side: 0 });
  assert.deepEqual(s.board[0][0], { type: 'R', side: 1 });
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (s.board[r][c]) assert.equal(s.board[r][c].hidden, undefined);
    }
  }
  const view = cc.playerView(s, 0);
  assert.equal(view.jieqi, undefined);
  assert.equal(view.board[9][0].type, 'R');
});

test('xqJieqi on (boolean or string) places generals face up and shuffles 15 hidden pieces per side', () => {
  const expectedPool = { R: 2, H: 2, E: 2, A: 2, C: 2, P: 5 };
  for (const optVal of [true, 'true']) {
    const s = makeJieqiState(optVal);
    assert.equal(s.jieqi, true);
    assert.deepEqual(s.board[0][4], { type: 'K', side: 1 });
    assert.deepEqual(s.board[9][4], { type: 'K', side: 0 });

    const sidePieces = [[], []];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = s.board[r][c];
        if (!p) continue;
        if (p.type === 'K') {
          assert.equal(!!p.hidden, false);
        } else {
          assert.equal(p.hidden, true);
          assert.ok(p.moveType, 'face-down piece must have moveType');
          sidePieces[p.side].push(p);
        }
      }
    }
    assert.equal(sidePieces[0].length, 15);
    assert.equal(sidePieces[1].length, 15);
    assert.deepEqual(countTypes(sidePieces[0]), expectedPool);
    assert.deepEqual(countTypes(sidePieces[1]), expectedPool);
  }
});

test('face-down piece moves by starting square rule then flips to real identity', () => {
  const s = cc.createState();
  s._options = { xqJieqi: true };
  s.jieqi = true;
  s.board = emptyBoard();
  s.board[0][4] = { type: 'K', side: 1 };
  s.board[9][3] = { type: 'K', side: 0 };
  // Real identity is Pawn, placed on Horse square (9,1)
  s.board[9][1] = { type: 'P', side: 0, hidden: true, moveType: 'H' };

  // Cannot move as Pawn while face down
  assert.equal(cc.handleMove({ from: { row: 9, col: 1 }, to: { row: 8, col: 1 } }, s, 0), 'xq_illegal_move');

  // Moves as Horse to (7,2) and flips
  assert.equal(cc.handleMove({ from: { row: 9, col: 1 }, to: { row: 7, col: 2 } }, s, 0), null);
  assert.equal(s.board[7][2].type, 'P');
  assert.equal(s.board[7][2].hidden, undefined);
  assert.equal(s.board[7][2].moveType, undefined);
  assert.equal(s.board[7][2].revealed, true);
  assert.equal(s.moveHistory[0].piece.wasHidden, true);
  assert.equal(s.moveHistory[0].piece.moveType, 'H');
  assert.equal(s.moveHistory[0].piece.type, 'P');

  // Pass turn with Black king move
  assert.equal(cc.handleMove({ from: { row: 0, col: 4 }, to: { row: 0, col: 5 } }, s, 1), null);

  // Now revealed Pawn cannot move like a Horse
  assert.equal(cc.handleMove({ from: { row: 7, col: 2 }, to: { row: 5, col: 1 } }, s, 0), 'xq_illegal_move');
  // Can move like a Pawn
  assert.equal(cc.handleMove({ from: { row: 7, col: 2 }, to: { row: 6, col: 2 } }, s, 0), null);
});

test('revealed advisors leave palace and revealed elephants cross river; face-down stay restricted', () => {
  // Advisor test
  const sa = cc.createState();
  sa._options = { xqJieqi: true };
  sa.jieqi = true;
  sa.board = emptyBoard();
  sa.board[0][4] = { type: 'K', side: 1 };
  sa.board[9][3] = { type: 'K', side: 0 };
  sa.board[7][3] = { type: 'A', side: 0, hidden: true, moveType: 'A' };

  // Face-down advisor at (7,3) cannot leave palace to (6,2)
  assert.equal(cc.handleMove({ from: { row: 7, col: 3 }, to: { row: 6, col: 2 } }, sa, 0), 'xq_illegal_move');
  // Move inside palace to (8,4) -> flips
  assert.equal(cc.handleMove({ from: { row: 7, col: 3 }, to: { row: 8, col: 4 } }, sa, 0), null);
  assert.equal(sa.board[8][4].revealed, true);
  // Black moves
  assert.equal(cc.handleMove({ from: { row: 0, col: 4 }, to: { row: 0, col: 5 } }, sa, 1), null);
  // Move back to (7,3)
  assert.equal(cc.handleMove({ from: { row: 8, col: 4 }, to: { row: 7, col: 3 } }, sa, 0), null);
  // Black moves
  assert.equal(cc.handleMove({ from: { row: 0, col: 5 }, to: { row: 0, col: 4 } }, sa, 1), null);
  // Now revealed advisor may leave palace to (6,2)
  assert.equal(cc.handleMove({ from: { row: 7, col: 3 }, to: { row: 6, col: 2 } }, sa, 0), null);
  assert.equal(sa.board[6][2].type, 'A');

  // Elephant test
  const se = cc.createState();
  se._options = { xqJieqi: true };
  se.jieqi = true;
  se.board = emptyBoard();
  se.board[0][4] = { type: 'K', side: 1 };
  se.board[9][5] = { type: 'K', side: 0 };
  se.board[5][2] = { type: 'E', side: 0, hidden: true, moveType: 'E' };

  // Face-down elephant cannot cross river to (3,4)
  assert.equal(cc.handleMove({ from: { row: 5, col: 2 }, to: { row: 3, col: 4 } }, se, 0), 'xq_illegal_move');

  // Revealed elephant may cross river if eye is empty
  se.board[5][2] = { type: 'E', side: 0, revealed: true };
  se.board[4][3] = { type: 'P', side: 1, revealed: true }; // block eye
  assert.equal(cc.handleMove({ from: { row: 5, col: 2 }, to: { row: 3, col: 4 } }, se, 0), 'xq_illegal_move');
  se.board[4][3] = null; // clear eye
  assert.equal(cc.handleMove({ from: { row: 5, col: 2 }, to: { row: 3, col: 4 } }, se, 0), null);
  assert.equal(se.board[3][4].type, 'E');
});

test('check, flying general, and flip-into-check work with Jieqi rules', () => {
  // Check by face-down piece using moveType R
  const s1 = cc.createState();
  s1._options = { xqJieqi: true };
  s1.jieqi = true;
  s1.board = emptyBoard();
  s1.board[0][3] = { type: 'K', side: 1 };
  s1.board[9][5] = { type: 'K', side: 0 };
  s1.board[5][3] = { type: 'P', side: 0, hidden: true, moveType: 'R' };
  s1.currentPlayer = 1;
  // Moving down the attacked file stays in check -> illegal
  assert.equal(cc.handleMove({ from: { row: 0, col: 3 }, to: { row: 1, col: 3 } }, s1, 1), 'xq_illegal_move');
  // Stepping off file 3 escapes check -> legal
  assert.equal(cc.handleMove({ from: { row: 0, col: 3 }, to: { row: 0, col: 4 } }, s1, 1), null);

  // Flying general blocked by hidden piece
  const s2 = cc.createState();
  s2._options = { xqJieqi: true };
  s2.jieqi = true;
  s2.board = emptyBoard();
  s2.board[0][4] = { type: 'K', side: 1 };
  s2.board[9][4] = { type: 'K', side: 0 };
  s2.board[5][4] = { type: 'P', side: 0, hidden: true, moveType: 'R' };
  assert.equal(cc.handleMove({ from: { row: 5, col: 4 }, to: { row: 5, col: 3 } }, s2, 0), 'xq_illegal_move');

  // Flipping into check (hidden H square flips to R attacking Black king)
  const s3 = cc.createState();
  s3._options = { xqJieqi: true };
  s3.jieqi = true;
  s3.board = emptyBoard();
  s3.board[0][4] = { type: 'K', side: 1 };
  s3.board[9][5] = { type: 'K', side: 0 };
  s3.board[6][3] = { type: 'R', side: 0, hidden: true, moveType: 'H' };
  assert.equal(cc.handleMove({ from: { row: 6, col: 3 }, to: { row: 4, col: 4 } }, s3, 0), null);
  assert.equal(s3.moveHistory[0].check, true);

  // Check by revealed advisor outside palace
  const s4 = cc.createState();
  s4._options = { xqJieqi: true };
  s4.jieqi = true;
  s4.board = emptyBoard();
  s4.board[0][4] = { type: 'K', side: 1 };
  s4.board[9][5] = { type: 'K', side: 0 };
  s4.board[1][3] = { type: 'A', side: 0, revealed: true };
  s4.board[6][0] = { type: 'P', side: 1, revealed: true };
  s4.currentPlayer = 1;
  // Moving an unrelated pawn while in check from revealed A must be refused
  assert.equal(cc.handleMove({ from: { row: 6, col: 0 }, to: { row: 7, col: 0 } }, s4, 1), 'xq_illegal_move');
});

test('playerView strips all hidden identities (even from owner), and guards unset fields', () => {
  // Safe before initGame / on empty state
  assert.doesNotThrow(() => cc.playerView({}, 0));
  assert.doesNotThrow(() => cc.playerView(cc.createState(), 0));

  const s = makeJieqiState(true);
  const before = JSON.stringify(s);

  for (const seat of [0, 1, -1]) {
    const view = cc.playerView(s, seat);
    assert.equal(view.jieqi, true);
    assert.equal(view._seen, undefined);
    assert.equal(view._plies, undefined);
    assert.equal(view._options, undefined);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = view.board[r][c];
        if (!p) continue;
        if (s.board[r][c].hidden) {
          assert.equal(p.type, '?', `seat ${seat} saw hidden piece at (${r},${c})`);
          assert.equal(p.hidden, true);
          assert.equal(p.moveType, s.board[r][c].moveType);
        }
      }
    }
  }
  assert.equal(JSON.stringify(s), before, 'playerView must not mutate state');
});

test('capturing a face-down piece reveals its identity only to the capturer until game over', () => {
  const s = cc.createState();
  s._options = { xqJieqi: true };
  s.jieqi = true;
  s.board = emptyBoard();
  s.board[0][4] = { type: 'K', side: 1 };
  s.board[9][5] = { type: 'K', side: 0 };
  s.board[5][0] = { type: 'R', side: 0, revealed: true };
  s.board[0][0] = { type: 'C', side: 1, hidden: true, moveType: 'R' };
  s.board[0][1] = { type: 'H', side: 1, hidden: true, moveType: 'H' }; // still face down on board

  assert.equal(cc.handleMove({ from: { row: 5, col: 0 }, to: { row: 0, col: 0 } }, s, 0), null);

  const capturerView = cc.playerView(s, 0);
  const opponentView = cc.playerView(s, 1);
  const spectatorView = cc.playerView(s, -1);

  assert.equal(capturerView.moveHistory[0].captured.type, 'C');
  assert.equal(capturerView.moveHistory[0].captured.wasHidden, true);
  assert.equal(capturerView.moveHistory[0].captured.hidden, undefined);

  assert.equal(opponentView.moveHistory[0].captured.type, '?');
  assert.equal(opponentView.moveHistory[0].captured.hidden, true);
  assert.equal(opponentView.moveHistory[0].captured.moveType, 'R');

  assert.equal(spectatorView.moveHistory[0].captured.type, '?');
  assert.equal(spectatorView.moveHistory[0].captured.hidden, true);

  // Remaining hidden piece on board stays hidden from everyone
  assert.equal(capturerView.board[0][1].type, '?');
  assert.equal(opponentView.board[0][1].type, '?');

  // Once game is over, everything is revealed
  s.winner = 0;
  const endView = cc.playerView(s, 1);
  assert.equal(endView.moveHistory[0].captured.type, 'C');
  assert.equal(endView.board[0][1].type, 'H');
});

test('bot never peeks at hidden identities even when given raw server state', () => {
  const sA = makeJieqiState(true);
  sA._options = { xqJieqi: true, difficulty: 'hard' };
  const sB = structuredClone(sA);

  // Swap hidden real identities on sB while keeping every moveType & position identical
  const hiddenCoords = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (sB.board[r][c] && sB.board[r][c].hidden && sB.board[r][c].side === 0) {
        hiddenCoords.push([r, c]);
      }
    }
  }
  const types = hiddenCoords.map(([r, c]) => sB.board[r][c].type).reverse();
  hiddenCoords.forEach(([r, c], i) => { sB.board[r][c].type = types[i]; });

  const bot = ccBot.createBot(0);
  const beforeA = JSON.stringify(sA);
  const origRandom = Math.random;
  let moveA, moveB, moveView;
  try {
    // hard mode breaks equal-score ties randomly (bots/lib/difficulty.js), so fix Math.random
    // to compare symmetric opening moves like (7,1)->(0,1) vs (7,7)->(0,7) deterministically.
    Math.random = () => 0;
    moveA = bot.getMove(sA);
    moveB = bot.getMove(sB);
    const viewA = cc.playerView(sA, 0);
    viewA._options = { xqJieqi: true, difficulty: 'hard' };
    moveView = bot.getMove(viewA);
  } finally {
    Math.random = origRandom;
  }

  assert.equal(JSON.stringify(sA), beforeA, 'bot must not mutate state');
  assert.deepEqual(moveA, moveB, 'bot decision must not depend on hidden piece identities');
  assert.deepEqual(moveA, moveView, 'bot on full state must match bot on playerView');
});

test('bot handles revealed advisor check legally and supports all difficulties plus hints', () => {
  const s = cc.createState();
  s._options = { xqJieqi: true, difficulty: 'hard' };
  s.jieqi = true;
  s.board = emptyBoard();
  s.board[0][4] = { type: 'K', side: 1 };
  s.board[9][5] = { type: 'K', side: 0 };
  s.board[1][3] = { type: 'A', side: 0, revealed: true };
  s.board[6][0] = { type: 'P', side: 1, revealed: true };
  s.currentPlayer = 1;

  for (const difficulty of ['easy', 'normal', 'hard', 'nightmare']) {
    const view = cc.playerView(s, 1);
    view._options = { xqJieqi: true, difficulty };
    const move = ccBot.createBot(1).getMove(view);
    assert.ok(move && move.from && move.to, `bot (${difficulty}) returned no move`);
    const copy = structuredClone(s);
    assert.equal(cc.handleMove(move, copy, 1), null, `bot (${difficulty}) returned illegal move`);
  }

  const openState = makeJieqiState(true);
  const openView = cc.playerView(openState, 0);
  const suggested = hint.suggest(cc, ccBot, 'chinesechess', openState, openView, 0);
  assert.ok(suggested && suggested.from && suggested.to, 'hint.suggest should return a legal move');
});

test('bots finish a whole Jieqi game from playerView using only legal moves', () => {
  const s = makeJieqiState(true);
  const bots = [ccBot.createBot(0), ccBot.createBot(1)];
  let plies = 0;
  const maxPlies = 300;

  while (s.winner === null && plies < maxPlies) {
    const turn = s.currentPlayer;
    const view = cc.playerView(s, turn);
    view._options = { xqJieqi: true, difficulty: plies % 2 === 0 ? 'hard' : 'normal' };
    const before = JSON.stringify(view);
    const move = bots[turn].getMove(view);
    assert.equal(JSON.stringify(view), before, 'bot must not mutate playerView');
    assert.ok(move, `bot ${turn} returned null at ply ${plies}`);
    assert.equal(cc.handleMove(move, s, turn), null, `illegal move at ply ${plies}: ${JSON.stringify(move)}`);
    plies++;
  }
  assert.ok(s.winner !== null, `game did not finish within ${maxPlies} plies`);
});

// Found by bot-against-bot games: the hard bot checked round and round until the third repetition,
// which loses for the side that keeps checking.
test('hard bot stops checking before the repetition rule beats it', () => {
  const rows = ['...k.....', '.....p...', '.........', '.....rHP.', '.........', '.........', '........P', '.........', '.........', '.p..K....'];
  const s = makeJieqiState();
  s._options.difficulty = 'hard';
  s.board = rows.map((row) => [...row].map((ch) => (ch === '.' ? null : { type: ch.toUpperCase(), side: ch === ch.toUpperCase() ? 0 : 1 })));
  s.currentPlayer = 1;
  const play = (m) => cc.handleMove({ from: { row: +m[0], col: +m[1] }, to: { row: +m[2], col: +m[3] } }, s, s.currentPlayer);
  for (const m of ['3534', '9495', '3435', '9594', '3534', '9495']) assert.equal(play(m), null);
  assert.equal(cc.handleMove(ccBot.createBot(1).getMove(s), s, 1), null);
  assert.equal(s.winner, null);
  assert.notEqual(s.moveHistory.at(-1).check && s.board[3][5]?.type, 'R', 'the rook must not give the same check again');
});
