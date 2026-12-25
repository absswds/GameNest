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
const MALLET_MAX_STEP = 140;        // max mallet travel per tick: a flick across a small phone table has to fit in
const GOAL_PAUSE_TICKS = 30;        // ~1 s pause after a goal
const SERVE_OFFSET = 230;           // serve spot: this far from the centre line, in the conceding player's half
const HOLD_TICKS = Math.round(10000 / TICK_MS); // 10 s to get the puck over the centre line
const TARGETS = [5, 7, 9];
const ITEM_INTERVAL_TICKS = Math.round(12000 / TICK_MS); // 12 s of play between spawns
const ITEM_TTL_TICKS = Math.round(10000 / TICK_MS);      // 10 s before an uncollected item vanishes
const ITEM_EFFECT_TICKS = Math.round(10000 / TICK_MS);   // 10 s duration for timed effects
const ITEM_R = 28;
const ITEM_TYPES = ['multiball', 'big', 'wide', 'shield'];
const BIG_MALLET_SCALE = 1.6;
const BIG_MALLET_R = Math.round(MALLET_R * BIG_MALLET_SCALE);
const WIDE_GOAL_W = 300;
const WIDE_GOAL_X0 = (W - WIDE_GOAL_W) / 2;
const WIDE_GOAL_X1 = (W + WIDE_GOAL_W) / 2;
const ITEM_SPAWN_Y_RANGE = 110;
const ITEM_SPAWN_X_PAD = 80;
const MULTI_SPREAD_ANGLE = 0.42;
const MAX_PUCKS = 6;

exports.name = 'airhockey';
exports.maxPlayers = 2;
exports.minPlayers = 2;
exports.realtime = true;
exports.tickMs = TICK_MS;
exports.TABLE = {
  W, L, HALF, PUCK_R, MALLET_R, GOAL_W, GOAL_X0, GOAL_X1,
  MAX_PUCK_SPEED, MALLET_MAX_STEP, GOAL_PAUSE_TICKS, HOLD_TICKS, TICK_MS,
  ITEM_INTERVAL_TICKS, ITEM_TTL_TICKS, ITEM_EFFECT_TICKS, ITEM_R, ITEM_TYPES,
  BIG_MALLET_SCALE, BIG_MALLET_R, WIDE_GOAL_W, WIDE_GOAL_X0, WIDE_GOAL_X1,
};

function targetScore(state) {
  const t = Number(state && state._options && state._options.target);
  return TARGETS.indexOf(t) >= 0 ? t : 7;
}
exports.targetScore = targetScore;

function itemsEnabled(state) {
  const v = state && state._options && state._options.ahItems;
  return v === true || v === 'true';
}
exports.itemsEnabled = itemsEnabled;

function emptyEffects() {
  return { big: 0, wide: 0, shield: false };
}

function malletRadius(state, seat) {
  if (state && state.itemsOn && state.effects && state.effects[seat] && state.effects[seat].big > 0) {
    return BIG_MALLET_R;
  }
  return MALLET_R;
}
exports.malletRadius = malletRadius;

function goalBounds(state, conceded) {
  if (state && state.itemsOn && state.effects && state.effects[1 - conceded] && state.effects[1 - conceded].wide > 0) {
    return { x0: WIDE_GOAL_X0, x1: WIDE_GOAL_X1, w: WIDE_GOAL_W };
  }
  return { x0: GOAL_X0, x1: GOAL_X1, w: GOAL_W };
}
exports.goalBounds = goalBounds;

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
function clampToHalf(seat, x, y, r) {
  const rad = Number.isFinite(r) && r > 0 ? r : MALLET_R;
  const cx = Math.min(W - rad, Math.max(rad, x));
  const lo = seat === 0 ? HALF + rad : rad;
  const hi = seat === 0 ? L - rad : HALF - rad;
  return { x: cx, y: Math.min(hi, Math.max(lo, y)) };
}
exports.clampToHalf = clampToHalf;

