// games/lib/pool-physics.js — Shared deterministic 2D billiards physics
//
// Every ball is a rigid solid sphere (I = 2/5 m R^2). Besides its velocity v it
// carries w, the surface speed its horizontal spin would give it if it rolled
// without slipping, and s, the surface speed of its side spin at the equator.
// Follow, draw, stun and the 5/7 slide-to-roll slowdown all come out of cloth
// friction acting on the slip v - w; nothing is scripted per shot.
// Scale of the pool table: 1000 units = 2.54 m, so 1 m is about 394 units.
'use strict';

const DEFAULT_TABLE = {
  W: 1000,
  H: 500,
  BALL_R: 14,
  HEAD_STRING_X: 177,
  FOOT_SPOT_X: 750,
  FOOT_SPOT_Y: 250,
  MAX_SPEED: 1700,    // about 4.3 m/s
  BREAK_SPEED: 3100,  // about 8 m/s, a real power break; a table without it breaks at MAX_SPEED
  MIN_POWER: 0.05,
  MAX_POWER: 1.0,
  POCKETS: [
    { id: 0, x: 0, y: 0, r: 23 },
    { id: 1, x: 500, y: -3, r: 20 },
    { id: 2, x: 1000, y: 0, r: 23 },
    { id: 3, x: 0, y: 500, r: 23 },
    { id: 4, x: 500, y: 503, r: 20 },
    { id: 5, x: 1000, y: 500, r: 23 },
  ],
};

// Shared by both tables. Accelerations are in units/s^2.
const MU_SLIDE = 770;        // sliding friction, mu ~ 0.2
const MU_ROLL = 100;         // rolling resistance, mu ~ 0.026 (a slowish cloth)
const SPIN_DECAY = 110;      // side spin lost to the contact patch, ~10 rad/s^2
const SIDE_SPIN = 0.8;       // side spin of a full-english hit, relative to shot speed
const E_BALL = 0.95;
const E_RAIL = 0.87;
const MU_RAIL = 0.2;
const STOP_SPEED = 3;
const DT = 1 / 480;          // a 3100 break moves 6.5 units a step, under half a ball radius
const FRAME_STRIDE = 16;     // 30 frames per second
const MAX_FRAMES = 300;
const MAX_TICKS = (MAX_FRAMES - 1) * FRAME_STRIDE; // ~10 s, so every tick has a frame to land in
const MAX_CONTACTS = 400;    // per step; a full-power break peaks well below this
const TOUCHING = 0.8;         // gap that still counts as a frozen rack (balls are racked 0.6 apart)
const SQUEEZE_STEPS = 24;     // integration steps per half contact period

// Cushion response along one axis. `vn` / `vt` name the normal and tangential
// velocity; `sigma` is the sign side spin has at that cushion's contact point.
function hitRail(b, vn, vt, wn, sigma) {
  const impact = Math.abs(b[vn]);
  b[vn] *= -E_RAIL;
  // Friction stops the slip at the contact (2/7 of it goes into v) unless the
  // cushion cannot grip that hard.
  const grip = MU_RAIL * (1 + E_RAIL) * impact;
  const dv = Math.max(-grip, Math.min(grip, (2 / 7) * (b[vt] + sigma * b.s)));
  b[vt] -= dv;
  b.s -= sigma * 2.5 * dv;
  b[wn] = 0;
}

// How long ago (within this step) two overlapping, approaching balls touched;
// -1 if they do not overlap or are already separating.
function timeSinceTouch(a, b, minD2) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = dx * dx + dy * dy - minD2;
  if (c >= 0) return -1;
  const rx = b.vx - a.vx;
  const ry = b.vy - a.vy;
  const along = dx * rx + dy * ry;
  if (along >= 0) return -1;
  const rr = rx * rx + ry * ry;
  return Math.min(DT, (along + Math.sqrt(along * along - rr * c)) / rr);
}

// Two balls meeting on their own: swap momentum along the line of centres.
function bounce(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
  const nx = dx / d;
  const ny = dy / d;
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn >= 0) return;
  const imp = -(1 + E_BALL) * vn * 0.5;
  a.vx -= imp * nx;
  a.vy -= imp * ny;
  b.vx += imp * nx;
  b.vy += imp * ny;
}

