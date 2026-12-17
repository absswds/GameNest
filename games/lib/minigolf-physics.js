// games/lib/minigolf-physics.js — deterministic mini golf ball physics.
// One ball, fixed time step, no randomness: the same course + start + angle + power always gives
// the same path. The server simulates every stroke and broadcasts the sampled path; the client only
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

// Simulate one stroke. opts.recordFrames (default true) samples the path for the replay.
// opts.speeds: an array that receives the ball's speed after every tick (tests).
// Returns { x, y, result: 'holed' | 'water' | 'out' | 'stop', frames, ticks, lipOut }.
function simulate(course, startX, startY, angle, power, mIdx, opts) {
  const record = !(opts && opts.recordFrames === false);
  const R = PHYS.BALL_R;
  const DT = PHYS.DT;
  const segs = buildSegments(course, typeof mIdx === 'number' ? mIdx : -1);
  const bumpers = course.bumpers || [];
  const cup = course.cup;
  const p = Math.max(0, Math.min(1, Number(power) || 0));
  let x = startX;
  let y = startY;
  let vx = Math.cos(angle) * p * PHYS.MAX_SPEED;
  let vy = Math.sin(angle) * p * PHYS.MAX_SPEED;
  const frames = record ? [round1(x), round1(y)] : null;
  let result = 'stop';
  let overCup = false;
  let sunk = 0; // how far the ball sank while over the cup, as a share of the depth needed to drop
  const speeds = (opts && opts.speeds) || null;
  let lipOut = 0;
  let ticks = 0;

  for (let tick = 1; tick <= PHYS.MAX_TICKS; tick++) {
    ticks = tick;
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

    // Water ends the stroke at once
    if (anyZone(course.water, x, y)) {
      result = 'water';
      if (record) frames.push(round1(x), round1(y));
      break;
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
        result = 'holed';
        x = cup.x;
        y = cup.y;
        vx = 0;
        vy = 0;
        if (speeds) speeds.push(0);
        if (record) frames.push(round1(x), round1(y));
        break;
      }
      if (!overCup) {
        overCup = true;
        sunk = 0;
        lipOut += 1;
      }
      // Sinking depth grows with (time over the hole)^2, i.e. with (limit / v)^2
      sunk = Math.max(sunk, (limit / s2) * (limit / s2));
      // The unsupported side tips toward the hole: a push across the path, held to the old speed, so
      // it only turns the ball. A slow ball on the edge curls in, a fast one hardly notices.
      const push = (PHYS.CUP_PULL * DT * off) / (PHYS.CUP_R * s2);
      const tx = vx + push * vy;
      const ty = vy - push * vx;
      const keep = s2 / Math.sqrt(tx * tx + ty * ty);
      vx = tx * keep;
      vy = ty * keep;
    } else {
      if (overCup) {
        // Leaving: the sunken ball knocks against the far rim, whose push points back at the middle.
        // It takes a share of the outward speed, which slows the ball and bends an off-centre one
        // around the hole. A share below 1 can never add energy.
        overCup = false;
        const cd = Math.sqrt(cd2);
        const vr = (vx * cdx + vy * cdy) / cd;
        if (vr > 0) {
          const hit = (PHYS.E_RIM * sunk * vr) / cd;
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
    if (speeds) speeds.push(Math.sqrt(vx * vx + vy * vy));

    if (record && tick % PHYS.FRAME_STRIDE === 0) frames.push(round1(x), round1(y));
    if (vx === 0 && vy === 0) {
      // On a slope the push may start it again; with grass friction above every slope's push it stays put.
      const sl = anyZone(course.slopes, x, y);
      if (!sl || Math.hypot(sl.ax, sl.ay) <= PHYS.FRICTION) break;
    }
  }

  if (result === 'stop' && !pointInPolygon(course.boundary || [], x, y)) result = 'out';
  if (record) {
    const n = frames.length;
    if (frames[n - 2] !== round1(x) || frames[n - 1] !== round1(y)) frames.push(round1(x), round1(y));
  }
  return { x, y, result, frames, ticks, lipOut };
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
