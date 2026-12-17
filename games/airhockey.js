// games/airhockey.js — real-time 2-player air hockey, server-authoritative physics.
//
// Table units: x in [0, W] (width), y in [0, L] (length). Seat 0 defends the goal at y = L,
// seat 1 the goal at y = 0, so seat 0 owns the half y >= L/2 and seat 1 the half y <= L/2.
// A move {type:'pos', x, y, maxStep?} sets where the player's mallet should go; every tick the mallet
// moves toward that target at most MALLET_MAX_STEP units (or the move's lower maxStep, which bots use
// for their difficulty), and its velocity (movement since the previous tick) is what it hands to the
// puck on contact.
//
// Units: lengths in table units, time in ticks of TICK_MS, so every speed here is in units per tick
// (1 unit/tick = 1000 / TICK_MS = ~30 units/s). puck.spin is the speed of the puck's edge from its own
// rotation (angular speed x PUCK_R), also in units per tick; positive turns x toward y.

const W = 600;
const L = 1000;
const HALF = L / 2;
const PUCK_R = 26;
const MALLET_R = 40;
const GOAL_W = 190;                 // goal mouth width, centred on x = W/2
const GOAL_X0 = (W - GOAL_W) / 2;
const GOAL_X1 = (W + GOAL_W) / 2;
const TICK_MS = 33;
const DRAG_PER_S = 0.213;           // air-cushion drag: dv/dt = -DRAG_PER_S * v (1/s)
const FRICTION = Math.exp(-DRAG_PER_S * TICK_MS / 1000); // the same drag over one tick (~0.993)
const MU_RAIL = 0.1;                // sliding friction between the puck's edge and a rail
const WALL_BOUNCE = 0.9;            // restitution against the rails
const MALLET_BOUNCE = 0.85;         // restitution against a mallet (mallet = infinite mass)
const MAX_PUCK_SPEED = 38;          // units per tick (~1150 units/s)
const MALLET_MAX_STEP = 45;         // max mallet travel per tick
const GOAL_PAUSE_TICKS = 30;        // ~1 s pause after a goal
const SERVE_OFFSET = 230;           // serve spot: this far from the centre line, in the conceding player's half
const TARGETS = [5, 7, 9];

exports.name = 'airhockey';
exports.maxPlayers = 2;
exports.minPlayers = 2;
exports.realtime = true;
exports.tickMs = TICK_MS;
exports.TABLE = { W, L, HALF, PUCK_R, MALLET_R, GOAL_W, GOAL_X0, GOAL_X1, MAX_PUCK_SPEED, MALLET_MAX_STEP, GOAL_PAUSE_TICKS, TICK_MS };

function targetScore(state) {
  const t = Number(state && state._options && state._options.target);
  return TARGETS.indexOf(t) >= 0 ? t : 7;
}
exports.targetScore = targetScore;

function homeOf(seat) {
  return seat === 0 ? { x: W / 2, y: L - 120 } : { x: W / 2, y: 120 };
}

function makeMallet(seat) {
  const h = homeOf(seat);
  return { x: h.x, y: h.y, vx: 0, vy: 0, tx: h.x, ty: h.y, ms: MALLET_MAX_STEP };
}

// Serve spot: centre of the conceding player's half, SERVE_OFFSET from the centre line.
function serveSpot(seat) {
  return { x: W / 2, y: seat === 0 ? HALF + SERVE_OFFSET : HALF - SERVE_OFFSET };
}

// Clamp a point to the given seat's half (mallet fully inside it) and to the rails.
function clampToHalf(seat, x, y) {
  const cx = Math.min(W - MALLET_R, Math.max(MALLET_R, x));
  const lo = seat === 0 ? HALF + MALLET_R : MALLET_R;
  const hi = seat === 0 ? L - MALLET_R : HALF - MALLET_R;
  return { x: cx, y: Math.min(hi, Math.max(lo, y)) };
}
exports.clampToHalf = clampToHalf;

exports.createState = () => ({
  realtime: true,
  table: { w: W, l: L, puckR: PUCK_R, malletR: MALLET_R, goalW: GOAL_W },
  puck: { x: W / 2, y: HALF, vx: 0, vy: 0, spin: 0 },
  mallets: [makeMallet(0), makeMallet(1)],
  scores: [0, 0],
  target: 7,
  pause: 0,
  lastGoal: null,   // { by: scorer seat, tick }
  tick: 0,
  winner: null,
});