// A hit on balls that touch each other. All contacts squeeze at the same time,
// so treat each one as a stiff spring that gives back E_BALL^2 of the energy it
// stored, and integrate until everything has sprung apart. The contact is far
// shorter than a step, so positions stay put and only the result matters, not
// the stiffness: time is measured in contact half-periods.
function squeeze(group, reach) {
  const pairs = [];
  for (let i = 0; i < group.length; i++) {
    for (let j = i + 1; j < group.length; j++) {
      const a = group[i];
      const b = group[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
      if (d < reach) pairs.push({ a, b, nx: dx / d, ny: dy / d, depth: 0 });
    }
  }
  const h = 1 / SQUEEZE_STEPS;
  const k = Math.PI * Math.PI / 2; // reduced mass 1/2, half-period 1
  const giveBack = E_BALL * E_BALL;
  for (let step = 0; step < 40 * SQUEEZE_STEPS; step++) {
    let busy = false;
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      const vn = (p.b.vx - p.a.vx) * p.nx + (p.b.vy - p.a.vy) * p.ny;
      p.depth = Math.max(0, p.depth - vn * h);
      p.force = p.depth > 0 ? k * p.depth * (vn < 0 ? 1 : giveBack) * h : 0;
      if (p.depth > 0) busy = true;
    }
    if (!busy) break;
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      if (p.force === 0) continue;
      p.a.vx -= p.force * p.nx;
      p.a.vy -= p.force * p.ny;
      p.b.vx += p.force * p.nx;
      p.b.vy += p.force * p.ny;
    }
  }
}

// Every ball linked to a or b through a chain of touching balls.
function touchingGroup(simBalls, a, b, reach) {
  const group = [a, b];
  for (let i = 0; i < group.length; i++) {
    for (let j = 0; j < simBalls.length; j++) {
      const o = simBalls[j];
      if (o.potted || group.includes(o)) continue;
      const dx = o.x - group[i].x;
      const dy = o.y - group[i].y;
      if (dx * dx + dy * dy < reach * reach) group.push(o);
    }
  }
  return group;
}

// Rewind to the moment a and b touched so the normal is exact, resolve the
// hit, then replay the rest of the step with the new velocities.
function collide(simBalls, a, b, back, minD) {
  const reach = minD + TOUCHING;
  const group = touchingGroup(simBalls, a, b, reach);
  for (let i = 0; i < group.length; i++) {
    group[i].x -= group[i].vx * back;
    group[i].y -= group[i].vy * back;
  }
  if (group.length === 2) bounce(a, b);
  else squeeze(group, reach);
  for (let i = 0; i < group.length; i++) {
    const o = group[i];
    o.x += o.vx * back;
    o.y += o.vy * back;
    if (o.vx !== 0 || o.vy !== 0) o.moving = true;
  }
}

// Remove leftover overlap by moving the balls, never by adding speed.
function separate(a, b, minD) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
  if (d >= minD) return;
  const push = (minD - d) * 0.5 / d;
  a.x -= push * dx;
  a.y -= push * dy;
  b.x += push * dx;
  b.y += push * dy;
}

// One step of cloth friction. Returns false once the ball is at rest.
function applyCloth(b) {
  const decay = SPIN_DECAY * DT;
  b.s = Math.abs(b.s) <= decay ? 0 : b.s - Math.sign(b.s) * decay;

  const ux = b.vx - b.wx;
  const uy = b.vy - b.wy;
  const slip = Math.sqrt(ux * ux + uy * uy);
  if (slip > 3.5 * MU_SLIDE * DT) {
    const k = MU_SLIDE * DT / slip;
    b.vx -= k * ux;
    b.vy -= k * uy;
    b.wx += 2.5 * k * ux;
    b.wy += 2.5 * k * uy;
    return true;
  }
  const rx = (5 * b.vx + 2 * b.wx) / 7;
  const ry = (5 * b.vy + 2 * b.wy) / 7;
  const spd = Math.sqrt(rx * rx + ry * ry);
  const keep = spd <= STOP_SPEED ? 0 : Math.max(0, 1 - MU_ROLL * DT / spd);
  b.vx = b.wx = rx * keep;
  b.vy = b.wy = ry * keep;
  return keep > 0;
}

