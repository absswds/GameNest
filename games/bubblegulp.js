// games/bubblegulp.js — real-time 2-8 player arena bubble-eating game, server-authoritative.
//
// Arena: 2000 x 2000 units. Each player controls 1-8 cells moving toward {type:'dir', x, y},
// and can {type:'split'} or {type:'eject'} pellets. Mass equals r^2 (area).

const W = 2000;
const H = 2000;
const TICK_MS = 33;
const TICKS_PER_SEC = 30;
const MINUTES = [2, 3, 5];

const START_RADIUS = 20;
const START_MASS = START_RADIUS * START_RADIUS; // 400
const FOOD_MASS = 20;
const FOOD_RADIUS = 7;
const MAX_FOOD = 300;
const FOOD_MARGIN = 24;

const EAT_RATIO = 0.85;
const RESPAWN_TICKS = 60; // ~2.0 s at 30 ticks/s
const SHIELD_TICKS = 45;  // ~1.5 s at 30 ticks/s

const BASE_SPEED = 7.5;
const MIN_SPEED = 2.0;
const MAX_SPEED = 8.5;

const DECAY_START_MASS = 2500; // r = 50
const DECAY_RATE = 0.0008;     // fraction of excess total mass lost per tick
const MAX_MASS = 32400;        // r = 180

const MAX_CELLS = 8;
const MIN_SPLIT_MASS = 2 * START_MASS; // 800
const SPLIT_FRICTION = 0.82;
const SPLIT_LAUNCH_SPEED = 0.48; // * child radius; with separation travels ~3-4 radii over ~0.5 s
const SPLIT_COOLDOWN_MS = 400;
const MERGE_BASE_TICKS = 10 * TICKS_PER_SEC; // 10 s
const MERGE_MAX_TICKS = 20 * TICKS_PER_SEC;  // 20 s
const MERGE_PULL = 0.7;

const EJECT_MASS = 36;
const PELLET_MASS = Math.round(EJECT_MASS * 0.8); // 29 (~80%)
const PELLET_RADIUS = 9;
const MIN_EJECT_MASS = START_MASS + 2 * EJECT_MASS; // 472
const MAX_PELLETS = 120;
const PELLET_SPEED = 16;
const PELLET_FRICTION = 0.85;
const PELLET_GRACE_TICKS = 6;
const EJECT_COOLDOWN_MS = 120;

exports.name = 'bubblegulp';
exports.minPlayers = 2;
exports.maxPlayers = 8;
exports.realtime = true;
exports.tickMs = TICK_MS;
exports.ARENA = {
  W,
  H,
  TICK_MS,
  TICKS_PER_SEC,
  START_RADIUS,
  START_MASS,
  FOOD_MASS,
  FOOD_RADIUS,
  MAX_FOOD,
  EAT_RATIO,
  RESPAWN_TICKS,
  SHIELD_TICKS,
  BASE_SPEED,
  MIN_SPEED,
  MAX_SPEED,
  DECAY_START_MASS,
  DECAY_RATE,
  MAX_MASS,
  MAX_CELLS,
  MIN_SPLIT_MASS,
  SPLIT_COOLDOWN_MS,
  EJECT_MASS,
  PELLET_MASS,
  PELLET_RADIUS,
  MIN_EJECT_MASS,
  MAX_PELLETS,
  EJECT_COOLDOWN_MS,
};

function gameMinutes(state) {
  const m = Number(state && state._options && state._options.minutes);
  return MINUTES.indexOf(m) >= 0 ? m : 3;
}
exports.gameMinutes = gameMinutes;

function speedForRadius(r) {
  const safeR = Math.max(1, r);
  const s = BASE_SPEED * Math.pow(START_RADIUS / safeR, 0.45);
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, s));
}
exports.speedForRadius = speedForRadius;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function nextRand(state) {
  let x = (state.rng >>> 0) || 1;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.rng = x >>> 0;
  return state.rng / 4294967296;
}

function spawnFoodOne(state) {
  const x = Math.round(FOOD_MARGIN + nextRand(state) * (W - FOOD_MARGIN * 2));
  const y = Math.round(FOOD_MARGIN + nextRand(state) * (H - FOOD_MARGIN * 2));
  state.food.push(x, y);
}

