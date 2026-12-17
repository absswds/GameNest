'use strict';

// Laws of motion the shot simulation must obey, whatever its constants are.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../games/pool');

const { TABLE } = pool;
const R = TABLE.BALL_R;
const speedOf = (b) => Math.hypot(b.vx, b.vy);
const spinOf = (b) => Math.hypot(b.wx, b.wy);
// Twice the kinetic energy per unit mass of a solid ball, side spin included.
const energy = (balls) => balls.reduce((e, b) => (
  e + b.vx * b.vx + b.vy * b.vy + 0.4 * (b.wx * b.wx + b.wy * b.wy + b.s * b.s)
), 0);

// Run a shot and keep a copy of every step: trace[tick][ballId].
function trace(balls, angle, power, opts) {
  const ticks = [];
  const sim = pool.simulateShot(balls, angle, power, {
    recordFrames: false,
    ...opts,
    onTick: (list) => {
      const step = {};
      for (const b of list) step[b.id] = { ...b };
      ticks.push(step);
    },
  });
  return { sim, ticks, hitTick: ticks.findIndex((s) => s[1] && speedOf(s[1]) > 0) };
}

function freshRack() {
  const s = pool.createState();
  pool.initGame(s, 2);
  return s.balls;
}

const twoBalls = (gap, cutOffset) => [
  { id: 0, x: 300, y: 250 },
  { id: 1, x: 300 + 2 * R + gap, y: 250 + (cutOffset || 0) },
];

function travelAfterHit(gap, power, spinY) {
  const { sim, ticks, hitTick } = trace(twoBalls(gap), 0, power, { spinY });
  return sim.balls.find((b) => b.id === 0).x - ticks[hitTick][0].x;
}

describe('Pool physics — conservation laws', () => {
  it('never gains energy, from the break to the last ball stopping', () => {
    for (const opts of [{ isBreak: true }, { spinX: 1, spinY: -1 }, { spinX: -1, spinY: 1 }]) {
      for (let i = 0; i < 5; i++) {
        let last = Infinity;
        pool.simulateShot(freshRack(), -0.02 + i * 0.011, 1, {
          recordFrames: false,
          ...opts,
          onTick: (balls) => {
            const e = energy(balls);
            assert.ok(e <= last * 1.001 + 1e-6, `energy rose from ${last} to ${e}`);
            last = e;
          },
        });
      }
    }
  });

  it('a break leaves the balls with less energy than the cue ball brought', () => {
    const { ticks } = trace(freshRack(), 0.004, 1, { isBreak: true });
    const hit = ticks.findIndex((s) => Object.values(s).some((b) => b.id !== 0 && b.moving));
    const before = energy(Object.values(ticks[hit - 1]));
    const after = energy(Object.values(ticks[hit]));
    assert.ok(after < before, `${after} should be below ${before}`);
    assert.ok(after > before * 0.6, `a hard break keeps most of its energy, got ${after / before}`);
  });

  it('a glancing hit conserves momentum apart from one step of cloth friction', () => {
    const { ticks, hitTick } = trace(twoBalls(60, 15), 0, 0.5);
    const a = ticks[hitTick - 1];
    const b = ticks[hitTick];
    const dpx = b[0].vx + b[1].vx - a[0].vx - a[1].vx;
    const dpy = b[0].vy + b[1].vy - a[0].vy - a[1].vy;
    // Two sliding balls lose at most mu*g*dt each: 770 / 480 = 1.6 units/s.
    assert.ok(Math.hypot(dpx, dpy) < 3.5, `momentum jumped by ${Math.hypot(dpx, dpy)}`);
  });
});

