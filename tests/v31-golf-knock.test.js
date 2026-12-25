// Mini golf balls hit each other: physics, rules for a ball that was knocked, and the replay data.
const test = require('node:test');
const assert = require('node:assert/strict');
const golf = require('../games/minigolf');
const { PHYS, simulate } = golf.physics;

const FIELD = { boundary: [[0, 0], [1000, 0], [1000, 600], [0, 600]], cup: { x: 900, y: 550 }, tee: { x: 100, y: 300 } };

test('a full hit passes most of the speed on, straight ahead', () => {
  const r = simulate(FIELD, 200, 300, 0, 0.5, -1, { others: [{ x: 300, y: 300 }] });
  const o = r.others[0];
  assert.equal(o.moved, true);
  assert.ok(o.x > 400 && Math.abs(o.y - 300) < 1e-6);
  assert.ok(r.x > 280 && r.x < 320, 'the struck ball nearly stops: ' + r.x);
  assert.equal(r.hits.length, 1);
  assert.ok(o.from > 0 && o.frames.length >= 4);
  // the replay path starts where the ball lay and ends where it stopped
  assert.ok(Math.abs(o.frames[0] - 300) < 30);
  assert.ok(Math.abs(o.frames[o.frames.length - 2] - o.x) < 0.1);
});

test('a glancing hit sends the two apart, no speed is won, and touching balls do not pass through', () => {
  const r = simulate(FIELD, 200, 300, 0, 0.6, -1, { others: [{ x: 300, y: 309 }] });
  assert.ok(r.y < 300 && r.others[0].y > 309);
  const alone = simulate(FIELD, 200, 300, 0, 0.6, -1);
  const rolled = Math.hypot(r.x - 300, r.y - 300) + Math.hypot(r.others[0].x - 300, r.others[0].y - 309);
  assert.ok(rolled <= alone.x - 300 + 20);
  const near = simulate(FIELD, 200, 300, 0, 0.4, -1, { others: [{ x: 218, y: 300 }] });
  assert.ok(near.others[0].x > 260 && near.x < near.others[0].x);
});

test('the fastest stroke cannot jump over a ball', () => {
  for (let x = 220; x < 420; x += 7) {
    const r = simulate(FIELD, 200, 300, 0, 1, -1, { others: [{ x, y: 300 }] });
    assert.equal(r.others[0].moved, true, 'ball at ' + x);
  }
});

test('balls that began on top of each other separate quietly', () => {
  const r = simulate(FIELD, 200, 300, 0, 0.3, -1, { others: [{ x: 203, y: 300 }] });
  assert.equal(r.others[0].moved, false);
  assert.equal(r.x, simulate(FIELD, 200, 300, 0, 0.3, -1).x);
});

function game(course) {
  const s = golf.createState();
  s._options = { holes: 3 };
  golf.initGame(s, 3);
  s.course[0] = Object.assign({ par: 3 }, FIELD, course);
  s.balls[0] = { x: 200, y: 300, strokes: 1, done: false, holed: false };
  return s;
}
const speedFor = (d) => Math.sqrt(2 * PHYS.FRICTION * d) / PHYS.MAX_SPEED;

test('knocked into the cup: holed with the strokes so far', () => {
  const s = game({ cup: { x: 420, y: 300 } });
  s.balls[1] = { x: 320, y: 300, strokes: 2, done: false, holed: false };
  s.balls[2] = { x: 250, y: 300, strokes: 0, done: false, holed: false }; // not struck yet: nothing to hit
  assert.equal(golf.handleMove({ type: 'shot', angle: 0, power: speedFor(260) }, s, 0), null);
  assert.equal(s.balls[1].holed, true);
  assert.equal(s.scores[1][0], 2);
  assert.equal(s.balls[0].strokes, 2);
  assert.deepEqual(s.lastShot.others.map((o) => [o.seat, o.result, o.score]), [[1, 'holed', 2]]);
  assert.equal(s.balls[2].x, 250);
  assert.notEqual(s.currentPlayer, 1);
  assert.ok(golf.botDelayMs(s) > 2000);
});

test('knocked into water: back to where it lay, no penalty', () => {
  const s = game({ water: [{ x: 360, y: 200, w: 100, h: 200 }] });
  s.balls[1] = { x: 320, y: 300, strokes: 2, done: false, holed: false };
  golf.handleMove({ type: 'shot', angle: 0, power: 0.6 }, s, 0);
  assert.equal(s.lastShot.others[0].result, 'water');
  assert.deepEqual([s.balls[1].x, s.balls[1].y, s.balls[1].strokes, s.balls[1].done], [320, 300, 2, false]);
});

test('the hole ends when the last stroke knocks in the only other ball', () => {
  const s = game({ cup: { x: 420, y: 300 } });
  s.balls[0].strokes = 5;
  s.balls[1] = { x: 320, y: 300, strokes: 2, done: false, holed: false };
  s.balls[2].done = true;
  s.scores[2][0] = 4;
  golf.handleMove({ type: 'shot', angle: 0, power: speedFor(260) }, s, 0);
  assert.equal(s.lastShot.pickedUp, true);
  assert.equal(s.lastShot.holeDone, true);
  assert.equal(s.holeIndex, 1);
  assert.deepEqual(s.scores.map((r) => r[0]), [7, 2, 4]);
});
