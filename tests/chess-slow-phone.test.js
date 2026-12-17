'use strict';
// The bots run on the server's only thread, and on Android the server is a phone: a fixed-depth search
// that takes 1 s on a desktop froze the whole room for several seconds there.
const test = require('node:test');
const assert = require('node:assert');

for (const id of ['chess', 'chinesechess']) {
  test(id + ': hard stops searching when the time is up and still plays a legal move', () => {
    const game = require('../games/' + id);
    const state = game.createState({ difficulty: 'hard' });
    state._options = { difficulty: 'hard' };
    if (game.initGame) game.initGame(state, 2);
    const bot = require('../bots/' + id).createBot(0);
    const real = performance.now;
    // a clock that says every look at it took 300 ms
    let fake = 0;
    performance.now = () => (fake += 300);
    let move, took;
    try { const t = real.call(performance); move = bot.getMove(state); took = real.call(performance) - t; } finally { performance.now = real; }
    // second, because the bot remembers positions it has searched
    const t = real.call(performance); bot.getMove(state); const full = real.call(performance) - t;
    assert.ok(took < full / 2, `took ${Math.round(took)} ms with the clock run out, ${Math.round(full)} ms without`);
    assert.strictEqual(game.handleMove(move, state, 0), null);
  });
}