describe('Pool physics — spin and cloth', () => {
  it('a centre hit sends the two balls off at about 90 degrees', () => {
    for (const offset of [10, 14, 18]) {
      const { ticks, hitTick } = trace(twoBalls(4, offset), 0, 0.6);
      const { 0: cue, 1: obj } = ticks[hitTick];
      const cos = (cue.vx * obj.vx + cue.vy * obj.vy) / (speedOf(cue) * speedOf(obj));
      const deg = Math.acos(cos) * 180 / Math.PI;
      assert.ok(deg > 85 && deg < 95, `offset ${offset}: ${deg} degrees`);
    }
  });

  it('stun stops the cue ball, follow carries it on, draw brings it back', () => {
    const stun = travelAfterHit(4, 0.4, 0);
    const follow = travelAfterHit(4, 0.4, 1);
    const draw = travelAfterHit(4, 0.4, -1);
    assert.ok(Math.abs(stun) < 10, `stun moved ${stun}`);
    assert.ok(follow > 60, `follow moved ${follow}`);
    assert.ok(draw < -60, `draw moved ${draw}`);
  });

  it('a draw shot loses its backspin over distance and follows instead', () => {
    const near = travelAfterHit(4, 0.25, -1);
    const far = travelAfterHit(450, 0.4, -1);
    assert.ok(near < -20, `close draw moved ${near}`);
    assert.ok(far > 0, `long draw should roll by the time it arrives, moved ${far}`);
  });

  it('a centre hit slides first, then rolls at about 5/7 of its speed', () => {
    const { ticks } = trace([{ id: 0, x: 100, y: 250 }], 0, 0.4);
    const v0 = 0.4 * TABLE.MAX_SPEED;
    const roll = ticks.findIndex((s) => Math.abs(speedOf(s[0]) - spinOf(s[0])) < 1e-9);
    assert.ok(roll > 5, 'must slide for a while');
    const ratio = speedOf(ticks[roll][0]) / v0;
    assert.ok(Math.abs(ratio - 5 / 7) < 0.05 * 5 / 7, `rolling at ${ratio} of the shot speed`);
  });

  it('backspin turns over until it matches the direction of travel', () => {
    const { ticks } = trace([{ id: 0, x: 100, y: 250 }], 0, 0.4, { spinY: -1 });
    assert.ok(ticks[0][0].wx < 0);
    const roll = ticks.find((s) => Math.abs(s[0].vx - s[0].wx) < 1e-9);
    assert.ok(roll && roll[0].vx > 0 && roll[0].wx > 0);
  });
});

describe('Pool physics — cushions', () => {
  const offRail = (angle, spinX) => {
    const { ticks } = trace([{ id: 0, x: 250, y: 400 }], angle, 0.5, { spinX });
    const i = ticks.findIndex((s) => s[0].vy < 0);
    return { before: ticks[i - 1][0], after: ticks[i][0] };
  };

  it('left and right english kick off the cushion in opposite directions', () => {
    const right = offRail(Math.PI / 2, 1).after.vx;
    const left = offRail(Math.PI / 2, -1).after.vx;
    assert.ok(right < -20 && left > 20, `right ${right}, left ${left}`);
    assert.ok(Math.abs(right + left) < 1e-6, 'mirror images');
  });

  it('without english a cushion only takes speed away along the rail', () => {
    for (const angle of [0.5, 0.9, 1.2, 1.9, 2.5]) {
      const { before, after } = offRail(angle, 0);
      assert.ok(Math.abs(after.vx) <= Math.abs(before.vx) + 1e-9);
      assert.ok(after.vx * before.vx >= 0, 'the rail cannot reverse it');
      assert.ok(Math.abs(after.vy) < Math.abs(before.vy));
    }
  });
});

describe('Pool physics — full-power breaks', () => {
  it('20 breaks keep every ball on the table, never overlapping, and settle in time', () => {
    for (let i = 0; i < 20; i++) {
      let moving = true;
      const sim = pool.simulateShot(freshRack(), -0.03 + i * 0.0031, 1, {
        isBreak: true,
        onTick: (balls) => {
          const on = balls.filter((b) => !b.potted);
          for (let a = 0; a < on.length; a++) {
            const p = on[a];
            assert.ok(p.x >= R && p.x <= TABLE.W - R && p.y >= R && p.y <= TABLE.H - R, `ball ${p.id} left the table`);
            for (let b = a + 1; b < on.length; b++) {
              const d = Math.hypot(p.x - on[b].x, p.y - on[b].y);
              assert.ok(d > 2 * R - 1, `balls ${p.id} and ${on[b].id} overlap: ${d}`);
            }
          }
          moving = on.some((b) => b.moving);
        },
      });
      assert.equal(moving, false, `break ${i} was cut off while balls were rolling`);
      assert.ok(sim.frames.length <= 300);
    }
  });

  it('mirrored breaks open the rack the same way on both sides', () => {
    const count = (angle) => {
      const sim = pool.simulateShot(freshRack(), angle, 1, { isBreak: true, recordFrames: false });
      return sim.railHits.filter((id) => id !== 0).length + sim.potted.length;
    };
    let up = 0;
    let down = 0;
    for (let i = 1; i <= 15; i++) {
      up += count(-i * 0.002);
      down += count(i * 0.002);
    }
    assert.ok(Math.abs(up - down) <= 0.15 * (up + down), `up ${up}, down ${down}`);
  });
});