exports.createState = () => ({
  realtime: true,
  table: { w: W, l: L, puckR: PUCK_R, malletR: MALLET_R, goalW: GOAL_W, holdTicks: HOLD_TICKS },
  puck: { x: W / 2, y: HALF, vx: 0, vy: 0, spin: 0 },
  mallets: [makeMallet(0), makeMallet(1)],
  scores: [0, 0],
  target: 7,
  pause: 0,
  lastGoal: null,   // { by: scorer seat, tick }
  hold: 0,          // ticks the puck has been in the half of holdSeat, without the pauses
  holdSeat: null,
  lastFoul: null,   // { by: the seat that kept the puck too long, tick }
  tick: 0,
  winner: null,
});

exports.initGame = (state) => {
  const withItems = itemsEnabled(state);
  state.realtime = true;
  state.table = withItems
    ? {
        w: W, l: L, puckR: PUCK_R, malletR: MALLET_R, goalW: GOAL_W, holdTicks: HOLD_TICKS,
        wideGoalW: WIDE_GOAL_W, bigMalletR: BIG_MALLET_R, itemR: ITEM_R,
        effectTicks: ITEM_EFFECT_TICKS, itemTtlTicks: ITEM_TTL_TICKS,
      }
    : { w: W, l: L, puckR: PUCK_R, malletR: MALLET_R, goalW: GOAL_W, holdTicks: HOLD_TICKS };
  state.mallets = [makeMallet(0), makeMallet(1)];
  state.scores = [0, 0];
  state.target = targetScore(state);
  // Opening serve goes to a random side so neither seat always starts.
  const first = Math.random() < 0.5 ? 0 : 1;
  const s = serveSpot(first);
  state.puck = withItems
    ? { id: 1, x: s.x, y: s.y, vx: 0, vy: 0, spin: 0, lastBy: null }
    : { x: s.x, y: s.y, vx: 0, vy: 0, spin: 0 };
  state.pause = GOAL_PAUSE_TICKS;
  state.lastGoal = null;
  state.hold = 0;
  state.holdSeat = first;
  state.lastFoul = null;
  state.tick = 0;
  state.winner = null;
  if (withItems) {
    state.itemsOn = true;
    state.pucks = [state.puck];
    state.item = null;
    state.itemTimer = ITEM_INTERVAL_TICKS;
    state.effects = [emptyEffects(), emptyEffects()];
    state.lastItem = null;
    state.lastShieldBlock = null;
    state.nextPuckId = 2;
    state.nextItemId = 1;
  } else {
    delete state.itemsOn;
    delete state.pucks;
    delete state.item;
    delete state.itemTimer;
    delete state.effects;
    delete state.lastItem;
    delete state.lastShieldBlock;
    delete state.nextPuckId;
    delete state.nextItemId;
  }
};

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null && state.winner !== undefined) return 'g_game_over';
  if (playerIndex !== 0 && playerIndex !== 1) return 'ah_not_player';
  if (!data || data.type !== 'pos') return 'ah_bad_move';
  const x = Number(data.x), y = Number(data.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 'ah_bad_move';
  const m = state.mallets && state.mallets[playerIndex];
  if (!m) return 'ah_not_player';
  const t = clampToHalf(playerIndex, x, y, malletRadius(state, playerIndex));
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

function inMouth(x, bounds) {
  return x > bounds.x0 && x < bounds.x1;
}

function hasShield(state, seat) {
  return !!(state && state.itemsOn && state.effects && state.effects[seat] && state.effects[seat].shield);
}

function consumeShield(state, seat, x, y) {
  state.effects[seat].shield = false;
  state.lastShieldBlock = { by: seat, x: r2(x), y: r2(y), tick: state.tick };
}

// Rails and goal posts. Returns the seat that conceded (0 or 1) when the puck centre crossed a goal line.
function walls(p, state) {
  if (p.x < PUCK_R) { p.x = PUCK_R; railHit(p, 1, 0); }
  if (p.x > W - PUCK_R) { p.x = W - PUCK_R; railHit(p, -1, 0); }
  if (p.y < PUCK_R) {
    const g = goalBounds(state, 1);
    if (inMouth(p.x, g)) {
      if (hasShield(state, 1)) {
        if (p.vy <= 0) {
          p.y = PUCK_R;
          if (p.vy < 0) railHit(p, 0, 1);
          if (p.vy < 2) p.vy = 2;
          consumeShield(state, 1, p.x, 0);
        }
      } else {
        postCollide(p, g.x0, 0);
        postCollide(p, g.x1, 0);
        if (p.y < 0) return 1;
      }
    } else {
      p.y = PUCK_R;
      railHit(p, 0, 1);
    }
  }
  if (p.y > L - PUCK_R) {
    const g = goalBounds(state, 0);
    if (inMouth(p.x, g)) {
      if (hasShield(state, 0)) {
        if (p.vy >= 0) {
          p.y = L - PUCK_R;
          if (p.vy > 0) railHit(p, 0, -1);
          if (p.vy > -2) p.vy = -2;
          consumeShield(state, 0, p.x, L);
        }
      } else {
        postCollide(p, g.x0, L);
        postCollide(p, g.x1, L);
        if (p.y > L) return 0;
      }
    } else {
      p.y = L - PUCK_R;
      railHit(p, 0, -1);
    }
  }
  return -1;
}

// Mallet (at mx,my moving with mvx,mvy per tick) against the puck.
function malletCollide(p, mx, my, mvx, mvy, mr) {
  const dx = p.x - mx, dy = p.y - my;
  const minD = PUCK_R + (mr || MALLET_R);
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

// Equal-mass elastic bounce between two pucks during multiball.
function puckCollide(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const minD = PUCK_R * 2;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minD * minD || d2 < 1e-9) return;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  const overlap = (minD - d) * 0.5;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const j = -(1 + 0.9) * vn * 0.5;
    a.vx -= j * nx; a.vy -= j * ny;
    b.vx += j * nx; b.vy += j * ny;
    capSpeed(a);
    capSpeed(b);
  }
}

