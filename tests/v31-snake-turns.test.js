// Two quick turns in Snake Battle: both count, one step after the other.
const test = require('node:test');
const assert = require('node:assert/strict');
const sb = require('../games/snakebattle');

function start() {
  const s = sb.createState();
  sb.initGame(s, 2); // snake 0 starts at 3,3 and moves right
  s.food = { x: 27, y: 19 };
  return s;
}
const go = (s, ...dirs) => dirs.map((direction) => sb.handleMove({ direction }, s, 0));

test('down and left pressed within one step double back over two steps', () => {
  const s = start();
  assert.deepEqual(go(s, 'down', 'left'), [null, null]);
  sb.tick(s);
  assert.deepEqual([s.snakes[0].direction, s.snakes[0].body[0]], ['down', { x: 3, y: 4 }]);
  sb.tick(s);
  assert.deepEqual([s.snakes[0].direction, s.snakes[0].body[0]], ['left', { x: 2, y: 4 }]);
  sb.tick(s);
  assert.equal(s.snakes[0].direction, 'left');
});

test('a turn can still be taken back, and turning round on the spot stays impossible', () => {
  const s = start();
  assert.deepEqual(go(s, 'left'), ['sb_cannot_reverse']);
  assert.deepEqual(go(s, 'up', 'down'), [null, null]); // changed my mind
  sb.tick(s);
  assert.equal(s.snakes[0].direction, 'down');
  sb.tick(s);
  assert.equal(s.snakes[0].direction, 'down');
  // up, right, then up again: the later wish replaces the one that waits
  const t = start();
  go(t, 'down', 'left', 'right');
  sb.tick(t); sb.tick(t);
  assert.equal(t.snakes[0].direction, 'right');
  assert.ok(t.snakes[0].alive);
});
