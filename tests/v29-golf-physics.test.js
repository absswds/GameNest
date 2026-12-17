'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const golf = require('../games/minigolf');
const ah = require('../games/airhockey');

const physics = golf.physics;
const P = physics.PHYS;
const EPS = 1e-6;

// Flat open green, cup in the middle.
const OPEN = { boundary: [[0, 0], [1000, 0], [1000, 600], [0, 600]], tee: { x: 100, y: 300 }, cup: { x: 500, y: 300 } };

// Roll at the cup with the given speed on arrival, `offset` to one side of its middle.
function rollAtCup(speed, offset) {
  const startX = OPEN.cup.x - P.CUP_R - 40;
  const v0 = Math.sqrt(speed * speed + 2 * P.FRICTION * 40);
  const speeds = [];
  const sim = physics.simulate(OPEN, startX, OPEN.cup.y + offset, 0, v0 / P.MAX_SPEED, -1, { speeds });
  return Object.assign(sim, { speeds });
}

// Highest arrival speed that still drops at this offset.
function dropLimit(offset) {
  let best = 0;
  for (let v = 10; v <= 260; v += 2) if (rollAtCup(v, offset).result === 'holed') best = v;
  return best;
}

describe('Mini golf physics', () => {
  it('never gains speed on flat ground, through walls, bumpers, sand and the cup', () => {
    for (const c of golf.COURSES.filter((h) => !h.slopes)) {
      for (let a = 0; a < 40; a++) {
        for (const power of [0.25, 0.6, 1]) {
          const speeds = [];
          physics.simulate(c, c.tee.x, c.tee.y, (a / 40) * Math.PI * 2, power, physics.moverIndex(c, a), { recordFrames: false, speeds });
          let prev = power * P.MAX_SPEED;
          for (const v of speeds) {
            assert.ok(v <= prev + EPS, c.id + ': ' + prev + ' -> ' + v);
            prev = v;
          }
        }
      }
    }
  });

  it('drops an off-centre ball only at a lower speed than a centred one', () => {
    assert.equal(physics.cupMaxSpeed(0), P.CUP_SPEED);
    assert.equal(physics.cupMaxSpeed(P.CUP_R), 0);
    assert.ok(Math.abs(physics.cupMaxSpeed(0.6 * P.CUP_R) - 0.8 * P.CUP_SPEED) < EPS, 'chord shrinks as sqrt(1 - d^2/R^2)');
    const limits = [0, 6, 10, 13].map(dropLimit);
    for (let i = 1; i < limits.length; i++) assert.ok(limits[i] < limits[i - 1], limits.join(' > '));
    assert.ok(Math.abs(limits[0] - P.CUP_SPEED) < 8, 'centre limit ' + limits[0]);
  });

  it('bends a lipped-out ball around the hole and slows it, mirrored on the other side', () => {
    const exit = (offset) => {
      const s = rollAtCup(P.CUP_SPEED * 1.06, offset);
      assert.ok(s.lipOut >= 1);
      assert.notEqual(s.result, 'holed');
      return s.y - (OPEN.cup.y + offset);
    };
    assert.ok(exit(8) < -1, 'passing below the middle bends up');
    assert.ok(exit(-8) > 1, 'passing above the middle bends down');
    assert.ok(Math.abs(exit(8) + exit(-8)) < 1e-6);
    // the same roll with the cup out of the way goes further
    const free = physics.simulate(Object.assign({}, OPEN, { cup: { x: 500, y: 40 } }), 100, 300, 0, 0.7, -1);
    const lipped = physics.simulate(OPEN, 100, 300, 0, 0.7, -1);
    assert.equal(lipped.lipOut, 1);
    assert.ok(lipped.x < free.x);
  });

  it('a wall keeps its restitution and takes a little sideways speed', () => {
    const [vx, vy] = physics.bounce(100, 300, 0, -1, P.E_WALL);
    assert.ok(Math.abs(vy + 300 * P.E_WALL) < EPS);
    assert.ok(vx < 100 && vx >= 100 * (5 / 7) - EPS, 'never past rolling along the wall: ' + vx);
    assert.deepEqual(physics.bounce(0, 300, 0, -1, P.E_WALL).map((v) => Math.round(Math.abs(v))), [0, 216]);
    const graze = physics.bounce(300, 10, 0, -1, P.E_WALL)[0];
    assert.ok(Math.abs(graze - (300 - P.MU_WALL * (1 + P.E_WALL) * 10)) < EPS, 'a graze only loses mu x normal impulse');
  });

  it('gives the same output for the same input', () => {
    for (const c of golf.COURSES) {
      const run = () => physics.simulate(c, c.tee.x, c.tee.y, 0.37, 0.83, physics.moverIndex(c, 1));
      assert.deepEqual(run(), run(), c.id);
    }
  });
});

describe('Air hockey physics', () => {
  const T = ah.TABLE;
  const energy = (p) => (p.vx * p.vx + p.vy * p.vy) / 2 + ((p.spin || 0) * (p.spin || 0)) / 4;

  function table(puck) {
    const s = ah.createState();
    s._options = {};
    ah.initGame(s, 2);
    s.pause = 0;
    s.puck = Object.assign({ spin: 0 }, puck);
    return s;
  }

  it('never gains energy while both mallets stand still', () => {
    for (let k = 0; k < 120; k++) {
      const a = (k / 120) * Math.PI * 2 + 0.01;
      const s = table({ x: 300, y: 500, vx: Math.cos(a) * 36, vy: Math.sin(a) * 36, spin: (k % 7) * 6 - 18 });
      let prev = energy(s.puck);
      for (let t = 0; t < 300; t++) {
        ah.tick(s);
        if (s.pause > 0) break; // a goal: the puck was re-served
        const e = energy(s.puck);
        // the broadcast state is rounded to 0.01 units/tick
        assert.ok(e <= prev + 0.6, 'angle ' + k + ' tick ' + t + ': ' + prev + ' -> ' + e);
        prev = e;
      }
    }
  });

  it('a slanted rail hit costs some sideways speed and sets the puck spinning', () => {
    const s = table({ x: T.PUCK_R + 5, y: 500, vx: -20, vy: 20 });
    s.puck.y = 600;
    ah.tick(s);
    assert.ok(s.puck.vx > 17 && s.puck.vx < 18.1, 'restitution 0.9: ' + s.puck.vx);
    assert.ok(s.puck.vy < 17 && s.puck.vy > 20 * (2 / 3) - 0.2, 'friction: ' + s.puck.vy);
    assert.ok(Math.abs(s.puck.spin) > 3);
  });

  it('spin changes the angle off the rail, and a straight hit without spin stays straight', () => {
    const hit = (spin) => {
      const s = table({ x: T.PUCK_R + 5, y: 600, vx: -20, vy: 0, spin });
      ah.tick(s);
      return s.puck.vy;
    };
    assert.equal(hit(0), 0);
    assert.ok(hit(12) * hit(-12) < 0, 'opposite spin kicks the other way');
    assert.ok(Math.abs(hit(12)) > 1);
  });

  it('drag per second does not depend on the tick: one second keeps exp(-0.213) of the speed', () => {
    const s = table({ x: 300, y: 330, vx: 0, vy: 2 });
    s.mallets[0].x = s.mallets[0].tx = 60;
    s.mallets[1].x = s.mallets[1].tx = 60;
    const n = Math.round(1000 / T.TICK_MS);
    for (let t = 0; t < n; t++) ah.tick(s);
    assert.ok(Math.abs(s.puck.vy - 2 * Math.exp(-0.213)) < 0.12, String(s.puck.vy));
  });
});
