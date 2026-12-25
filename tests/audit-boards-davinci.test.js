// tests/audit-boards-davinci.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const davinci = require('../games/davinci');

function tile(color, num, id, wild = false) {
  return { color, num, id, wild };
}

function makeBaseState() {
  const state = davinci.createState();
  state.playerCount = 2;
  state.tiles = [
    [tile('black', 3, 'b3'), tile('white', 7, 'w7')],
    [tile('black', 5, 'b5'), tile('white', 9, 'w9')],
  ];
  state.numRevealed = [
    [false, false],
    [false, false],
  ];
  state.eliminated = [false, false];
  state.pool = [];
  state.currentPlayer = 0;
  state.drawnTile = null;
  state.penaltyPlayer = null;
  state.winner = null;
  state.lastGuessResult = null;
  state.initJokerQueue = [];
  return state;
}

test('davinci init_place: rejects non-integer placeIndex', () => {
  const state = makeBaseState();
  const joker = tile('black', 0, 'j0', true);
  state.tiles[0].push(joker);
  state.numRevealed[0].push(false);
  state.phase = 'init_place';
  state.initJokerQueue = [{ playerIdx: 0, jokerTileId: 'j0' }];

  assert.equal(davinci.handleMove({ placeIndex: 1.5 }, state, 0), 'dv_invalid_position');
  assert.equal(davinci.handleMove({ placeIndex: NaN }, state, 0), 'dv_invalid_position');
  assert.equal(state.phase, 'init_place');
  assert.equal(state.initJokerQueue.length, 1);
});

test('davinci place: rejects non-integer placeIndex', () => {
  const state = makeBaseState();
  state.phase = 'place';
  state.drawnTile = tile('black', 0, 'j0', true);

  assert.equal(davinci.handleMove({ placeIndex: NaN }, state, 0), 'dv_invalid_position');
  assert.equal(davinci.handleMove({ placeIndex: 1.5 }, state, 0), 'dv_invalid_position');
  assert.equal(state.phase, 'place');
  assert.equal(state.tiles[0].length, 2);
  assert.ok(state.drawnTile);
});

test('davinci guess: rejects non-integer targetPlayer without throwing', () => {
  const state = makeBaseState();
  state.phase = 'guess';

  assert.equal(davinci.handleMove({ targetPlayer: 0.5, tileIndex: 0, guessNum: 5 }, state, 0), 'dv_invalid_target');
  assert.equal(davinci.handleMove({ targetPlayer: NaN, tileIndex: 0, guessNum: 5 }, state, 0), 'dv_invalid_target');
});

test('davinci guess: rejects non-integer tileIndex', () => {
  const state = makeBaseState();
  state.phase = 'guess';

  assert.equal(davinci.handleMove({ targetPlayer: 1, tileIndex: 1.5, guessNum: 5 }, state, 0), 'dv_invalid_position');
  assert.equal(davinci.handleMove({ targetPlayer: 1, tileIndex: NaN, guessNum: 5 }, state, 0), 'dv_invalid_position');
});
