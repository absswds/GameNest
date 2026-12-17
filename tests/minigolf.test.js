'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const golf = require('../games/minigolf');
const golfBot = require('../bots/minigolf');
const serverZh = require('../lang/server-zh');
const serverEn = require('../lang/server-en');

const physics = golf.physics;

function newGame(n, options) {
  const s = golf.createState();
  s._options = Object.assign({}, options || {});
  golf.initGame(s, n);
  return s;
}

// Put the game at hole h (0-based) with every ball on the tee.
function goToHole(s, h) {
  s.holeIndex = h;
  s.holeShots = 0;
  const c = s.course[h];
  s.balls = s.balls.map(() => ({ x: c.tee.x, y: c.tee.y, strokes: 0, done: false, holed: false }));
  s.currentPlayer = 0;
}

// A tiny tap away from the cup: never holes, never reaches a hazard.
function tap(s, idx) {
  const c = s.course[s.holeIndex];
  const b = s.balls[idx];
  return { type: 'shot', angle: Math.atan2(b.y - c.cup.y, b.x - c.cup.x), power: 0.02 };
}

describe('Mini golf — physics', () => {
  it('is deterministic: the same stroke gives the same path and result', () => {
    const c = golf.COURSES[7];
    const a = physics.simulate(c, c.tee.x, c.tee.y, 0.3, 0.8, -1);
    const b = physics.simulate(c, c.tee.x, c.tee.y, 0.3, 0.8, -1);
    assert.deepEqual(a, b);
    assert.ok(a.frames.length >= 4);

    const s1 = newGame(2);
    const s2 = JSON.parse(JSON.stringify(s1));
    assert.equal(golf.handleMove({ type: 'shot', angle: 0.1, power: 0.7 }, s1, 0), null);
    assert.equal(golf.handleMove({ type: 'shot', angle: 0.1, power: 0.7 }, s2, 0), null);
    assert.deepEqual(s1, s2);
  });

  it('holes a slow ball and lips out a fast one', () => {
    const open = { boundary: [[0, 0], [1000, 0], [1000, 600], [0, 600]], tee: { x: 100, y: 300 }, cup: { x: 300, y: 300 } };
    // just enough speed to stop ~30 units past the cup: crosses it slowly
    const v = Math.sqrt(2 * physics.PHYS.FRICTION * 230);
    const slow = physics.simulate(open, 100, 300, 0, v / physics.PHYS.MAX_SPEED, -1);
    assert.equal(slow.result, 'holed');
    const fast = physics.simulate(open, 100, 300, 0, 1, -1);
    assert.ok(fast.lipOut >= 1, 'a full-power ball skips over the cup');
  });

  it('moves the gate one notch per stroke on the hole', () => {
    const c = golf.COURSES.find((h) => h.mover);
    assert.ok(c, 'one hole has a moving obstacle');
    const n = physics.moverCount(c);
    assert.ok(n >= 2);
    for (let k = 0; k < 2 * n; k++) assert.equal(physics.moverIndex(c, k), k % n);
    const s = newGame(1);
    const h = golf.COURSES.indexOf(c);
    goToHole(s, h);
    for (let k = 0; k < 3; k++) {
      assert.equal(golf.handleMove(tap(s, 0), s, 0), null);
      assert.equal(s.lastShot.mover, k % n);
    }
  });

  it('every hole stays inside the 1000x600 world with tee and cup on the course', () => {
    assert.equal(golf.COURSES.length, 9);
    for (const c of golf.COURSES) {
      for (const [x, y] of c.boundary) assert.ok(x >= 0 && x <= 1000 && y >= 0 && y <= 600, c.id);
      assert.ok(physics.pointInPolygon(c.boundary, c.tee.x, c.tee.y), c.id + ' tee');
      assert.ok(physics.pointInPolygon(c.boundary, c.cup.x, c.cup.y), c.id + ' cup');
      assert.ok(!physics.anyZone(c.water, c.cup.x, c.cup.y), c.id + ' cup not in water');
      for (const sl of c.slopes || []) assert.ok(Math.hypot(sl.ax, sl.ay) < physics.PHYS.FRICTION, c.id + ' slope lets the ball stop');
    }
    assert.ok(golf.COURSES[0].par <= 3 && golf.COURSES[1].par <= 3);
  });
});

