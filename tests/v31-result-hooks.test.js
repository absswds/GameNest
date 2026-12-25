'use strict';
// The result screen (renderers' result hooks) and the night score sheet (games/lib/night.js) each decide who won.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resultFor } = require('./result-hooks');
const { winnerSeats } = require('../games/lib/night');

const seats = (n) => Array.from({ length: n }, (_, i) => i);
const rows = (html) => (html.match(/<tr/g) || []).length - 1;

// Every way a finished game can look, one or more per game that signals its winner in its own way
const ENDINGS = {
  oldmaid: [[3, { winner: -1, loser: 1 }]],
  doudizhu: [[3, { winner: -2, landlord: 1 }], [3, { winner: -3, landlord: 1 }],
    [3, { winner: 0, landlord: 0, winners: [0, 2], cumulativeScore: [5, -10, 5] }, 3]],
  texas: [[3, { winner: 2, chips: [0, 0, 900], sessionOver: true, showdownWinners: [0, 2] }, 3]],
  hearts: [[4, { winner: 0, scores: [3, 40, 9, 9], roundScores: [1, 2, 3, 4] }, 4]],
  sanguo: [[4, { winner: -2, winners: [0, 2] }]],
  werewolf: [[4, { winner: -2, roles: ['wolf', 'seer', 'wolf', 'villager'] }], [4, { winner: -3, roles: ['wolf', 'seer', 'wolf', 'villager'] }]],
  undercover: [[4, { winner: -2, roles: ['civilian', 'undercover', 'blank', 'civilian'] }, 4], [4, { winner: -3, roles: ['civilian', 'undercover', 'blank', 'civilian'] }, 4]],
  codewords: [[4, { winner: -2, winners: [0, 2], chiefs: [0, 1], endReason: 'all', turns: [{ team: 0, picks: [{ color: 0 }] }] }, 4]],
  mole: [[4, { winner: -3, winners: [1, 3], endReason: 'missions', roles: ['crew', 'mole', 'lead', 'decoy'], missions: [{ team: [0, 1], ok: false }] }, 4]],
  paodekuai: [[3, { winner: 0, cumulativeScore: [3, -4, 1], roundHistory: [{ round: 1, scores: [3, -4, 1] }] }, 3]],
  guandan: [[4, { winner: -3, roundResult: { finishOrder: [1, 0, 3, 2] } }, 4], [4, { winner: -2, winners: [0, 2] }]],
  quizrace: [[2, { winner: 1, ranking: [{ player: 1, score: 40 }, { player: 0, score: 3 }] }, 2]],
  reflexparty: [[3, { winner: 0, winners: [0, 1], ranking: seats(3).map((p) => ({ player: p, score: 1 })) }, 3],
    [2, { winner: 0, winners: [0, 1], ranking: seats(2).map((p) => ({ player: p, score: 1 })) }, 2]],
  blackjack: [[3, { winner: 0, chips: [1200, 1000, 0] }, 3], [3, { winner: 0, winners: [0, 2], chips: [900, 0, 900] }, 3], [2, { winner: 0, winners: [0, 1], chips: [0, 0] }, 2]],
  drawguess: [[3, { winner: 1, winners: [1, 2], scores: [3, 11, 11] }, 3], [2, { winner: 0, winners: [0, 1], scores: [11, 11] }, 2]],
  twentyfour: [[3, { winner: 0, winners: [0, 2], roundsWon: [2, 1, 2] }, 3], [2, { winner: 0, winners: [0, 1], roundsWon: [0, 0] }, 2]],
  liarsdice: [[3, { winner: 1, diceCounts: [0, 3, 0] }, 3]],
  minigolf: [[3, { winner: 0, winners: [0, 1], course: [{ par: 3 }], scores: [[2], [2], [4]] }, 4]], // plus the line with the par
  bubblegulp: [[2, { winner: 1, winners: [1], players: [{ mass: 3 }, { mass: 30 }] }, 2]],
  charades: [[3, { winner: 0, winners: [0, 1], scores: [4, 4, 1] }, 3], [2, { winner: 0, winners: [0, 1], scores: [4, 4] }, 2]],
  turtlesoup: [[3, { winner: 2, winners: [2], scores: [0, 4, 9] }, 3]],
  minesweeper: [[1, { winner: -2 }]],
  sheeptile: [[1, { winner: -2 }]],
  2048: [[1, { winner: -2 }]],
  sudoku: [[1, { winner: -2 }]],
  numberbomb: [[1, { winner: -2 }]],
  jungle: [[2, { winner: 1, endReason: 'den' }], [2, { winner: -1, endReason: 'repeat' }]],
  monopoly: [[3, { winner: 1, endReason: 'rounds' }]],
  uno: [[3, { winner: 0 }], [3, { winner: 1, hands: [[], [{ id: 'a' }], []], eliminated: [true, false, true], eliminatedOrder: [0, 2], endReason: 'elimination' }, 3]],
};

test('the result screen and the night score sheet name the same winners', () => {
  for (const [game, list] of Object.entries(ENDINGS)) {
    for (const [n, state, tableRows] of list) {
      const shown = seats(n).map((me) => resultFor(game, state, state.winner, me, seats(n).map((i) => ({ index: i }))));
      const won = seats(n).filter((me) => shown[me].outcome === 'win');
      assert.deepEqual(won, winnerSeats(game, state, n).slice().sort(), game + ' ' + JSON.stringify(state));
      assert.equal(new Set(shown.map((r) => r.outcome === 'draw')).size, 1, game + ': a draw is a draw for everyone');
      if (tableRows) assert.equal(rows(shown[0].html), tableRows, game + ': one row per player');
      for (const r of shown) assert.doesNotMatch(r.html + r.sub + r.note, /undefined|NaN/, game);
    }
  }
});

test('every renderer with a result hook has an ending in the list above', () => {
  const dir = path.join(__dirname, '../public/js/renderers');
  const hooked = fs.readdirSync(dir).filter((f) => /^\s+(result|resultNote): |\{ result: /m.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.ok(hooked.length > 15);
  for (const f of hooked) assert.ok(ENDINGS[path.basename(f, '.js')], f);
});

test('a drawn jungle game still says why, a lost solo run says what happened', () => {
  assert.equal(resultFor('jungle', { winner: -1, endReason: 'repeat' }, -1, 0).note, 'jg_end_repeat');
  assert.equal(resultFor('minesweeper', { winner: -2 }, -2, 0).status, 'ms_solo_lost');
  assert.equal(resultFor('texas', { chips: [0, 9], showdownWinners: [1] }, 1, 0).button.hidden, true);
});

test('alone at the table: points are a win, going broke against the blackjack house is not', () => {
  const alone = (game, state) => resultFor(game, Object.assign({ winner: 0, winners: [0] }, state), 0, 0, [{ index: 0 }]).outcome;
  assert.equal(alone('twentyfour', { roundsWon: [3] }), 'win');
  assert.equal(alone('drawguess', { scores: [4] }), 'win');
  assert.equal(alone('blackjack', { chips: [1200] }), 'win');
  assert.equal(alone('blackjack', { chips: [0] }), 'lose');
});
