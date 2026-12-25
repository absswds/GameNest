// games/lib/minigolf-physics.js — deterministic mini golf ball physics.
// Fixed time step, no randomness: the same course + balls + angle + power always gives the same paths. The server simulates every stroke and broadcasts the sampled path; the client only
// replays it, and the bot calls the same function to try candidate strokes.
'use strict';

const PHYS = {
  W: 1000,            // every hole fits in a 1000 x 600 world
  H: 600,
  BALL_R: 9,
  CUP_R: 15,
  MAX_SPEED: 720,     // world units / s at power 1
  MIN_POWER: 0.02,
  FRICTION: 170,      // rolling deceleration on grass (units / s^2)
  SAND_FRICTION: 900, // deceleration inside sand
  CUP_SPEED: 195,     // fastest ball that still drops when it crosses the middle of the cup (units / s)
  CUP_PULL: 300,      // sideways tip toward the hole while the ball hangs over its edge (units / s^2)
  E_RIM: 0.6,         // how hard the far rim stops a ball that has sunk almost deep enough to drop
  E_WALL: 0.72,       // share of the speed into the wall that comes back out
  E_BUMPER: 0.9,
  E_BALL: 0.85,       // two balls: share of the closing speed that comes back as separating speed
  MU_WALL: 0.2,       // sliding friction between ball and wall / bumper
  DT: 1 / 120,
  MAX_TICKS: 120 * 14,
  FRAME_STRIDE: 4,    // 120 Hz / 4 = 30 recorded frames per second
  FPS: 30,
};

function round1(v) {
  return Math.round(v * 10) / 10;
}

function inZone(z, x, y) {
  if (typeof z.r === 'number') {
    const dx = x - z.x;
    const dy = y - z.y;
    return dx * dx + dy * dy <= z.r * z.r;
  }
  return x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
}

function anyZone(list, x, y) {
  if (!Array.isArray(list)) return null;
  for (let i = 0; i < list.length; i++) if (inZone(list[i], x, y)) return list[i];
  return null;
}

function pointInPolygon(pts, x, y) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Number of positions the moving obstacle cycles through (0 when the hole has none).
function moverCount(course) {
  return course && course.mover && Array.isArray(course.mover.positions) ? course.mover.positions.length : 0;
}

// The moving obstacle's position depends only on how many strokes were played on the hole so far.
function moverIndex(course, holeShots) {
  const n = moverCount(course);
  if (!n) return -1;
  const k = Math.max(0, Math.floor(Number(holeShots) || 0));
  return k % n;
}

function moverRect(course, idx) {
  if (idx < 0 || !moverCount(course)) return null;
  const m = course.mover;
  const p = m.positions[idx % m.positions.length];
  return { x: p[0] - m.w / 2, y: p[1] - m.h / 2, w: m.w, h: m.h };
}

function segDist2(s, x, y) {
  const ex = s[2] - s[0];
  const ey = s[3] - s[1];
  const len2 = ex * ex + ey * ey;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - s[0]) * ex + (y - s[1]) * ey) / len2)) : 0;
  const dx = x - (s[0] + t * ex);
  const dy = y - (s[1] + t * ey);
  return dx * dx + dy * dy;
}

// The moving obstacle jumps between strokes, so it can land on a resting ball. Returns where the ball
// lies then: unchanged when they do not touch, otherwise just outside the nearest edge of the block
// where it is clear of walls, bumpers and water.
function pushOutOfMover(course, x, y, mIdx) {
  const r = moverRect(course, mIdx);
  const R = PHYS.BALL_R;
  const EPS = 1e-6; // a ball resting against a wall counts as clear of it
  if (!r) return { x, y };
  const gx = x - Math.max(r.x, Math.min(x, r.x + r.w));
  const gy = y - Math.max(r.y, Math.min(y, r.y + r.h));
  if (gx * gx + gy * gy >= R * R - EPS) return { x, y };
  const walls = buildSegments(course, -1);
  const clear = (p) => pointInPolygon(course.boundary || [], p.x, p.y) &&
    walls.every((s) => segDist2(s, p.x, p.y) >= R * R - EPS) &&
    (course.bumpers || []).every((b) => Math.hypot(p.x - b.x, p.y - b.y) >= b.r + R - EPS) &&
    !anyZone(course.water, p.x, p.y);
  const spots = [
    { x: r.x - R, y },
    { x: r.x + r.w + R, y },
    { x, y: r.y - R },
    { x, y: r.y + r.h + R },
  ].filter(clear);
  const gap = (p) => Math.abs(p.x - x) + Math.abs(p.y - y);
  spots.sort((a, b) => gap(a) - gap(b));
  return spots[0] || { x, y };
}

