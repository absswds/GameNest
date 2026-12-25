'use strict';

// Mini golf bot: tries a fan of angles x powers with the game's own physics, scores where each
// stroke ends by the walking distance to the cup (a grid path around walls and water, so doglegs
// work), then refines around the best few. Reads state only, never writes it.
const golf = require('../games/minigolf');
const { pickFor, getDifficulty } = require('./lib/difficulty');

const physics = golf.physics;
const PHYS = physics.PHYS;

// bot-tier-eval --dup (2026-12-22): hard vs normal 69%, normal vs easy 90%, hard vs easy 99% (n=40), with AIM_NOISE below
// Scores are in world units of path distance (a hole-out is worth HOLED_BONUS).
const PICK = {
  temp: { easy: 80, normal: 20 },
  maxLoss: { easy: 320, normal: 80 },
};

// Even the bot cannot strike perfectly: the chosen stroke is shaken by up to this much
// (angle in radians, power as a fraction of itself), roughly like a steady human hand.
const AIM_NOISE = {
  easy: { angle: 0.12, power: 0.24 },
  normal: { angle: 0.065, power: 0.14 },
  hard: { angle: 0.045, power: 0.1 },
};

const CELL = 10;
const GW = Math.ceil(PHYS.W / CELL);
const GH = Math.ceil(PHYS.H / CELL);
const HOLED_BONUS = 2000;
const WATER_PENALTY = 450;
const SAND_PENALTY = 60;
const GIFT_PENALTY = 200; // knocking a rival into the cup

const fieldCache = new Map();

function segCross(ax, ay, bx, by, s) {
  const cx = s[0], cy = s[1], dx = s[2], dy = s[3];
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

// Walking distance from every grid cell to the cup (Dijkstra, 8 neighbours). Walls block moves,
// water and anything outside the boundary are impassable, sand costs double. The moving block is
// ignored (its gap moves anyway).
function distanceField(course) {
  const key = JSON.stringify([course.boundary, course.walls, course.water, course.sand, course.bumpers, course.cup]);
  if (fieldCache.has(key)) return fieldCache.get(key);
  const segs = physics.buildSegments(course, -1);
  const pass = new Uint8Array(GW * GH);
  const cost = new Float32Array(GW * GH);
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const x = gx * CELL + CELL / 2;
      const y = gy * CELL + CELL / 2;
      const i = gy * GW + gx;
      let ok = physics.pointInPolygon(course.boundary, x, y) && !physics.anyZone(course.water, x, y);
      if (ok) {
        for (const b of course.bumpers || []) if (Math.hypot(x - b.x, y - b.y) < b.r) { ok = false; break; }
      }
      pass[i] = ok ? 1 : 0;
      cost[i] = physics.anyZone(course.sand, x, y) ? 2 : 1;
    }
  }
  const dist = new Float64Array(GW * GH).fill(Infinity);
  const cgx = Math.min(GW - 1, Math.max(0, Math.floor(course.cup.x / CELL)));
  const cgy = Math.min(GH - 1, Math.max(0, Math.floor(course.cup.y / CELL)));
  const start = cgy * GW + cgx;
  dist[start] = 0;
  // simple binary heap of [d, i]
  const heap = [[0, start]];
  const push = (item) => {
    heap.push(item);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      const t = heap[p]; heap[p] = heap[k]; heap[k] = t; k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        const t = heap[m]; heap[m] = heap[k]; heap[k] = t; k = m;
      }
    }
    return top;
  };
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const gx = i % GW, gy = (i - gx) / GW;
    const x0 = gx * CELL + CELL / 2, y0 = gy * CELL + CELL / 2;
    for (const [ddx, ddy] of DIRS) {
      const nx = gx + ddx, ny = gy + ddy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const j = ny * GW + nx;
      if (!pass[j]) continue;
      const x1 = nx * CELL + CELL / 2, y1 = ny * CELL + CELL / 2;
      let blocked = false;
      for (let s = 0; s < segs.length; s++) if (segCross(x0, y0, x1, y1, segs[s])) { blocked = true; break; }
      if (blocked) continue;
      const nd = d + CELL * Math.hypot(ddx, ddy) * (cost[i] + cost[j]) / 2;
      if (nd < dist[j]) { dist[j] = nd; push([nd, j]); }
    }
  }
  const field = { dist };
  fieldCache.set(key, field);
  return field;
}