const r2 = (v) => Math.round(v * 100) / 100;

function nextPuckId(state) {
  const id = state.nextPuckId || 2;
  state.nextPuckId = id + 1;
  return id;
}

function nextItemId(state) {
  const id = state.nextItemId || 1;
  state.nextItemId = id + 1;
  return id;
}

function spawnItem(state) {
  const pucks = state.pucks && state.pucks.length ? state.pucks : [state.puck];
  let sx = W / 2, sy = HALF;
  for (let tries = 0; tries < 10; tries++) {
    const x = ITEM_SPAWN_X_PAD + Math.random() * (W - ITEM_SPAWN_X_PAD * 2);
    const y = HALF + (Math.random() * 2 - 1) * ITEM_SPAWN_Y_RANGE;
    let blocked = false;
    for (let i = 0; i < pucks.length; i++) {
      if (Math.hypot(x - pucks[i].x, y - pucks[i].y) < PUCK_R + ITEM_R + 12) { blocked = true; break; }
    }
    if (!blocked) {
      for (let s = 0; s < 2; s++) {
        const m = state.mallets[s];
        const mr = malletRadius(state, s);
        if (Math.hypot(x - m.x, y - m.y) < mr + ITEM_R + 10) { blocked = true; break; }
      }
    }
    sx = x; sy = y;
    if (!blocked) break;
  }
  const type = ITEM_TYPES[Math.floor(Math.random() * ITEM_TYPES.length)];
  state.item = {
    id: nextItemId(state),
    type,
    x: r2(sx),
    y: r2(sy),
    r: ITEM_R,
    ttl: ITEM_TTL_TICKS,
    maxTtl: ITEM_TTL_TICKS,
  };
}

