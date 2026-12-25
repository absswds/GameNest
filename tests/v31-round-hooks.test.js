'use strict';
// What a game takes along into the next round: the hooks server.js calls on "play again" and "next round".
const test = require('node:test');
const assert = require('node:assert/strict');

for (const id of ['mahjong-sichuan', 'mahjong-cantonese']) {
  const mj = require('../games/' + id);

  test(id + ': the winner deals next, a drawn round passes the deal on', () => {
    const next = (prev, n, ctx) => { const s = mj.createState(); mj.carryOver(prev, s, n, ctx); return [s.dealerIndex, s.roundNumber, s.cumulativeScore]; };
    const prev = { dealerIndex: 3, roundNumber: 2, cumulativeScore: [4, -4, 0, 0] };
    assert.deepEqual(next({ ...prev, winners: [2, 0], winner: 2 }, 4), [2, 3, [4, -4, 0, 0]]);
    assert.deepEqual(next({ ...prev, winner: 1 }, 4), [1, 3, [4, -4, 0, 0]]);
    assert.deepEqual(next({ ...prev, winners: [], winner: -1 }, 4), [0, 3, [4, -4, 0, 0]]);
    // someone left or sat down: new scores, and a dealer who still exists
    assert.deepEqual(next({ ...prev, winner: 3 }, 3), [1, 1, [0, 0, 0]]);
    assert.deepEqual(next({ ...prev, winner: 1 }, 4, { newFaces: true }), [1, 1, [0, 0, 0, 0]]);
  });

  test(id + ': the first round starts at zero with a drawn dealer', () => {
    const seen = new Set();
    for (let i = 0; i < 80; i++) {
      const s = mj.createState();
      mj.firstRound(s, 3);
      mj.initGame(s, 3);
      seen.add(s.dealerIndex);
      assert.deepEqual([s.roundNumber, s.cumulativeScore], [1, [0, 0, 0]]);
    }
    assert.deepEqual([...seen].sort(), [0, 1, 2]);
  });
}

test('mahjong: a finished round is settled once', () => {
  const mj = require('../games/mahjong-cantonese');
  const state = {
    phase: 'over', _variants: 'cantonese', hands: [[], [], []], winner: 1, winInfo: { fan: 3, from: -1 },
    cumulativeScore: [1, 2, 3], dealerIndex: 0, roundNumber: 1,
  };
  const sum = mj.roundEnd(state);
  assert.deepEqual(sum.roundScores, [-3, 6, -3]); // drawn by themselves: both others pay
  assert.deepEqual(state.cumulativeScore, [-2, 8, 0]);
  assert.equal(mj.roundEnd(state), null);
  assert.deepEqual(state.cumulativeScore, [-2, 8, 0]);
});

test('bigtwo: the score goes on while the number of players stays the same', () => {
  const bt = require('../games/bigtwo');
  const go = (prev, n) => { const s = bt.createState(); bt.carryOver(prev, s, n); bt.initGame(s, n); return [s.cumulativeScore, s.roundNumber]; };
  assert.deepEqual(go({ cumulativeScore: [5, 0, -5], roundNumber: 2, winner: 0 }, 3), [[5, 0, -5], 3]);
  assert.deepEqual(go({ cumulativeScore: [5, 0, -5], roundNumber: 2, winner: null }, 3), [[5, 0, -5], 2]);
  assert.deepEqual(go({ cumulativeScore: [5, 0, -5], roundNumber: 2, winner: 0 }, 4), [[0, 0, 0, 0], 1]);
});

test('texas: a new face at the table means a fresh session', () => {
  const tx = require('../games/texas');
  const prev = { winner: 0, chips: [300, 1700], dealer: 0, handNumber: 4 };
  const a = tx.createState(), b = tx.createState();
  assert.equal(tx.carryOver(prev, a, 2, { seats: [0, 1], newFaces: false }), true);
  assert.deepEqual([a.chips, a.handNumber, a.dealer], [[300, 1700], 5, 1]);
  assert.equal(tx.carryOver(prev, b, 2, { seats: [0, 1], newFaces: true }), false);
});

test('twentyfour: next round deals again, after the last one the best player wins', () => {
  const tf = require('../games/twentyfour');
  const s = Object.assign(tf.createState(), { _options: { maxRounds: 3 } });
  tf.initGame(s, 2);
  Object.assign(s, { phase: 'round_end', roundWinner: 1, roundsWon: [0, 1], solutions: ['x'] });
  tf.nextRound(s, 2);
  assert.deepEqual([s.phase, s.currentRound, s.roundWinner, s.roundsWon, s.solutions], ['playing', 2, null, [0, 1], []]);
  Object.assign(s, { phase: 'round_end', currentRound: 3, roundsWon: [1, 2] });
  tf.nextRound(s, 2);
  assert.deepEqual([s.phase, s.winner], ['over', 1]);
});