function makeCell(state, x, y, mass, vx, vy, mergeAt) {
  const id = state.nextCellId || 1;
  state.nextCellId = id + 1;
  const m = Math.max(1, mass);
  const r = Math.sqrt(m);
  return {
    id,
    x: clamp(x, r, W - r),
    y: clamp(y, r, H - r),
    mass: m,
    r,
    vx: vx || 0,
    vy: vy || 0,
    mergeAt: mergeAt || 0,
  };
}

function sumCellMass(p) {
  if (!p || !Array.isArray(p.cells)) return 0;
  let total = 0;
  for (let i = 0; i < p.cells.length; i++) {
    total += p.cells[i].mass;
  }
  return total;
}

function syncPlayerMass(p) {
  const total = sumCellMass(p);
  p.mass = total;
  if (total > p.best) p.best = total;
  return total;
}

function actionDir(p, cell) {
  const mag = Math.hypot(p.dirX, p.dirY);
  if (mag > 1e-6) return { x: p.dirX / mag, y: p.dirY / mag };
  if (cell) {
    const vm = Math.hypot(cell.vx, cell.vy);
    if (vm > 1e-6) return { x: cell.vx / vm, y: cell.vy / vm };
  }
  const lmag = Math.hypot(p.lastDirX, p.lastDirY);
  if (lmag > 1e-6) return { x: p.lastDirX / lmag, y: p.lastDirY / lmag };
  return { x: 1, y: 0 };
}

function pickRespawnSpot(state, selfIdx) {
  const margin = START_RADIUS + 60;
  let bestX = W / 2;
  let bestY = H / 2;
  let bestDist2 = -1;
  for (let k = 0; k < 12; k++) {
    const cx = margin + nextRand(state) * (W - margin * 2);
    const cy = margin + nextRand(state) * (H - margin * 2);
    let minD2 = Infinity;
    for (let i = 0; i < state.players.length; i++) {
      if (i === selfIdx) continue;
      const o = state.players[i];
      if (!o || !o.alive || !Array.isArray(o.cells)) continue;
      for (let ci = 0; ci < o.cells.length; ci++) {
        const c = o.cells[ci];
        const dx = cx - c.x;
        const dy = cy - c.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < minD2) minD2 = d2;
      }
    }
    if (minD2 > bestDist2) {
      bestDist2 = minD2;
      bestX = cx;
      bestY = cy;
    }
  }
  return { x: bestX, y: bestY };
}

function makePlayer(state, x, y) {
  return {
    cells: [makeCell(state, x, y, START_MASS, 0, 0, 0)],
    mass: START_MASS,
    best: START_MASS,
    eats: 0,
    dirX: 0,
    dirY: 0,
    lastDirX: 1,
    lastDirY: 0,
    alive: true,
    respawnTicks: 0,
    shieldTicks: 0,
    lastSplitTick: -1000,
    lastEjectTick: -1000,
  };
}

exports.createState = () => ({
  realtime: true,
  arena: { w: W, h: H },
  tickMs: TICK_MS,
  players: [],
  food: [],
  pellets: [],
  nextCellId: 1,
  tick: 0,
  timeLimitTicks: 3 * 60 * TICKS_PER_SEC,
  rng: 0x6d2b79f5,
  winner: null,
  winners: null,
});