function splitPuck(state, src) {
  const sp = Math.hypot(src.vx, src.vy);
  const baseSpeed = Math.max(12, Math.min(MAX_PUCK_SPEED, sp));
  const baseAngle = sp > 0.5 ? Math.atan2(src.vy, src.vx) : (src.lastBy === 0 ? -Math.PI / 2 : Math.PI / 2);
  const nx = -Math.sin(baseAngle), ny = Math.cos(baseAngle);
  const offsets = [MULTI_SPREAD_ANGLE, -MULTI_SPREAD_ANGLE];
  for (let i = 0; i < offsets.length && state.pucks.length < MAX_PUCKS; i++) {
    const a = baseAngle + offsets[i];
    const side = i === 0 ? 1 : -1;
    let cx = src.x + nx * side * (PUCK_R * 1.1);
    let cy = src.y + ny * side * (PUCK_R * 1.1);
    cx = Math.min(W - PUCK_R, Math.max(PUCK_R, cx));
    cy = Math.min(L - PUCK_R, Math.max(PUCK_R, cy));
    const np = {
      id: nextPuckId(state),
      x: cx,
      y: cy,
      vx: Math.cos(a) * baseSpeed,
      vy: Math.sin(a) * baseSpeed,
      spin: src.spin || 0,
      lastBy: src.lastBy == null ? null : src.lastBy,
    };
    capSpeed(np);
    state.pucks.push(np);
  }
}

function applyItem(state, item, puck) {
  const owner = puck.lastBy;
  if (owner !== 0 && owner !== 1) return;
  if (!state.effects) state.effects = [emptyEffects(), emptyEffects()];
  state.lastItem = { id: item.id, type: item.type, by: owner, x: r2(item.x), y: r2(item.y), tick: state.tick };
  if (item.type === 'multiball') {
    splitPuck(state, puck);
  } else if (item.type === 'big') {
    state.effects[owner].big = ITEM_EFFECT_TICKS;
  } else if (item.type === 'wide') {
    state.effects[owner].wide = ITEM_EFFECT_TICKS;
  } else if (item.type === 'shield') {
    state.effects[owner].shield = true;
  }
}

function checkItemPickup(state, p) {
  const item = state.item;
  if (!item) return false;
  const dx = p.x - item.x, dy = p.y - item.y;
  const reach = PUCK_R + (item.r || ITEM_R);
  if (dx * dx + dy * dy > reach * reach) return false;
  state.item = null;
  applyItem(state, item, p);
  return true;
}

function updateItems(state) {
  if (state.effects) {
    for (let s = 0; s < 2; s++) {
      if (state.effects[s].big > 0) state.effects[s].big--;
      if (state.effects[s].wide > 0) state.effects[s].wide--;
    }
  }
  if (state.item) {
    state.item.ttl--;
    if (state.item.ttl <= 0) state.item = null;
  }
  if (state.itemTimer === undefined || state.itemTimer === null) state.itemTimer = ITEM_INTERVAL_TICKS;
  state.itemTimer--;
  if (state.itemTimer <= 0) {
    if (!state.item) spawnItem(state);
    state.itemTimer = ITEM_INTERVAL_TICKS;
  }
}

// Put the puck down in a seat's half, for that seat to play after the pause.
function serveTo(state, seat) {
  const s = serveSpot(seat);
  if (state.itemsOn) {
    const p = { id: nextPuckId(state), x: s.x, y: s.y, vx: 0, vy: 0, spin: 0, lastBy: null };
    state.pucks = [p];
    state.puck = p;
  } else {
    state.puck = { x: s.x, y: s.y, vx: 0, vy: 0, spin: 0 };
  }
  state.pause = GOAL_PAUSE_TICKS;
  state.hold = 0;
  state.holdSeat = seat;
}