function pathDist(field, course, x, y) {
  const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
  let best = Infinity;
  // the ball's own cell can be cut by a wall: take the best nearby cell plus the straight hop to it
  for (let r = 0; r <= 2 && best === Infinity; r++) {
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        const cx = gx + ox, cy = gy + oy;
        if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) continue;
        const d = field.dist[cy * GW + cx];
        if (d === Infinity) continue;
        const hop = Math.hypot(x - (cx * CELL + CELL / 2), y - (cy * CELL + CELL / 2));
        if (d + hop < best) best = d + hop;
      }
    }
  }
  if (best === Infinity) best = Math.hypot(x - course.cup.x, y - course.cup.y) * 3;
  return best;
}

// others: the balls of the other players that can be hit
function scoreShot(course, field, ball, angle, power, mIdx, others) {
  const sim = physics.simulate(course, ball.x, ball.y, angle, power, mIdx, { recordFrames: false, others });
  const gift = sim.others.filter((o) => o.result === 'holed').length * GIFT_PENALTY;
  if (sim.result === 'holed') return HOLED_BONUS - gift;
  if (sim.result === 'water' || sim.result === 'out') return -pathDist(field, course, ball.x, ball.y) - WATER_PENALTY - gift;
  let s = -pathDist(field, course, sim.x, sim.y) - gift;
  if (physics.anyZone(course.sand, sim.x, sim.y)) s -= SAND_PENALTY;
  return s;
}

function wobble() {
  return (Math.random() + Math.random() - 1); // -1..1, peaked at 0
}

// opts.exact: skip the hand-shake (tests use it to check every hole can be holed out).
function chooseShot(state, idx, opts) {
  const course = state.course[state.holeIndex];
  const ball = state.balls[idx];
  const mIdx = physics.moverIndex(course, state.holeShots);
  const others = golf.othersInPlay(state, idx).map((i) => state.balls[i]);
  const field = distanceField(course);
  const cands = [];
  const ANG = 120;
  const POWERS = [0.12, 0.18, 0.24, 0.3, 0.36, 0.42, 0.48, 0.55, 0.62, 0.7, 0.78, 0.86, 0.94, 1];
  const base = Math.atan2(course.cup.y - ball.y, course.cup.x - ball.x);
  for (let a = 0; a < ANG; a++) {
    const angle = base + (a / ANG) * Math.PI * 2;
    for (const power of POWERS) cands.push({ angle, power, score: scoreShot(course, field, ball, angle, power, mIdx, others) });
  }
  // Refine around the best few coarse strokes
  const top = cands.slice().sort((p, q) => q.score - p.score).slice(0, 6);
  const step = (Math.PI * 2) / ANG;
  for (const t of top) {
    for (let da = -2; da <= 2; da++) {
      for (let dp = -2; dp <= 2; dp++) {
        if (!da && !dp) continue;
        const angle = t.angle + (da * step) / 5;
        const power = Math.max(PHYS.MIN_POWER, Math.min(1, t.power + dp * 0.02));
        cands.push({ angle, power, score: scoreShot(course, field, ball, angle, power, mIdx, others) });
      }
    }
  }
  const n = opts && opts.exact ? null : (AIM_NOISE[getDifficulty(state)] || AIM_NOISE.normal);
  let pool = cands;
  if (n) {
    // Judge the best strokes by how they turn out when struck a little off, so a hole-in-one
    // that needs a perfect hit past water loses to a safe lay-up
    const clampP = (v) => Math.max(PHYS.MIN_POWER, Math.min(1, v));
    const OFFS = [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];
    pool = cands.slice().sort((p, q) => q.score - p.score).slice(0, 40).map((c) => {
      let sum = c.score;
      for (const [fa, fp] of OFFS) {
        sum += scoreShot(course, field, ball, c.angle + fa * n.angle, clampP(c.power * (1 + fp * n.power)), mIdx, others);
      }
      return { angle: c.angle, power: c.power, score: sum / (OFFS.length + 1) };
    });
  }
  const pick = pickFor(state, pool.map((c) => ({ move: c, score: c.score })), PICK);
  if (!n) return { type: 'shot', angle: pick.angle, power: pick.power };
  const angle = pick.angle + wobble() * n.angle;
  const power = Math.max(PHYS.MIN_POWER, Math.min(1, pick.power * (1 + wobble() * n.power)));
  return { type: 'shot', angle, power };
}

function createBot(playerIndex) {
  return {
    getMove(state, seatArg) {
      if (!state || state.phase === 'over' || (state.winner !== null && state.winner !== undefined)) return null;
      const idx = typeof seatArg === 'number' ? seatArg : playerIndex;
      if (!Array.isArray(state.course) || !state.course[state.holeIndex]) return null;
      const ball = state.balls && state.balls[idx];
      if (!ball || ball.done) return null;
      return chooseShot(state, idx);
    },
  };
}

module.exports = {
  name: 'minigolf',
  createBot,
  chooseShot,
  PICK,
};
