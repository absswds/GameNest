'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const ddz = require('../games/doudizhu');
const bt = require('../games/bigtwo');
const btBot = require('../bots/bigtwo');
const hearts = require('../games/hearts');
const heartsBot = require('../bots/hearts');
const pdk = require('../games/paodekuai');
const { resultFor } = require('./result-hooks');
const blackjack = require('../games/blackjack');

const card = (rank, suit) => ({ rank, suit, id: rank + suit });

test('blackjack playerView exposes clamped msLeft matching deadline', () => {
  const s = blackjack.createState();
  blackjack.initGame(s, 2);
  const v = blackjack.playerView(s, 0);
  assert.equal(typeof v.msLeft, 'number');
  assert.ok(v.msLeft > 10000 && v.msLeft <= 20000);

  s.deadline = 0;
  assert.equal(blackjack.playerView(s, 0).msLeft, 0);
  s.deadline = Date.now() - 5000;
  assert.equal(blackjack.playerView(s, 0).msLeft, 0);
});

test('bigtwo nightmare world bot beats A-2-3-4-5 straight with a higher-suit 5', () => {
  const lastCards = [card('A', 'd'), card('2', 'd'), card('3', 'd'), card('4', 'd'), card('5', 'c')];
  const s = bt.createState();
  s._opened = true;
  s.oneCardRule = false;
  s.hands = [
    [card('A', 'c'), card('2', 'c'), card('3', 'c'), card('4', 'h'), card('5', 'd'), card('5', 's')],
    [card('9', 'd'), card('9', 'h')],
    [card('K', 'd'), card('K', 'h')],
  ];
  s.currentPlayer = 0;
  s.lastPlay = { player: 1, cards: lastCards, play: bt.detectType(lastCards) };
  s.lastPlayPlayer = 1;

  const mv = btBot.createBot(0, true).getMove(s);
  assert.equal(mv.cards.length, 5);
  assert.ok(mv.cards.includes('5s'));
  assert.ok(mv.cards.includes('4h'));
  assert.equal(bt.handleMove(mv, s, 0), null);
});

test('hearts bot does not count the last trick of the previous hand as played', () => {
  const ids = (str) => str.split(' ').map((id) => card(id.slice(0, -1), id.slice(-1)));
  const s = hearts.createState();
  hearts.initGame(s, 4);
  Object.assign(s, { _options: { difficulty: 'hard' }, phase: 'playing', round: 2, trickCount: 0, currentPlayer: 3, lastTrick: null });
  s.hands[3] = ids('6s 8s 9s 10s Qs 3h 3c 4c Qc 5d 6d Qd Ad');
  s.currentTrick = [{ player: 2, card: card('2', 'c') }];
  const fresh = heartsBot.createBot(3).getMove(s);
  s.lastTrick = ids('4d Ac Kc 2d').map((c, player) => ({ player, card: c }));
  assert.deepEqual(heartsBot.createBot(3).getMove(s), fresh);
});

test('hearts keeps the last trick of a hand on show while the next one is dealt', () => {
  const s = hearts.createState();
  hearts.initGame(s, 4);
  Object.assign(s, { phase: 'playing', trickCount: 12, currentPlayer: 0, hands: [[card('3', 'c')], [], [], []] });
  s.currentTrick = ['2', '4', '5'].map((r, i) => ({ player: i + 1, card: card(r, 'c') }));
  assert.equal(hearts.handleMove({ card: '3c' }, s, 0), null);
  assert.deepEqual([s.round, s.phase, s.lastTrick.length], [2, 'passing', 4]);
});

test('run fast: level on points after the last round is a shared win', () => {
  const s = pdk.createState();
  s._options = { rounds: 1 };
  pdk.initGame(s, 3);
  assert.equal(s.winners, null);
  Object.assign(s, {
    hands: [[card('5', 'h')], [card('6', 'h')], [card('9', 'd'), card('9', 'h')]], played: [true, true, true],
    firstCard: null, currentPlayer: 0, cumulativeScore: [0, 4, 0],
  });
  assert.equal(pdk.handleMove({ cards: ['5h'] }, s, 0), null);
  assert.deepEqual([s.cumulativeScore, s.winner, s.winners], [[3, 3, -2], 0, [0, 1]]);
  const seen = [0, 1, 2].map((me) => resultFor('paodekuai', s, s.winner, me));
  assert.deepEqual(seen.map((r) => r.outcome), ['win', 'win', 'lose']);
  assert.equal(seen[2].html.match(/🏆/g).length, 2);
  assert.match(seen[0].html, /chd_result_tie/);
});

test('doudizhu tells how many points each seat won or lost this round', () => {
  const s = ddz.createState();
  s._options = { totalRounds: 5 };
  ddz.initGame(s, 3);
  Object.assign(s, {
    phase: 'playing', landlord: 1, currentPlayer: 1, gameMultiplier: 2, cumulativeScore: [300, -100, -200],
    hands: [[card('4', 's')], [card('3', 's')], [card('5', 's')]],
  });
  assert.equal(ddz.handleMove({ cards: ['3s'] }, s, 1), null);
  assert.equal(s.phase, 'roundEnd');
  assert.deepEqual([s.scores, s.cumulativeScore], [[-200, 400, -200], [100, 300, -400]]);
});

test('bigtwo: someone new at the table starts the running score afresh', () => {
  const prev = { cumulativeScore: [5, 0, -5], roundNumber: 2, winner: 0 };
  const go = (newFaces) => { const s = bt.createState(); bt.carryOver(prev, s, 3, { newFaces }); bt.initGame(s, 3); return s.cumulativeScore; };
  assert.deepEqual(go(false), [5, 0, -5]);
  assert.deepEqual(go(true), [0, 0, 0]);
});
