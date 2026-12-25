'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { toBotState } = require('../bots/lib/bot-state');

const opts = (s, extra) => Object.assign(s, { _options: Object.assign({}, s._options, { difficulty: 'nightmare', botMs: 60 }, extra) });

test('davinci: row odds count every way to fill the row', () => {
  const { _rowOdds } = require('../bots/davinci');
  const loose = new Set([0, 2, 4]); // black 0, 1, 2
  const row = [{ color: 'black' }, { color: 'black' }];
  const odds = _rowOdds(row, [false, false], loose, { black: false, white: false });
  // (0,1) (0,2) (1,2)
  assert.deepEqual(odds[0].map((o) => [o.num, Math.round(o.p * 3)]), [[0, 2], [1, 1]]);
  assert.deepEqual(odds[1].map((o) => [o.num, Math.round(o.p * 3)]), [[1, 1], [2, 2]]);
  row[0].ruledOut = [0];
  const after = _rowOdds(row, [false, false], loose, { black: false, white: false });
  assert.deepEqual(after.map((o) => o.map((x) => x.num)), [[1], [2]]);
});

test('davinci: no level can tell a face-down joker from a number', () => {
  const game = require('../games/davinci'), { createBot } = require('../bots/davinci');
  for (const difficulty of ['easy', 'normal', 'hard', 'nightmare']) {
    let asked = 0;
    for (let i = 0; i < 300; i++) {
      const s = game.createState(); game.initGame(s, 2);
      const num = (color, n) => ({ color, num: n, id: color[0] + n });
      s.tiles = [[num('white', 3), num('white', 8)], [{ color: 'black', num: -1, id: 'joker-0', wild: true, locked: true }]];
      s.numRevealed = [[false, false], [false]]; s.drawnTile = num('white', 5);
      s.phase = 'guess'; s.currentPlayer = 0; s.guessedThisTurn = false; s._options = { difficulty };
      if (createBot(0).getMove(s).guessJoker) asked++;
    }
    assert.ok(asked < 90, difficulty + ' asked for the joker ' + asked + '/300 times');
  }
});

test('battleship: nightmare finishes a wounded ship and never shoots twice', () => {
  const { createBot } = require('../bots/battleship');
  const s = opts({ phase: 'shooting', ships: [[], []], shots: [[{ r: 4, c: 4, result: 'hit' }, { r: 4, c: 5, result: 'hit' }, { r: 4, c: 6, result: 'miss' }], []] });
  assert.deepEqual(createBot(0).getMove(s), { r: 4, c: 3 });
});

test('liarsdice: nightmare works from what its seat can see', () => {
  const game = require('../games/liarsdice'), { createBot } = require('../bots/liarsdice');
  const s = game.createState(); s._options = {}; game.initGame(s, 3);
  const me = s.currentPlayer;
  const view = opts(toBotState('liarsdice', game.playerView(s, me), me));
  assert.equal(game.handleMove(createBot(me).getMove(view), s, me), null);
  // six sixes out of three dice: call it
  s.diceCounts = [1, 1, 1]; s.dice = [[2], [3], [4]]; s.currentPlayer = 0; s.phase = 'playing';
  s.currentBid = { qty: 3, face: 6, player: 2 }; s.bidHistory = [s.currentBid];
  assert.equal(createBot(0).getMove(opts(s)).type, 'challenge');
});

test('exploding-kittens, liarsbar: nightmare works from what its seat can see', () => {
  for (const id of ['exploding-kittens', 'liarsbar']) {
    const game = require('../games/' + id), { createBot } = require('../bots/' + id);
    const s = game.createState(); s._playerCount = 4; s._options = {}; game.initGame(s, 4);
    for (let i = 0; i < 12 && s.winner === null; i++) {
      const me = game.getCurrentActor ? game.getCurrentActor(s) : s.currentPlayer;
      const view = opts(toBotState(id, game.playerView(s, me), me), { botMs: 25 });
      assert.equal(game.handleMove(createBot(me).getMove(view), s, me), null, id);
    }
  }
});