describe('Mini golf — rules', () => {
  it('water costs a penalty stroke and returns the ball to where it was hit from', () => {
    const s = newGame(1);
    const h = golf.COURSES.findIndex((c) => c.id === 'h4');
    goToHole(s, h);
    const tee = Object.assign({}, s.course[h].tee);
    // straight right from the tee runs into the channel below the bridge
    assert.equal(golf.handleMove({ type: 'shot', angle: 0, power: 0.6 }, s, 0), null);
    assert.equal(s.lastShot.result, 'water');
    assert.equal(s.lastShot.penalty, 1);
    assert.equal(s.balls[0].strokes, 2);
    assert.equal(s.balls[0].x, tee.x);
    assert.equal(s.balls[0].y, tee.y);
  });

  it('picks the ball up and scores 7 after the 6th stroke without holing out', () => {
    const s = newGame(1);
    for (let k = 0; k < 5; k++) {
      assert.equal(golf.handleMove(tap(s, 0), s, 0), null);
      assert.equal(s.balls[0].done, false);
    }
    assert.equal(golf.handleMove(tap(s, 0), s, 0), null);
    assert.equal(s.lastShot.pickedUp, true);
    assert.equal(s.scores[0][0], 7);
    assert.equal(s.holeIndex, 1, 'a solo player moves on to the next hole');

    // water on the 5th stroke also ends the hole at 7
    const w = newGame(1);
    const h = golf.COURSES.findIndex((c) => c.id === 'h4');
    goToHole(w, h);
    for (let k = 0; k < 4; k++) golf.handleMove(tap(w, 0), w, 0);
    assert.equal(w.balls[0].strokes, 4);
    w.balls[0].x = w.course[h].tee.x;
    w.balls[0].y = w.course[h].tee.y;
    assert.equal(golf.handleMove({ type: 'shot', angle: 0, power: 0.6 }, w, 0), null);
    assert.equal(w.lastShot.result, 'water');
    assert.equal(w.scores[0][h], 7);
  });

  it('rotates turns among unfinished balls, moves hole by hole and shares a tied win', () => {
    const s = newGame(2, { holes: 3 });
    assert.equal(s.course.length, 3);
    for (let h = 0; h < 3; h++) {
      assert.equal(s.holeIndex, h);
      assert.equal(s.currentPlayer, h % 2, 'the first player rotates hole by hole');
      let p = s.currentPlayer;
      for (let k = 0; k < 12; k++) {
        assert.equal(s.currentPlayer, p);
        assert.equal(golf.handleMove(tap(s, p), s, p), null);
        p = 1 - p;
      }
      assert.equal(s.lastShot.holeDone, true);
    }
    assert.equal(s.phase, 'over');
    assert.deepEqual(golf.totals(s), [21, 21]);
    assert.deepEqual(s.winners, [0, 1]);
    assert.equal(s.winner, 0);
    assert.equal(golf.handleMove(tap(s, 0), s, 0), 'g_game_over');
  });

  it('gives the win to the lowest total and skips players who holed out', () => {
    const s = newGame(2, { holes: 3 });
    // seat 0 holes out at once on every hole, seat 1 taps until picked up
    for (let h = 0; h < 3; h++) {
      while (s.holeIndex === h && s.phase !== 'over') {
        const p = s.currentPlayer;
        const mv = p === 0 ? golfBot.chooseShot(Object.assign({}, s, { _options: { difficulty: 'hard' } }), 0, { exact: true }) : tap(s, 1);
        assert.equal(golf.handleMove(mv, s, p), null);
        if (p === 0 && s.holeIndex === h) {
          if (s.balls[0].done) assert.equal(s.currentPlayer, 1, 'a holed-out ball is skipped');
        }
      }
    }
    assert.equal(s.phase, 'over');
    const t = golf.totals(s);
    assert.ok(t[0] < t[1]);
    assert.deepEqual(s.winners, [0]);
    assert.equal(s.winner, 0);
  });

  it('reads the hole count from state._options and ignores state.options', () => {
    assert.equal(newGame(2, { holes: 3 }).course.length, 3);
    assert.equal(newGame(2, { holes: 6 }).course.length, 6);
    assert.equal(newGame(2, { holes: '6' }).course.length, 6);
    assert.equal(newGame(2, { holes: 4 }).course.length, 9);
    assert.equal(newGame(2).course.length, 9);
    const s = golf.createState();
    s.options = { holes: 3 };
    golf.initGame(s, 2);
    assert.equal(s.course.length, 9);
  });

  it('handleMove returns null or an error key that exists in both server lang files', () => {
    const s = newGame(2);
    const errs = [
      golf.handleMove({ type: 'shot', angle: 0, power: 0.5 }, s, 1),
      golf.handleMove({}, s, 0),
      golf.handleMove({ pass: true }, s, 0),
      golf.handleMove(null, s, 0),
      golf.handleMove({ type: 'shot', angle: 0, power: 0 }, s, 0),
      golf.handleMove({ type: 'shot', angle: 0, power: 1.5 }, s, 0),
      golf.handleMove({ type: 'shot', angle: NaN, power: 0.5 }, s, 0),
      golf.handleMove({ type: 'shot', angle: '1', power: 0.5 }, s, 0),
    ];
    assert.deepEqual(errs, ['g_not_your_turn', 'g_unknown_action', 'g_unknown_action', 'g_unknown_action',
      'mg_invalid_shot', 'mg_invalid_shot', 'mg_invalid_shot', 'mg_invalid_shot']);
    assert.equal(s.shotSeq, 0, 'refused moves change nothing');
    assert.equal(golf.handleMove({ type: 'shot', angle: 0, power: 0.5 }, s, 0), null);
    for (const k of new Set(errs)) {
      assert.equal(typeof serverZh[k], 'string', k);
      assert.equal(typeof serverEn[k], 'string', k);
    }
    for (const k of ['mg_ball_done']) {
      assert.equal(typeof serverZh[k], 'string', k);
      assert.equal(typeof serverEn[k], 'string', k);
    }
  });

  it('botFallback returns a stroke the game accepts', () => {
    const s = newGame(3);
    const p = s.currentPlayer;
    assert.equal(golf.handleMove(golf.botFallback(s, p), s, p), null);
  });

  it('setCurrentActor moves past a ball that is already finished', () => {
    const s = newGame(3);
    s.balls[1].done = true;
    golf.setCurrentActor(s, 1);
    assert.equal(s.currentPlayer, 2);
    assert.equal(golf.getCurrentActor(s), 2);
  });
});