// All wall segments for a hole: the boundary polygon's edges, interior walls and the moving block.
function buildSegments(course, mIdx) {
  const segs = [];
  const b = course.boundary || [];
  for (let i = 0; i < b.length; i++) {
    const a = b[i];
    const c = b[(i + 1) % b.length];
    segs.push([a[0], a[1], c[0], c[1]]);
  }
  (course.walls || []).forEach((w) => segs.push([w[0], w[1], w[2], w[3]]));
  const r = moverRect(course, mIdx);
  if (r) {
    segs.push([r.x, r.y, r.x + r.w, r.y]);
    segs.push([r.x + r.w, r.y, r.x + r.w, r.y + r.h]);
    segs.push([r.x + r.w, r.y + r.h, r.x, r.y + r.h]);
    segs.push([r.x, r.y + r.h, r.x, r.y]);
  }
  return segs;
}

// Bounce off a surface with outward unit normal (nx, ny); returns the new velocity as [vx, vy].
// Along the normal: restitution e, an impulse of (1 + e) * |vn| per unit of mass. Along the surface:
// Coulomb friction, at most MU_WALL times that impulse, and never more than 2/7 of the sliding speed,
// because then the ball (a solid sphere, I = 2/5 m r^2) already rolls along the wall without slipping.
// Both parts can only take energy out. Course blocks move between strokes, never during one, so the
// wall's own speed is always zero here.
function bounce(vx, vy, nx, ny, e) {
  const vn = vx * nx + vy * ny;
  if (vn >= 0) return [vx, vy];
  const vt = -vx * ny + vy * nx;
  const jn = -(1 + e) * vn;
  const jt = Math.min(PHYS.MU_WALL * jn, (2 / 7) * Math.abs(vt));
  const nvt = vt > 0 ? vt - jt : vt + jt;
  const nvn = vn + jn;
  return [nvn * nx - nvt * ny, nvn * ny + nvt * nx];
}

// Fastest speed at which a ball crossing the cup `offset` away from its middle still drops.
// While over the hole the ball is in free fall for t = chord / v, with chord = 2 * sqrt(R^2 - d^2).
// It drops if it sinks at least its own radius r in that time: g t^2 / 2 >= r, so
// v <= chord * sqrt(g / 2r). Through the middle (d = 0) that is CUP_SPEED, hence for any offset
// v <= CUP_SPEED * sqrt(1 - d^2 / R^2).
function cupMaxSpeed(offset) {
  const q = offset / PHYS.CUP_R;
  return q * q >= 1 ? 0 : PHYS.CUP_SPEED * Math.sqrt(1 - q * q);
}

