'use strict';
// Games decided by points: whoever shares the top score shares the win. It used to go to the lowest seat.
const test = require('node:test');
const assert = require('node:assert/strict');
const crownTop = require('../games/lib/top-seats');

const started = (id, n, options) => {
  const mod = require('../games/' + id);
  const state = mod.createState();
  state._options = options || {};
  state._playerCount = n;
  mod.initGame(state, n);
  assert.equal(state.winners, null, id + ': nobody has won yet');
  return { mod, state };
};

test('everyone on the top score is a winner', () => {
  const of = (scores) => { const s = {}; crownTop(s, scores); return [s.winner, s.winners]; };
  assert.deepEqual(of([1, 5, 5]), [1, [1, 2]]);
  assert.deepEqual(of([7, 5, 5]), [0, [0]]);
  assert.deepEqual(of([0, 0]), [0, [0, 1]]);
  assert.deepEqual(of([]), [0, [0]]);
  assert.deepEqual(of(undefined), [0, [0]]);
});

test('24: level on rounds after the last one', () => {
  const { mod, state } = started('twentyfour', 3);
  state.currentRound = state.maxRounds;
  state.phase = 'round_end';
  state.roundsWon = [1, 2, 2];
  mod.nextRound(state, 3);
  assert.equal(state.phase, 'over');
  assert.deepEqual(mod.playerView(state, 0).winners, [1, 2]);
});

test('Draw & Guess: level on points when the rest have left', () => {
  const { mod, state } = started('drawguess', 3, { mode: 'stage' });
  state.scores = [4, 9, 9];
  mod.onPlayerLeft(state, 0);
  assert.equal(state.winner, null);
  mod.onPlayerLeft(state, 1);
  assert.equal(state.phase, 'gameover');
  assert.deepEqual(mod.playerView(state, 2).winners, [1, 2]);
});

test('Blackjack: level on chips after the last round, the only one with chips, everyone broke', () => {
  const finish = (chips) => {
    const { mod, state } = started('blackjack', 3);
    const hand = (rank) => [{ rank: '10', suit: 's' }, { rank, suit: 'h' }];
    // The last hand of the match: a push for everybody, so the chips stay as they are
    Object.assign(state, {
      round: state.totalRounds, phase: 'play', chips: chips.slice(), bets: [0, 0, 0], currentPlayer: 0,
      hands: [hand('9'), hand('9'), hand('9')], status: ['playing', 'playing', 'playing'], dealerHand: hand('9'),
    });
    for (let i = 0; i < 3; i++) assert.equal(mod.handleMove({ type: 'stand' }, state, i), null);
    assert.equal(state.phase, 'over');
    return mod.playerView(state, 0);
  };
  assert.deepEqual(finish([900, 1300, 1300]).winners, [1, 2]);
  assert.deepEqual(finish([0, 0, 40]).winners, [2]);
  assert.deepEqual(finish([0, 0, 0]).winners, [0, 1, 2]);
});