exports.initGame = (state, playerCount) => {
  const n = Math.max(2, Math.min(8, Number(playerCount) || 2));
  const optSeed = state._options && state._options.seed;
  state.rng = (optSeed !== undefined && optSeed !== null && Number.isFinite(Number(optSeed)))
    ? ((Number(optSeed) >>> 0) || 1)
    : (((Math.random() * 0x7fffffff) >>> 0) || 1);

  state.realtime = true;
  state.arena = { w: W, h: H };
  state.tickMs = TICK_MS;
  state.tick = 0;
  state.timeLimitTicks = gameMinutes(state) * 60 * TICKS_PER_SEC;
  state.winner = null;
  state.winners = null;
  state.nextCellId = 1;
  state.pellets = [];

  state.players = [];
  const ringR = 520;
  const startAngle = nextRand(state) * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = startAngle + (i * Math.PI * 2) / n;
    const px = Math.round(W / 2 + Math.cos(a) * ringR);
    const py = Math.round(H / 2 + Math.sin(a) * ringR);
    state.players.push(makePlayer(state, px, py));
  }

  state.food = [];
  for (let i = 0; i < MAX_FOOD; i++) {
    spawnFoodOne(state);
  }
};

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null && state.winner !== undefined) return 'g_game_over';
  if (!state.players || !Number.isInteger(playerIndex) || playerIndex < 0 || playerIndex >= state.players.length) {
    return 'bg_not_player';
  }
  if (!data || typeof data !== 'object') return 'bg_bad_move';

  const p = state.players[playerIndex];

  if (data.type === 'dir') {
    if (typeof data.x !== 'number' || typeof data.y !== 'number') return 'bg_bad_move';
    if (!Number.isFinite(data.x) || !Number.isFinite(data.y)) return 'bg_bad_move';

    const mag = Math.hypot(data.x, data.y);
    if (mag > 2) return 'bg_bad_move';

    let dx = data.x;
    let dy = data.y;
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }

    p.dirX = dx;
    p.dirY = dy;
    if (mag > 1e-6) {
      p.lastDirX = data.x / mag;
      p.lastDirY = data.y / mag;
    }
    return null;
  }

  if (data.type === 'split') {
    if (!p.alive || !Array.isArray(p.cells) || p.cells.length === 0) return 'bg_not_alive';
    if ((state.tick - (p.lastSplitTick ?? -1000)) * TICK_MS < SPLIT_COOLDOWN_MS) return null;
    if (p.cells.length >= MAX_CELLS) return null;

    const eligible = [];
    for (let i = 0; i < p.cells.length; i++) {
      if (p.cells[i].mass >= MIN_SPLIT_MASS) eligible.push(p.cells[i]);
    }
    if (eligible.length === 0) return null;
    eligible.sort((a, b) => b.mass - a.mass);

    p.lastSplitTick = state.tick;
    for (let i = 0; i < eligible.length && p.cells.length < MAX_CELLS; i++) {
      const c = eligible[i];
      const d = actionDir(p, c);
      const half = c.mass / 2;
      const nr = Math.sqrt(half);
      const mergeTicks = Math.min(MERGE_MAX_TICKS, Math.round((10 + half * 0.001) * TICKS_PER_SEC));
      const mergeAt = state.tick + mergeTicks;

      c.mass = half;
      c.r = nr;
      c.mergeAt = mergeAt;

      const v0 = SPLIT_LAUNCH_SPEED * nr;
      const child = makeCell(state, c.x + d.x, c.y + d.y, half, d.x * v0, d.y * v0, mergeAt);
      p.cells.push(child);
    }
    syncPlayerMass(p);
    return null;
  }

  if (data.type === 'eject') {
    if (!p.alive || !Array.isArray(p.cells) || p.cells.length === 0) return 'bg_not_alive';
    if ((state.tick - (p.lastEjectTick ?? -1000)) * TICK_MS < EJECT_COOLDOWN_MS) return null;

    const eligible = [];
    for (let i = 0; i < p.cells.length; i++) {
      if (p.cells[i].mass >= MIN_EJECT_MASS) eligible.push(p.cells[i]);
    }
    if (eligible.length === 0) return null;

    p.lastEjectTick = state.tick;
    if (!Array.isArray(state.pellets)) state.pellets = [];
    for (let i = 0; i < eligible.length; i++) {
      const c = eligible[i];
      const d = actionDir(p, c);
      c.mass -= EJECT_MASS;
      c.r = Math.sqrt(c.mass);
      const spawnDist = c.r + PELLET_RADIUS + 4;
      const px = clamp(c.x + d.x * spawnDist, PELLET_RADIUS, W - PELLET_RADIUS);
      const py = clamp(c.y + d.y * spawnDist, PELLET_RADIUS, H - PELLET_RADIUS);
      state.pellets.push({
        x: px,
        y: py,
        vx: d.x * PELLET_SPEED,
        vy: d.y * PELLET_SPEED,
        owner: playerIndex,
        grace: PELLET_GRACE_TICKS,
      });
    }
    while (state.pellets.length > MAX_PELLETS) {
      state.pellets.shift();
    }
    syncPlayerMass(p);
    return null;
  }

  return 'bg_bad_move';
};