exports.initGame = (state) => {
  state.realtime = true;
  state.table = { w: W, l: L, puckR: PUCK_R, malletR: MALLET_R, goalW: GOAL_W };
  state.mallets = [makeMallet(0), makeMallet(1)];
  state.scores = [0, 0];
  state.target = targetScore(state);
  // Opening serve goes to a random side so neither seat always starts.
  const first = Math.random() < 0.5 ? 0 : 1;
  const s = serveSpot(first);
  state.puck = { x: s.x, y: s.y, vx: 0, vy: 0, spin: 0 };
  state.pause = GOAL_PAUSE_TICKS;
  state.lastGoal = null;
  state.tick = 0;
  state.winner = null;
};

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null && state.winner !== undefined) return 'g_game_over';
  if (playerIndex !== 0 && playerIndex !== 1) return 'ah_not_player';
  if (!data || data.type !== 'pos') return 'ah_bad_move';
  const x = Number(data.x), y = Number(data.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 'ah_bad_move';
  const m = state.mallets && state.mallets[playerIndex];
  if (!m) return 'ah_not_player';
  const t = clampToHalf(playerIndex, x, y);
  m.tx = t.x;
  m.ty = t.y;
  const ms = Number(data.maxStep);
  m.ms = Number.isFinite(ms) && ms > 0 ? Math.min(MALLET_MAX_STEP, ms) : MALLET_MAX_STEP;
  return null;
};

// Mallet positions are broadcast every tick anyway, so a 'pos' move needs no full-state broadcast:
// the server sends this tiny delta instead (clients ignore it) and the next tick carries the change.
exports.moveDelta = (data) => (data && data.type === 'pos' ? { op: 'ah_pos' } : null);

function capSpeed(p) {
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > MAX_PUCK_SPEED) {
    p.vx *= MAX_PUCK_SPEED / sp;
    p.vy *= MAX_PUCK_SPEED / sp;
  }
}

// Bounce the puck off a rail (or post) whose normal, pointing at the puck, is (nx, ny).
// Normal: restitution WALL_BOUNCE, an impulse of (1 + e) * |vn| per unit of mass.
// Tangent: Coulomb friction against the sliding speed of the touching edge, u = vt - spin, at most
// MU_RAIL times the normal impulse. The puck is a solid disc (I = m R^2 / 2), so an impulse J changes
// vt by J and spin by -2J, and J = -u / 3 is enough to stop the sliding. Friction never goes past
// that point, so v^2 / 2 + spin^2 / 4 (energy per unit of mass) can only drop.
function railHit(p, nx, ny) {
  const vn = p.vx * nx + p.vy * ny;
  if (vn >= 0) return;
  const jn = -(1 + WALL_BOUNCE) * vn;
  const vt = -p.vx * ny + p.vy * nx;
  const u = vt - (p.spin || 0);
  const j = -Math.sign(u) * Math.min(MU_RAIL * jn, Math.abs(u) / 3);
  p.vx += jn * nx - j * ny;
  p.vy += jn * ny + j * nx;
  p.spin = (p.spin || 0) - 2 * j;
  capSpeed(p); // spin turning back into speed must not beat the table's limit
}

exports.railHit = railHit; // shared with the bot, which looks ahead along the puck's path
exports.FRICTION = FRICTION;

// Bounce the puck off a fixed point (goal post) if it overlaps it.
function postCollide(p, px, py) {
  const dx = p.x - px, dy = p.y - py;
  const d = Math.hypot(dx, dy);
  if (d >= PUCK_R || d === 0) return;
  const nx = dx / d, ny = dy / d;
  p.x = px + nx * PUCK_R;
  p.y = py + ny * PUCK_R;
  railHit(p, nx, ny);
}

function inMouth(x) {
  return x > GOAL_X0 && x < GOAL_X1;
}

// Rails and goal posts. Returns the seat that conceded (0 or 1) when the puck centre crossed a goal line.
function walls(p) {
  if (p.x < PUCK_R) { p.x = PUCK_R; railHit(p, 1, 0); }
  if (p.x > W - PUCK_R) { p.x = W - PUCK_R; railHit(p, -1, 0); }
  if (p.y < PUCK_R) {
    if (inMouth(p.x)) {
      postCollide(p, GOAL_X0, 0);
      postCollide(p, GOAL_X1, 0);
      if (p.y < 0) return 1;
    } else {
      p.y = PUCK_R;
      railHit(p, 0, 1);
    }
  }
  if (p.y > L - PUCK_R) {
    if (inMouth(p.x)) {
      postCollide(p, GOAL_X0, L);
      postCollide(p, GOAL_X1, L);
      if (p.y > L) return 0;
    } else {
      p.y = L - PUCK_R;
      railHit(p, 0, -1);
    }
  }
  return -1;
}