// The puck must be over the centre line within HOLD_TICKS, whether it is pinned, stuck or left lying there.
// Otherwise the other seat serves. Exactly on the line it still counts for the half it came from.
function holdTooLong(state) {
  const y = state.puck.y;
  const seat = y > HALF ? 0 : y < HALF ? 1 : state.holdSeat;
  if (seat !== state.holdSeat) { state.holdSeat = seat; state.hold = 0; }
  if (++state.hold < HOLD_TICKS) return false;
  state.lastFoul = { by: seat, tick: state.tick };
  serveTo(state, 1 - seat);
  return true;
}

function scoreGoal(state, conceded) {
  const scorer = 1 - conceded;
  state.scores[scorer]++;
  state.lastGoal = { by: scorer, tick: state.tick };
  serveTo(state, conceded);
  if (state.scores[scorer] >= (state.target || targetScore(state))) state.winner = scorer;
}

// Multi-puck scoring: removes the scored puck; returns true if the tick should end immediately (serve or win).
function scoreGoalPuck(state, conceded, puckIndex) {
  const scorer = 1 - conceded;
  state.scores[scorer]++;
  state.lastGoal = { by: scorer, tick: state.tick };
  state.pucks.splice(puckIndex, 1);
  if (state.scores[scorer] >= (state.target || targetScore(state))) {
    serveTo(state, conceded);
    state.winner = scorer;
    return true;
  }
  if (state.pucks.length === 0) {
    serveTo(state, conceded);
    return true;
  }
  state.puck = state.pucks[0];
  return false;
}

// Where the puck cannot give way (pinned against a rail, or waiting to be served), a mallet stops at its
// edge instead of lying on top of it.
function holdOff(state) {
  const pucks = state.itemsOn && Array.isArray(state.pucks) ? state.pucks : [state.puck];
  for (let s = 0; s < 2; s++) {
    const m = state.mallets[s];
    const mr = malletRadius(state, s);
    const minD = PUCK_R + mr;
    for (let i = 0; i < pucks.length; i++) {
      const p = pucks[i];
      const dx = m.x - p.x, dy = m.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d >= minD) continue;
      const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : (s === 0 ? 1 : -1);
      const c = clampToHalf(s, p.x + nx * minD, p.y + ny * minD, mr);
      m.x = c.x; m.y = c.y;
    }
  }
}