exports.moveDelta = (data) => (data && data.type === 'dir' ? { op: 'bg_dir' } : null);

function resolveOwnCells(state, p) {
  const cells = p.cells;
  if (!cells || cells.length <= 1) return;

  // 1. Merge-ready pairs: gentle attraction and merge on overlap.
  let merged = true;
  while (merged && cells.length > 1) {
    merged = false;
    for (let i = 0; i < cells.length && !merged; i++) {
      const a = cells[i];
      if (state.tick < a.mergeAt) continue;
      for (let j = i + 1; j < cells.length; j++) {
        const b = cells[j];
        if (state.tick < b.mergeAt) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d < a.r + b.r) {
          const keepA = a.mass >= b.mass;
          const keeper = keepA ? a : b;
          const dropIdx = keepA ? j : i;
          const totalM = a.mass + b.mass;
          keeper.x = (a.x * a.mass + b.x * b.mass) / totalM;
          keeper.y = (a.y * a.mass + b.y * b.mass) / totalM;
          keeper.vx = (a.vx * a.mass + b.vx * b.mass) / totalM;
          keeper.vy = (a.vy * a.mass + b.vy * b.mass) / totalM;
          keeper.mass = Math.min(MAX_MASS, totalM);
          keeper.r = Math.sqrt(keeper.mass);
          keeper.x = clamp(keeper.x, keeper.r, W - keeper.r);
          keeper.y = clamp(keeper.y, keeper.r, H - keeper.r);
          keeper.mergeAt = Math.max(a.mergeAt, b.mergeAt);
          cells.splice(dropIdx, 1);
          merged = true;
          break;
        }
        // Pull merge-ready cells gently together so touching cells coalesce instead of stalling 1 px apart.
        if (d > 1e-6) {
          const ux = dx / d;
          const uy = dy / d;
          a.x = clamp(a.x + ux * MERGE_PULL, a.r, W - a.r);
          a.y = clamp(a.y + uy * MERGE_PULL, a.r, H - a.r);
          b.x = clamp(b.x - ux * MERGE_PULL, b.r, W - b.r);
          b.y = clamp(b.y - uy * MERGE_PULL, b.r, H - b.r);
        }
      }
    }
  }

  // 2. Non-mergeable pairs: push apart so own cells do not overlap before mergeAt.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < cells.length; i++) {
      const a = cells[i];
      for (let j = i + 1; j < cells.length; j++) {
        const b = cells[j];
        if (state.tick >= a.mergeAt && state.tick >= b.mergeAt) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minDist = a.r + b.r;
        if (d < minDist) {
          const overlap = minDist - d;
          const nx = d > 1e-6 ? dx / d : 1;
          const ny = d > 1e-6 ? dy / d : 0;
          const half = overlap * 0.5;
          a.x = clamp(a.x - nx * half, a.r, W - a.r);
          a.y = clamp(a.y - ny * half, a.r, H - a.r);
          b.x = clamp(b.x + nx * half, b.r, W - b.r);
          b.y = clamp(b.y + ny * half, b.r, H - b.r);
        }
      }
    }
  }
}

