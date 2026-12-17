const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('../games/airhockey');
const { predictX } = require('../bots/airhockey');
const T = game.TABLE;

// Where the puck really is when it reaches lineY, run through the game's own tick with both mallets out of the way.
function realX(puck, lineY) {
  const state = game.createState();
  game.initGame(state, 2);
  state.pause = 0;
  state.mallets.forEach((m) => { m.x = 60; m.y = m === state.mallets[0] ? T.L - 60 : 60; });
  Object.assign(state.puck, puck);
  for (let i = 0; i < 120; i++) {
    game.tick(state);
    if (state.puck.y >= lineY) return state.puck.x;
  }
  return null;
}

test('the air hockey bot foresees bank shots with spin', () => {
  const line = T.L - 200;
  for (const puck of [
    { x: 300, y: 300, vx: 22, vy: 14, spin: 0 },
    { x: 300, y: 300, vx: -22, vy: 14, spin: 0 },
    { x: 400, y: 300, vx: 20, vy: 12, spin: 25 },
    { x: 400, y: 300, vx: 20, vy: 12, spin: -25 },
  ]) {
    const real = realX(puck, line);
    const guess = predictX(puck, line);
    assert.ok(real !== null && guess !== null);
    assert.ok(Math.abs(real - guess) < 8, JSON.stringify(puck) + ' real ' + real + ' guess ' + guess);
  }
});