function defaultBallType(id) {
  if (id === 0) return 'cue';
  if (id === 8) return 'eight';
  if (id >= 1 && id <= 7) return 'solid';
  return 'stripe';
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function encodeFrame(simBalls) {
  const frame = [];
  for (let i = 0; i < simBalls.length; i++) {
    const b = simBalls[i];
    if (!b.potted) {
      frame.push(b.id, round1(b.x), round1(b.y));
    }
  }
  return frame;
}

function framesEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function simulateShot(balls, angle, power, opts) {
  const table = (opts && opts.table) || DEFAULT_TABLE;
  const getBallType = (opts && opts.ballType) || defaultBallType;
  const recordFrames = opts && opts.recordFrames !== undefined ? !!opts.recordFrames : true;
  const cueSpinX = Math.max(-1, Math.min(1, Number(opts && opts.spinX) || 0));
  const cueSpinY = Math.max(-1, Math.min(1, Number(opts && opts.spinY) || 0));
  // Test hook: called with the live simulation balls after every step.
  const onTick = opts && typeof opts.onTick === 'function' ? opts.onTick : null;

  const simBalls = balls.map((b) => ({
    id: b.id,
    x: b.x,
    y: b.y,
    vx: 0,
    vy: 0,
    wx: 0,
    wy: 0,
    s: 0,
    moving: false,
    potted: !!b.potted,
    type: b.type || getBallType(b.id),
    value: b.value,
  }));

  const clampedPower = Math.max(0, Math.min(table.MAX_POWER, Number(power) || 0));
  const cue = simBalls.find((b) => b.id === 0);
  if (cue && !cue.potted) {
    const isBreak = !!(opts && opts.isBreak === true);
    const speed = clampedPower * ((isBreak && table.BREAK_SPEED) || table.MAX_SPEED);
    cue.vx = Math.cos(angle) * speed;
    cue.vy = Math.sin(angle) * speed;
    cue.wx = cueSpinY * cue.vx;
    cue.wy = cueSpinY * cue.vy;
    cue.s = cueSpinX * speed * SIDE_SPIN;
    cue.moving = speed > 0;
  }

  let firstHit = null;
  const potted = [];
  const railHitIds = new Set();
  let railAfterContact = false;
  const frames = recordFrames ? [encodeFrame(simBalls)] : [];
  let ticks = 0;

  const { W, H, BALL_R, POCKETS } = table;
  const minD = 2 * BALL_R;
  const minD2 = minD * minD;
  const n = simBalls.length;

  for (let tick = 1; tick <= MAX_TICKS; tick++) {
    ticks = tick;

    // 1. Integrate positions
    for (let i = 0; i < n; i++) {
      const b = simBalls[i];
      if (!b.moving) continue;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
    }

    // 2. Pocket check BEFORE cushions
    for (let i = 0; i < n; i++) {
      const b = simBalls[i];
      if (b.potted) continue;
      for (let k = 0; k < POCKETS.length; k++) {
        const p = POCKETS[k];
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        if (dx * dx + dy * dy < p.r * p.r) {
          b.potted = true;
          b.moving = false;
          b.vx = b.vy = b.wx = b.wy = b.s = 0;
          potted.push(b.id);
          break;
        }
      }
    }

    // 3. Cushion collisions
    for (let i = 0; i < n; i++) {
      const b = simBalls[i];
      if (!b.moving) continue;
      let hit = false;
      if (b.x < BALL_R) {
        b.x = BALL_R;
        if (b.vx < 0) { hitRail(b, 'vx', 'vy', 'wx', 1); hit = true; }
      } else if (b.x > W - BALL_R) {
        b.x = W - BALL_R;
        if (b.vx > 0) { hitRail(b, 'vx', 'vy', 'wx', -1); hit = true; }
      }
      if (b.y < BALL_R) {
        b.y = BALL_R;
        if (b.vy < 0) { hitRail(b, 'vy', 'vx', 'wy', -1); hit = true; }
      } else if (b.y > H - BALL_R) {
        b.y = H - BALL_R;
        if (b.vy > 0) { hitRail(b, 'vy', 'vx', 'wy', 1); hit = true; }
      }
      if (hit) {
        railHitIds.add(b.id);
        if (firstHit !== null) railAfterContact = true;
      }
    }

    // 4. Ball-ball collisions
    // The hit crosses a packed rack within one step, so resolve contacts in the
    // order they happened. Array order would make one side of the rack open
    // more than the other.
    let overlapping = true;
    for (let c = 0; overlapping && c < MAX_CONTACTS; c++) {
      overlapping = false;
      let earliest = -1;
      let hitA = null;
      let hitB = null;
      for (let i = 0; i < n; i++) {
        const a = simBalls[i];
        if (a.potted) continue;
        for (let j = i + 1; j < n; j++) {
          const b = simBalls[j];
          if (b.potted || (!a.moving && !b.moving)) continue;
          const dx = b.x - a.x;
          if (dx >= minD || dx <= -minD) continue;
          const dy = b.y - a.y;
          if (dx * dx + dy * dy >= minD2) continue;
          overlapping = true;
          const back = timeSinceTouch(a, b, minD2);
          if (back > earliest) {
            earliest = back;
            hitA = a;
            hitB = b;
          }
        }
      }
      if (!hitA) break;
      if (firstHit === null) {
        if (hitA === cue) firstHit = hitB.id;
        else if (hitB === cue) firstHit = hitA.id;
      }
      collide(simBalls, hitA, hitB, earliest, minD);
    }
    if (overlapping) {
      for (let i = 0; i < n; i++) {
        const a = simBalls[i];
        if (a.potted) continue;
        for (let j = i + 1; j < n; j++) {
          const b = simBalls[j];
          if (!b.potted && (a.moving || b.moving)) separate(a, b, minD);
        }
      }
    }

    // 5. Cloth friction & stop check
    let anyMoving = false;
    for (let i = 0; i < n; i++) {
      const b = simBalls[i];
      if (b.potted) continue;
      // A contact may have nudged a ball into the cushion. One still heading
      // that way gets its rail hit on the next step.
      b.x = Math.max(BALL_R, Math.min(W - BALL_R, b.x));
      b.y = Math.max(BALL_R, Math.min(H - BALL_R, b.y));
      if (!b.moving) continue;
      b.moving = applyCloth(b);
      if (b.moving) anyMoving = true;
    }

    if (onTick) onTick(simBalls);

    if (recordFrames && tick % FRAME_STRIDE === 0) {
      frames.push(encodeFrame(simBalls));
    }

    if (!anyMoving) break;
  }

  const outBalls = simBalls.map((b) => {
    const out = {
      id: b.id,
      x: b.x,
      y: b.y,
      potted: b.potted,
      type: b.type,
    };
    if (b.value !== undefined) out.value = b.value;
    return out;
  });

  if (recordFrames) {
    const finalFrame = encodeFrame(simBalls);
    if (!framesEqual(frames[frames.length - 1], finalFrame)) frames.push(finalFrame);
  }

  return {
    balls: outBalls,
    firstHit,
    potted,
    frames,
    ticks,
    railHits: Array.from(railHitIds),
    railAfterContact,
  };
}

function isValidBallSpot(balls, x, y, ignoreBallId, table) {
  const t = table || DEFAULT_TABLE;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const minX = t.BALL_R + 1;
  const maxX = t.W - t.BALL_R - 1;
  const minY = t.BALL_R + 1;
  const maxY = t.H - t.BALL_R - 1;
  if (x < minX || x > maxX || y < minY || y > maxY) return false;

  const minDist = 2 * t.BALL_R + 1;
  const minDist2 = minDist * minDist;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b || b.potted || b.id === ignoreBallId) continue;
    const dx = x - b.x;
    const dy = y - b.y;
    if (dx * dx + dy * dy < minDist2) return false;
  }
  return true;
}

module.exports = {
  DEFAULT_TABLE,
  MAX_FRAMES,
  round1,
  encodeFrame,
  framesEqual,
  simulateShot,
  isValidBallSpot,
};
