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
    const own = Object.getOwnPropertyDescriptor(performance, 'now');
    // Both how long a search takes (CPU time) and how often it looks at the clock; a busy computer blurs the first
    const search = (clock) => {
      let looks = 0, move;
      // defined, not assigned: on Node 18 the inherited method is read-only
      Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => clock(++looks) });
      const from = process.cpuUsage();
      try { move = bot.getMove(state); } finally {
        if (own) Object.defineProperty(performance, 'now', own); else delete performance.now;
      }
      return { move, looks, ms: Math.round(process.cpuUsage(from).user / 1000) };
    };
    const late = search((n) => n * 300); // a clock that says every look at it took 300 ms
    const move = late.move;
    // second, because the bot remembers positions it has searched
    const full = search(() => real.call(performance));
    assert.ok(late.ms < full.ms / 2 || late.looks < full.looks / 10,
      `${late.ms} ms and ${late.looks} looks with the clock run out, ${full.ms} ms and ${full.looks} without`);
    assert.strictEqual(game.handleMove(move, state, 0), null);
  });
}