// One tick for one ball: slope, move, walls, bumpers, water, cup, friction.
function stepBall(env, b) {
  const { course, segs, bumpers } = env;
  const R = PHYS.BALL_R;
  const DT = PHYS.DT;
  const cup = course.cup;
  let { x, y, vx, vy } = b;
  // Slopes push the ball, then it moves
  const slope = anyZone(course.slopes, x, y);
  if (slope) {
    vx += slope.ax * DT;
    vy += slope.ay * DT;
  }
  x += vx * DT;
  y += vy * DT;

  // Walls (segment endpoints act as rounded corners)
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const ex = s[2] - s[0];
    const ey = s[3] - s[1];
    const len2 = ex * ex + ey * ey;
    let t = len2 > 0 ? ((x - s[0]) * ex + (y - s[1]) * ey) / len2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    const cx = s[0] + t * ex;
    const cy = s[1] + t * ey;
    const dx = x - cx;
    const dy = y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 < R * R) {
      const d = Math.sqrt(d2) || 1e-6;
      const nx = dx / d;
      const ny = dy / d;
      x = cx + nx * R;
      y = cy + ny * R;
      if (vx * nx + vy * ny < 0) [vx, vy] = bounce(vx, vy, nx, ny, PHYS.E_WALL);
    }
  }

  // Round bumpers
  for (let i = 0; i < bumpers.length; i++) {
    const bp = bumpers[i];
    const dx = x - bp.x;
    const dy = y - bp.y;
    const minD = bp.r + R;
    const d2 = dx * dx + dy * dy;
    if (d2 < minD * minD) {
      const d = Math.sqrt(d2) || 1e-6;
      const nx = dx / d;
      const ny = dy / d;
      x = bp.x + nx * minD;
      y = bp.y + ny * minD;
      if (vx * nx + vy * ny < 0) [vx, vy] = bounce(vx, vy, nx, ny, PHYS.E_BUMPER);
    }
  }
  b.x = x;
  b.y = y;

  // Water ends this ball's roll at once
  if (anyZone(course.water, x, y)) {
    b.vx = 0;
    b.vy = 0;
    b.moving = false;
    b.result = 'water';
    return;
  }

  const cdx = x - cup.x;
  const cdy = y - cup.y;
  const cd2 = cdx * cdx + cdy * cdy;
  if (cd2 < PHYS.CUP_R * PHYS.CUP_R) {
    // Over the cup there is no grass under the ball: no rolling friction, it only falls
    const s2 = Math.sqrt(vx * vx + vy * vy);
    const off = s2 > 0 ? (cdy * vx - cdx * vy) / s2 : 0; // how far beside the middle it is passing
    const limit = cupMaxSpeed(off);
    if (s2 <= limit) {
      b.x = cup.x;
      b.y = cup.y;
      b.vx = 0;
      b.vy = 0;
      b.moving = false;
      b.result = 'holed';
      return;
    }
    if (!b.overCup) {
      b.overCup = true;
      b.sunk = 0;
      b.lipOut += 1;
    }
    // Sinking depth grows with (time over the hole)^2, i.e. with (limit / v)^2
    b.sunk = Math.max(b.sunk, (limit / s2) * (limit / s2));
    // The unsupported side tips toward the hole: a push across the path, held to the old speed, so
    // it only turns the ball. A slow ball on the edge curls in, a fast one hardly notices.
    const push = (PHYS.CUP_PULL * DT * off) / (PHYS.CUP_R * s2);
    const tx = vx + push * vy;
    const ty = vy - push * vx;
    const keep = s2 / Math.sqrt(tx * tx + ty * ty);
    vx = tx * keep;
    vy = ty * keep;
  } else {
    if (b.overCup) {
      // Leaving: the sunken ball knocks against the far rim, whose push points back at the middle.
      // It takes a share of the outward speed, which slows the ball and bends an off-centre one
      // around the hole. A share below 1 can never add energy.
      b.overCup = false;
      const cd = Math.sqrt(cd2);
      const vr = (vx * cdx + vy * cdy) / cd;
      if (vr > 0) {
        const hit = (PHYS.E_RIM * b.sunk * vr) / cd;
        vx -= hit * cdx;
        vy -= hit * cdy;
      }
    }
    // Rolling friction (sand is much slower)
    const spd = Math.sqrt(vx * vx + vy * vy);
    const fr = (anyZone(course.sand, x, y) ? PHYS.SAND_FRICTION : PHYS.FRICTION) * DT;
    if (spd <= fr) {
      vx = 0;
      vy = 0;
    } else {
      const k = (spd - fr) / spd;
      vx *= k;
      vy *= k;
    }
  }
  b.vx = vx;
  b.vy = vy;
  if (vx === 0 && vy === 0) {
    // On a slope the push may start it again; with grass friction above every slope's push it stays put.
    const sl = anyZone(course.slopes, x, y);
    b.moving = !!sl && Math.hypot(sl.ax, sl.ay) > PHYS.FRICTION;
  }
}

// Two balls of the same weight: along the line between them they swap most of their speed, across it
// nothing changes. Balls that lay on top of each other when the stroke began (one was put back where it
// was hit from, or both are at the tee) pass through until they are clear of each other.
function collide(a, b, apart, key, hits, tick) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const min = 2 * PHYS.BALL_R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) { apart[key] = true; return; }
  if (!apart[key]) return;
  const d = Math.sqrt(d2);
  const nx = d > 0 ? dx / d : 1;
  const ny = d > 0 ? dy / d : 0;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (closing > 0) {
    const jn = ((1 + PHYS.E_BALL) / 2) * closing;
    a.vx -= jn * nx;
    a.vy -= jn * ny;
    b.vx += jn * nx;
    b.vy += jn * ny;
    if (hits) hits.push({ f: tick / PHYS.FRAME_STRIDE, v: Math.round(closing) });
  }
  a.moving = true; // even a ball that was only nudged goes through the walls check again
  b.moving = true;
}