// Mallet (at mx,my moving with mvx,mvy per tick) against the puck.
function malletCollide(p, mx, my, mvx, mvy) {
  const dx = p.x - mx, dy = p.y - my;
  const minD = PUCK_R + MALLET_R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minD * minD) return false;
  let d = Math.sqrt(d2), nx, ny;
  if (d < 1e-6) { nx = 0; ny = my > HALF ? -1 : 1; d = 0; } else { nx = dx / d; ny = dy / d; }
  p.x = mx + nx * minD;
  p.y = my + ny * minD;
  const rvx = p.vx - mvx, rvy = p.vy - mvy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    p.vx -= (1 + MALLET_BOUNCE) * vn * nx;
    p.vy -= (1 + MALLET_BOUNCE) * vn * ny;
  }
  capSpeed(p);
  return true;
}

const r2 = (v) => Math.round(v * 100) / 100;

function scoreGoal(state, conceded) {
  const scorer = 1 - conceded;
  state.scores[scorer]++;
  state.lastGoal = { by: scorer, tick: state.tick };
  const s = serveSpot(conceded);
  state.puck = { x: s.x, y: s.y, vx: 0, vy: 0, spin: 0 };
  state.pause = GOAL_PAUSE_TICKS;
  if (state.scores[scorer] >= (state.target || targetScore(state))) state.winner = scorer;
}

exports.tick = (state) => {
  if (state.winner !== null && state.winner !== undefined) return false;
  state.tick++;

  // 1. Mallets move toward their targets, capped per tick.
  const prev = state.mallets.map((m) => ({ x: m.x, y: m.y }));
  state.mallets.forEach((m, seat) => {
    const t = clampToHalf(seat, m.tx, m.ty);
    let dx = t.x - m.x, dy = t.y - m.y;
    const d = Math.hypot(dx, dy);
    const step = Math.min(MALLET_MAX_STEP, m.ms || MALLET_MAX_STEP);
    if (d > step) { dx *= step / d; dy *= step / d; }
    m.x += dx; m.y += dy;
    m.vx = dx; m.vy = dy;
  });

  // 2. During the post-goal pause the puck waits on the serve spot.
  if (state.pause > 0) {
    state.pause--;
    round(state);
    return true;
  }

  // 3. Puck: sub-step so neither the puck nor a fast mallet can tunnel through the other.
  const p = state.puck;
  const maxTravel = Math.max(Math.hypot(p.vx, p.vy),
    ...state.mallets.map((m) => Math.hypot(m.vx, m.vy)));
  const steps = Math.min(12, Math.max(1, Math.ceil(maxTravel / (PUCK_R * 0.5))));
  for (let i = 1; i <= steps; i++) {
    p.x += p.vx / steps;
    p.y += p.vy / steps;
    for (let seat = 0; seat < 2; seat++) {
      const m = state.mallets[seat];
      const f = i / steps;
      malletCollide(p, prev[seat].x + (m.x - prev[seat].x) * f, prev[seat].y + (m.y - prev[seat].y) * f, m.vx, m.vy);
    }
    const conceded = walls(p);
    if (conceded >= 0) {
      scoreGoal(state, conceded);
      round(state);
      return true;
    }
  }
  // A puck pinned against a rail cannot give way, so the mallet stops at its edge instead of overlapping it.
  state.mallets.forEach((m, seat) => {
    const dx = m.x - p.x, dy = m.y - p.y;
    const d = Math.hypot(dx, dy), minD = PUCK_R + MALLET_R;
    if (d >= minD) return;
    const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : (seat === 0 ? 1 : -1);
    const c = clampToHalf(seat, p.x + nx * minD, p.y + ny * minD);
    m.x = c.x; m.y = c.y;
  });
  p.vx *= FRICTION;
  p.vy *= FRICTION;
  p.spin = (p.spin || 0) * FRICTION;
  if (Math.abs(p.spin) < 0.05) p.spin = 0;
  if (Math.hypot(p.vx, p.vy) < 0.05) { p.vx = 0; p.vy = 0; }
  round(state);
  return true;
};

// Keep the broadcast small: two decimals are far below a pixel.
function round(state) {
  const p = state.puck;
  p.x = r2(p.x); p.y = r2(p.y); p.vx = r2(p.vx); p.vy = r2(p.vy); p.spin = r2(p.spin || 0);
  state.mallets.forEach((m) => { m.x = r2(m.x); m.y = r2(m.y); m.vx = r2(m.vx); m.vy = r2(m.vy); m.tx = r2(m.tx); m.ty = r2(m.ty); });
}