describe('Mini golf — bot', () => {
  it('every hole can be holed out within par + 2', () => {
    for (let h = 0; h < golf.COURSES.length; h++) {
      const s = newGame(1, { difficulty: 'hard' });
      goToHole(s, h);
      while (s.holeIndex === h && s.phase !== 'over') {
        assert.equal(golf.handleMove(golfBot.chooseShot(s, 0, { exact: true }), s, 0), null);
      }
      assert.ok(s.scores[0][h] <= golf.COURSES[h].par + 2, 'hole ' + (h + 1) + ' took ' + s.scores[0][h]);
    }
  });

  it('plays legal strokes from the state without mutating it, on every difficulty', () => {
    for (const difficulty of ['easy', 'normal', 'hard']) {
      const s = newGame(2, { difficulty });
      goToHole(s, 5); // the hole with the moving gate
      golf.handleMove(tap(s, 0), s, 0);
      const before = JSON.stringify(s);
      const mv = golfBot.createBot(1).getMove(s);
      assert.equal(JSON.stringify(s), before);
      assert.equal(mv.type, 'shot');
      assert.equal(golf.handleMove(mv, s, 1), null);
    }
  });

  it('returns null when the game is over or its ball is finished', () => {
    const s = newGame(2);
    s.balls[1].done = true;
    assert.equal(golfBot.createBot(1).getMove(s), null);
    s.phase = 'over';
    s.winner = 0;
    assert.equal(golfBot.createBot(0).getMove(s), null);
  });

  it('waits for the replay before striking', () => {
    const s = newGame(2);
    const before = golf.botDelayMs(s);
    golf.handleMove({ type: 'shot', angle: 0, power: 0.9 }, s, 0);
    assert.ok(golf.botDelayMs(s) > before);
  });
});