exports.tick = (state) => {
  if (state.winner !== null && state.winner !== undefined) return false;
  state.tick++;

  const withItems = !!state.itemsOn;
  const radii = [malletRadius(state, 0), malletRadius(state, 1)];

  // 1. Mallets move toward their targets, capped per tick.
  const prev = state.mallets.map((m) => ({ x: m.x, y: m.y }));
  state.mallets.forEach((m, seat) => {
    const t = clampToHalf(seat, m.tx, m.ty, radii[seat]);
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
    holdOff(state);
    round(state);
    return true;
  }

  // Fast original path when power pucks are off.
  if (!withItems) {
    const p = state.puck;
    const maxTravel = Math.max(Math.hypot(p.vx, p.vy),
      Math.hypot(state.mallets[0].vx, state.mallets[0].vy),
      Math.hypot(state.mallets[1].vx, state.mallets[1].vy));
    const steps = Math.min(12, Math.max(1, Math.ceil(maxTravel / (PUCK_R * 0.5))));
    for (let i = 1; i <= steps; i++) {
      p.x += p.vx / steps;
      p.y += p.vy / steps;
      for (let seat = 0; seat < 2; seat++) {
        const m = state.mallets[seat];
        const f = i / steps;
        malletCollide(p, prev[seat].x + (m.x - prev[seat].x) * f, prev[seat].y + (m.y - prev[seat].y) * f, m.vx, m.vy, MALLET_R);
      }
      const conceded = walls(p, state);
      if (conceded >= 0) {
        scoreGoal(state, conceded);
        holdOff(state);
        round(state);
        return true;
      }
    }
    holdOff(state); // a puck pinned against a rail cannot give way
    if (holdTooLong(state)) {
      holdOff(state);
      round(state);
      return true;
    }
    p.vx *= FRICTION;
    p.vy *= FRICTION;
    p.spin = (p.spin || 0) * FRICTION;
    if (Math.abs(p.spin) < 0.05) p.spin = 0;
    if (Math.hypot(p.vx, p.vy) < 0.05) { p.vx = 0; p.vy = 0; }
    round(state);
    return true;
  }

  // 3. Power-puck mode: update timers/spawns, then sub-step all active pucks.
  updateItems(state);
  if (!Array.isArray(state.pucks) || state.pucks.length === 0) {
    serveTo(state, 0);
    holdOff(state);
    round(state);
    return true;
  }
  const pucks = state.pucks;
  let maxTravel = Math.max(
    Math.hypot(state.mallets[0].vx, state.mallets[0].vy),
    Math.hypot(state.mallets[1].vx, state.mallets[1].vy)
  );
  for (let k = 0; k < pucks.length; k++) {
    const sp = Math.hypot(pucks[k].vx, pucks[k].vy);
    if (sp > maxTravel) maxTravel = sp;
  }
  const steps = Math.min(12, Math.max(1, Math.ceil(maxTravel / (PUCK_R * 0.5))));
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    for (let k = 0; k < pucks.length; k++) {
      const p = pucks[k];
      p.x += p.vx / steps;
      p.y += p.vy / steps;
      for (let seat = 0; seat < 2; seat++) {
        const m = state.mallets[seat];
        if (malletCollide(p, prev[seat].x + (m.x - prev[seat].x) * f, prev[seat].y + (m.y - prev[seat].y) * f, m.vx, m.vy, radii[seat])) {
          p.lastBy = seat;
        }
      }
    }
    if (pucks.length > 1) {
      for (let a = 0; a < pucks.length; a++) {
        for (let b = a + 1; b < pucks.length; b++) {
          puckCollide(pucks[a], pucks[b]);
        }
      }
    }
    if (state.item) {
      for (let k = 0; k < pucks.length; k++) {
        if (checkItemPickup(state, pucks[k])) break;
      }
    }
    for (let k = pucks.length - 1; k >= 0; k--) {
      const conceded = walls(pucks[k], state);
      if (conceded >= 0) {
        if (scoreGoalPuck(state, conceded, k)) {
          holdOff(state);
          round(state);
          return true;
        }
      }
    }
  }
  state.puck = pucks[0];
  holdOff(state);
  // Suspend the 10-second centre-line rule during multiball; apply it normally when 1 puck is in play.
  if (pucks.length === 1) {
    if (holdTooLong(state)) {
      holdOff(state);
      round(state);
      return true;
    }
  } else {
    state.hold = 0;
  }
  for (let k = 0; k < pucks.length; k++) {
    const p = pucks[k];
    p.vx *= FRICTION;
    p.vy *= FRICTION;
    p.spin = (p.spin || 0) * FRICTION;
    if (Math.abs(p.spin) < 0.05) p.spin = 0;
    if (Math.hypot(p.vx, p.vy) < 0.05) { p.vx = 0; p.vy = 0; }
  }
  round(state);
  return true;
};

function roundPuck(p) {
  p.x = r2(p.x); p.y = r2(p.y); p.vx = r2(p.vx); p.vy = r2(p.vy); p.spin = r2(p.spin || 0);
}

// Keep the broadcast small: two decimals are far below a pixel.
function round(state) {
  if (state.itemsOn && Array.isArray(state.pucks)) {
    for (let i = 0; i < state.pucks.length; i++) roundPuck(state.pucks[i]);
    if (state.pucks.length) state.puck = state.pucks[0];
  } else {
    roundPuck(state.puck);
  }
  state.mallets.forEach((m) => { m.x = r2(m.x); m.y = r2(m.y); m.vx = r2(m.vx); m.vy = r2(m.vy); m.tx = r2(m.tx); m.ty = r2(m.ty); });
}