test('exploding-kittens: nightmare does not draw a kitten it has seen on top', () => {
  const game = require('../games/exploding-kittens'), { createBot } = require('../bots/exploding-kittens');
  let checked = 0;
  for (let i = 0; i < 400 && checked < 4; i++) {
    const s = game.createState(); game.initGame(s, 2);
    const skip = s.deck.findIndex((c) => c.type === 'skip'), def = s.hands[0].findIndex((c) => c.type === 'defuse');
    if (skip < 0) continue;
    [s.deck[skip], s.hands[0][def]] = [s.hands[0][def], s.deck[skip]]; // a skip for the defuse
    s.deck.push(...s.deck.splice(s.deck.findIndex((c) => c.type === 'explode'), 1));
    s.peekedCards = s.deck.slice(-3).reverse();
    s._options = { difficulty: 'nightmare', botMs: 80 };
    const m = createBot(0).getMove(s);
    assert.ok(m.cardId && !m.draw, JSON.stringify(m));
    checked++;
  }
  assert.ok(checked > 0);
});

test('mahjong: the fast shanten gives the same numbers as the hard bot', () => {
  const { shantenCounts } = require('../bots/lib/mahjong-eval');
  // plain recursive count, as in bots/mahjong-sichuan.js
  function plain(c, fixed) {
    let best = 8 - 2 * fixed, m = fixed, t = 0, pair = 0;
    (function go(i) {
      while (i < 27 && !c[i]) i++;
      if (i >= 27) { best = Math.min(best, 8 - 2 * m - Math.min(t, 4 - m) - pair); return; }
      const pos = i % 9;
      if (c[i] >= 3) { c[i] -= 3; m++; go(i); m--; c[i] += 3; }
      if (pos <= 6 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; m++; go(i); m--; c[i]++; c[i + 1]++; c[i + 2]++; }
      if (!pair && c[i] >= 2) { pair = 1; c[i] -= 2; go(i); c[i] += 2; pair = 0; }
      if (c[i] >= 2) { c[i] -= 2; t++; go(i); t--; c[i] += 2; }
      if (pos <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; t++; go(i); t--; c[i]++; c[i + 1]++; }
      if (pos <= 6 && c[i + 2]) { c[i]--; c[i + 2]--; t++; go(i); t--; c[i]++; c[i + 2]++; }
      c[i]--; go(i); c[i]++;
    })(0);
    if (!fixed) {
      const kinds = c.filter((x) => x).length, pairs = c.filter((x) => x >= 2).length;
      best = Math.min(best, 6 - pairs + Math.max(0, 7 - kinds));
    }
    return best;
  }
  for (let k = 0; k < 400; k++) {
    const fixed = k % 4, suits = 1 + (k % 3); // one-suit hands reach the deep cases
    const wall = []; for (let i = 0; i < suits * 9; i++) wall.push(i, i, i, i);
    const c = new Array(27).fill(0);
    for (let i = 0; i < 14 - 3 * fixed - (k % 2); i++) c[wall.splice(Math.floor(Math.random() * wall.length), 1)[0]]++;
    assert.equal(shantenCounts(c.slice(), fixed), plain(c, fixed), fixed + ' ' + c.join(''));
  }
});

test('mahjong and rummikub: nightmare plays legal moves from its own view', () => {
  for (const id of ['mahjong-sichuan', 'mahjong-cantonese', 'rummikub']) {
    const game = require('../games/' + id), { createBot } = require('../bots/' + id);
    const n = id === 'rummikub' ? 2 : 4, s = game.createState();
    s._playerCount = n; s._options = {}; s.cumulativeScore = new Array(n).fill(0); s.dealerIndex = 0; s.roundNumber = 1;
    game.initGame(s, n);
    const bots = Array.from({ length: n }, (_, i) => createBot(i));
    for (let i = 0; i < 60 && s.winner === null && s.phase !== 'over'; i++) {
      const me = (game.getCurrentActor && game.getCurrentActor(s)) ?? s.currentPlayer;
      const view = toBotState(id, game.playerView(s, me), me);
      view._options = { ...view._options, difficulty: 'nightmare', botMs: 20 };
      const before = JSON.stringify(view);
      const move = bots[me].getMove(view);
      assert.equal(JSON.stringify(view), before, id + ' must not change the state');
      assert.equal(game.handleMove(move, s, me), null, id + ' ' + JSON.stringify(move).slice(0, 200));
    }
  }
});