exports.tick = (state) => {
  if (state.winner !== null && state.winner !== undefined) return false;
  if (!Array.isArray(state.players) || state.players.length === 0) return false;

  state.tick++;
  if (!Array.isArray(state.pellets)) state.pellets = [];

  // 1. Respawn countdown, shield countdown, per-cell movement, and split impulse decay.
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (!p.alive) {
      p.respawnTicks--;
      if (p.respawnTicks <= 0) {
        const spot = pickRespawnSpot(state, i);
        p.cells = [makeCell(state, spot.x, spot.y, START_MASS, 0, 0, 0)];
        p.mass = START_MASS;
        p.alive = true;
        p.respawnTicks = 0;
        p.shieldTicks = SHIELD_TICKS;
        p.dirX = 0;
        p.dirY = 0;
        p.lastSplitTick = -1000;
        p.lastEjectTick = -1000;
      }
      continue;
    }

    if (p.shieldTicks > 0) p.shieldTicks--;

    for (let ci = 0; ci < p.cells.length; ci++) {
      const c = p.cells[ci];
      let nx = c.x;
      let ny = c.y;
      if (p.dirX !== 0 || p.dirY !== 0) {
        const sp = speedForRadius(c.r);
        nx += p.dirX * sp;
        ny += p.dirY * sp;
      }
      if (c.vx !== 0 || c.vy !== 0) {
        nx += c.vx;
        ny += c.vy;
        c.vx *= SPLIT_FRICTION;
        c.vy *= SPLIT_FRICTION;
        if (c.vx * c.vx + c.vy * c.vy < 0.01) {
          c.vx = 0;
          c.vy = 0;
        }
      }
      c.x = clamp(nx, c.r, W - c.r);
      c.y = clamp(ny, c.r, H - c.r);
    }

    resolveOwnCells(state, p);
  }

  // 1b. Update ejected pellets (slide and stop).
  for (let pi = 0; pi < state.pellets.length; pi++) {
    const pel = state.pellets[pi];
    if (pel.grace > 0) pel.grace--;
    if (pel.vx !== 0 || pel.vy !== 0) {
      pel.x = clamp(pel.x + pel.vx, PELLET_RADIUS, W - PELLET_RADIUS);
      pel.y = clamp(pel.y + pel.vy, PELLET_RADIUS, H - PELLET_RADIUS);
      pel.vx *= PELLET_FRICTION;
      pel.vy *= PELLET_FRICTION;
      if (pel.vx * pel.vx + pel.vy * pel.vy < 0.01) {
        pel.vx = 0;
        pel.vy = 0;
      }
    }
  }

  // 2. Eat food dots (flat [x0, y0, ...] array) and ejected pellets per cell.
  const food = state.food;
  for (let fi = food.length - 2; fi >= 0; fi -= 2) {
    const fx = food[fi];
    const fy = food[fi + 1];
    let eaten = false;
    for (let i = 0; i < state.players.length && !eaten; i++) {
      const p = state.players[i];
      if (!p.alive) continue;
      for (let ci = 0; ci < p.cells.length; ci++) {
        const c = p.cells[ci];
        const dx = fx - c.x;
        const dy = fy - c.y;
        if (dx * dx + dy * dy < c.r * c.r) {
          c.mass = Math.min(MAX_MASS, c.mass + FOOD_MASS);
          c.r = Math.sqrt(c.mass);
          const lastY = food.pop();
          const lastX = food.pop();
          if (fi < food.length) {
            food[fi] = lastX;
            food[fi + 1] = lastY;
          }
          eaten = true;
          break;
        }
      }
    }
  }
  while (food.length < MAX_FOOD * 2) {
    spawnFoodOne(state);
  }

  const pellets = state.pellets;
  for (let pi = pellets.length - 1; pi >= 0; pi--) {
    const pel = pellets[pi];
    let eaten = false;
    for (let i = 0; i < state.players.length && !eaten; i++) {
      if (i === pel.owner && pel.grace > 0) continue;
      const p = state.players[i];
      if (!p.alive) continue;
      for (let ci = 0; ci < p.cells.length; ci++) {
        const c = p.cells[ci];
        const dx = pel.x - c.x;
        const dy = pel.y - c.y;
        if (dx * dx + dy * dy < c.r * c.r) {
          c.mass = Math.min(MAX_MASS, c.mass + PELLET_MASS);
          c.r = Math.sqrt(c.mass);
          pellets.splice(pi, 1);
          eaten = true;
          break;
        }
      }
    }
  }

  // 3. Cell vs cell eating (largest first; neither player may have spawn shield).
  const allCells = [];
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (!p.alive || p.shieldTicks > 0) continue;
    for (let ci = 0; ci < p.cells.length; ci++) {
      allCells.push({ pi: i, cell: p.cells[ci] });
    }
  }
  allCells.sort((a, b) => b.cell.r - a.cell.r);

  const eatenCells = new Set();
  for (let a = 0; a < allCells.length; a++) {
    const ea = allCells[a];
    if (eatenCells.has(ea.cell)) continue;
    for (let b = a + 1; b < allCells.length; b++) {
      const eb = allCells[b];
      if (ea.pi === eb.pi || eatenCells.has(eb.cell)) continue;
      if (eb.cell.r >= ea.cell.r * EAT_RATIO) continue;
      const dx = eb.cell.x - ea.cell.x;
      const dy = eb.cell.y - ea.cell.y;
      if (dx * dx + dy * dy < ea.cell.r * ea.cell.r) {
        ea.cell.mass = Math.min(MAX_MASS, ea.cell.mass + eb.cell.mass);
        ea.cell.r = Math.sqrt(ea.cell.mass);
        state.players[ea.pi].eats++;
        eatenCells.add(eb.cell);
      }
    }
  }

  if (eatenCells.size > 0) {
    for (let i = 0; i < state.players.length; i++) {
      const p = state.players[i];
      if (!p.alive) continue;
      p.cells = p.cells.filter((c) => !eatenCells.has(c));
      if (p.cells.length === 0) {
        p.alive = false;
        p.mass = 0;
        p.respawnTicks = RESPAWN_TICKS;
        p.shieldTicks = 0;
        p.dirX = 0;
        p.dirY = 0;
      }
    }
  }

  // 4. Total mass cap, soft-cap area decay, and peak mass tracking.
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (!p.alive) continue;
    let total = sumCellMass(p);
    if (total > MAX_MASS) {
      const capScale = MAX_MASS / total;
      for (let ci = 0; ci < p.cells.length; ci++) {
        p.cells[ci].mass *= capScale;
        p.cells[ci].r = Math.sqrt(p.cells[ci].mass);
      }
      total = MAX_MASS;
    }
    if (total > DECAY_START_MASS) {
      const loss = (total - DECAY_START_MASS) * DECAY_RATE;
      const factor = (total - loss) / total;
      for (let ci = 0; ci < p.cells.length; ci++) {
        p.cells[ci].mass *= factor;
        p.cells[ci].r = Math.sqrt(p.cells[ci].mass);
      }
    }
    syncPlayerMass(p);
  }

  // 5. Timer end: largest total mass win.
  if (state.tick >= state.timeLimitTicks) {
    const scores = state.players.map((p) => (p.alive ? Math.round(sumCellMass(p)) : 0));
    const top = Math.max(...scores);
    const winners = [];
    for (let i = 0; i < scores.length; i++) {
      if (scores[i] === top) winners.push(i);
    }
    state.winners = winners;
    state.winner = winners[0];
  }

  return true;
};

exports.playerView = (state) => {
  if (!state || !Array.isArray(state.players)) return state;
  const pellets = [];
  if (Array.isArray(state.pellets)) {
    for (let i = 0; i < state.pellets.length; i++) {
      const pel = state.pellets[i];
      pellets.push(Math.round(pel.x), Math.round(pel.y), pel.owner);
    }
  }
  return {
    realtime: true,
    arena: state.arena,
    tickMs: state.tickMs,
    tick: state.tick,
    timeLimitTicks: state.timeLimitTicks,
    winner: state.winner,
    winners: state.winners,
    food: state.food,
    pellets,
    players: state.players.map((p) => {
      const cells = Array.isArray(p.cells)
        ? p.cells.map((c) => ({
            id: c.id,
            x: Math.round(c.x),
            y: Math.round(c.y),
            r: Math.round(c.r),
            mass: Math.round(c.mass),
          }))
        : [];
      return {
        cells,
        mass: Math.round(sumCellMass(p)),
        best: Math.round(p.best || 0),
        eats: p.eats || 0,
        alive: !!p.alive,
        respawnTicks: p.respawnTicks || 0,
        shieldTicks: p.shieldTicks || 0,
      };
    }),
  };
};