// Simulate one stroke. opts.recordFrames (default true) samples the paths for the replay.
// opts.others: [{ x, y }] the other balls lying on the hole; they can be hit and roll away.
// opts.speeds: an array that receives the struck ball's speed after every tick (tests).
// Returns { x, y, result: 'holed' | 'water' | 'out' | 'stop', frames, ticks, lipOut, others, hits }.
// `others` matches opts.others: { x, y, result, moved, from, frames }, frames starting at replay frame
// `from` and null for a ball that stayed. `hits`: { f: replay frame, v: closing speed } per knock.
function simulate(course, startX, startY, angle, power, mIdx, opts) {
  const record = !(opts && opts.recordFrames === false);
  const speeds = (opts && opts.speeds) || null;
  const env = { course, segs: buildSegments(course, typeof mIdx === 'number' ? mIdx : -1), bumpers: course.bumpers || [] };
  const p = Math.max(0, Math.min(1, Number(power) || 0));
  const make = (x, y) => ({ x, y, vx: 0, vy: 0, moving: false, moved: false, result: null, overCup: false, sunk: 0, lipOut: 0, from: 0, frames: null });
  const me = make(startX, startY);
  me.vx = Math.cos(angle) * p * PHYS.MAX_SPEED;
  me.vy = Math.sin(angle) * p * PHYS.MAX_SPEED;
  me.moving = true;
  me.moved = true;
  if (record) me.frames = [round1(me.x), round1(me.y)];
  const balls = [me];
  for (const o of (opts && opts.others) || []) balls.push(make(o.x, o.y));
  const many = balls.length > 1;
  const apart = {}; // pairs that have been clear of each other since the stroke began
  for (let i = 0; i < balls.length; i++) {
    // touching is clear: a ball lying against this one is hit, not passed
    for (let k = i + 1; k < balls.length; k++) apart[i * 8 + k] = Math.hypot(balls[i].x - balls[k].x, balls[i].y - balls[k].y) > 2 * PHYS.BALL_R - 1;
  }
  const hits = [];
  let ticks = 0;

  for (let tick = 1; tick <= PHYS.MAX_TICKS; tick++) {
    ticks = tick;
    let moving = false;
    for (const b of balls) if (b.moving) stepBall(env, b);
    if (speeds && me.result !== 'water') speeds.push(Math.sqrt(me.vx * me.vx + me.vy * me.vy));
    if (many) {
      for (let i = 0; i < balls.length; i++) {
        for (let k = i + 1; k < balls.length; k++) {
          if (balls[i].result || balls[k].result) continue;
          const key = i * 8 + k;
          if (balls[i].moving || balls[k].moving) collide(balls[i], balls[k], apart, key, record ? hits : null, tick);
        }
      }
    }
    for (const b of balls) {
      if (b.moving) moving = true;
      if (!record) { if (b.moving) b.moved = true; continue; }
      if (b.moving && !b.moved) {
        // set rolling just now: its path starts with where it lay, at the last recorded frame
        b.moved = true;
        b.from = Math.floor(tick / PHYS.FRAME_STRIDE);
        b.frames = [];
      }
      if (!b.moved || b.ended) continue;
      if (b.result) {
        b.ended = true;
        b.frames.push(round1(b.x), round1(b.y));
      } else if (tick % PHYS.FRAME_STRIDE === 0) b.frames.push(round1(b.x), round1(b.y));
    }
    if (!moving) break;
  }

  for (const b of balls) {
    if (!b.result) b.result = pointInPolygon(course.boundary || [], b.x, b.y) ? 'stop' : 'out';
    if (!record || !b.moved) continue;
    const f = b.frames;
    if (f[f.length - 2] !== round1(b.x) || f[f.length - 1] !== round1(b.y)) f.push(round1(b.x), round1(b.y));
    // a ball that lay still while another one was rolling has the same point many times at its end
    while (many && f.length > 4 && f[f.length - 1] === f[f.length - 3] && f[f.length - 2] === f[f.length - 4]) f.length -= 2;
  }
  const others = balls.slice(1).map((b) => ({ x: b.x, y: b.y, result: b.result, moved: b.moved, from: b.from, frames: b.frames }));
  return { x: me.x, y: me.y, result: me.result, frames: me.frames, ticks, lipOut: me.lipOut, others, hits };
}

module.exports = {
  PHYS,
  inZone,
  anyZone,
  pointInPolygon,
  moverCount,
  moverIndex,
  moverRect,
  buildSegments,
  pushOutOfMover,
  bounce,
  cupMaxSpeed,
  simulate,
};
