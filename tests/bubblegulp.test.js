const test = require('node:test');
const assert = require('node:assert/strict');
const bg = require('../games/bubblegulp');
const botMod = require('../bots/bubblegulp');

const A = bg.ARENA;

function fresh(players, options) {
  const state = bg.createState();
  state._options = Object.assign({ seed: 42 }, options);
  bg.initGame(state, players || 2);
  return state;
}

function setCell(p, idx, x, y, mass) {
  while (p.cells.length <= idx) {
    p.cells.push({ id: 900 + p.cells.length, x, y, mass, r: Math.sqrt(mass), vx: 0, vy: 0, mergeAt: 0 });
  }
  const c = p.cells[idx];
  c.x = x;
  c.y = y;
  c.mass = mass;
  c.r = Math.sqrt(mass);
  c.vx = 0;
  c.vy = 0;
  c.mergeAt = 0;
  p.mass = p.cells.reduce((s, cell) => s + cell.mass, 0);
  if (p.mass > p.best) p.best = p.mass;
  return c;
}

function deepFreeze(o) {
  Object.values(o).forEach((v) => {
    if (v && typeof v === 'object') deepFreeze(v);
  });
  return Object.freeze(o);
}

test('movement follows dir, scales with strength, and slows down as radius grows', () => {
  const state = fresh(2);
  const p0 = state.players[0];
  const p1 = state.players[1];
  setCell(p0, 0, 500, 500, 400);
  setCell(p1, 0, 500, 1000, 1600);
  state.food = [];

  assert.equal(bg.handleMove({ type: 'dir', x: 0.5, y: 0 }, state, 0), null);
  assert.equal(bg.handleMove({ type: 'dir', x: 0, y: 1 }, state, 1), null);
  bg.tick(state);

  const dxSmall = p0.cells[0].x - 500;
  const dyBig = p1.cells[0].y - 1000;
  assert.ok(Math.abs(dxSmall - A.BASE_SPEED * 0.5) < 1e-6);
  assert.equal(p0.cells[0].y, 500);
  assert.ok(dyBig > 0 && dyBig < A.BASE_SPEED, 'larger bubble moves slower');
  assert.equal(p1.cells[0].x, 500);
});

test('eating food grows cell area and updates total mass and best', () => {
  const state = fresh(2);
  const p0 = state.players[0];
  const p1 = state.players[1];
  setCell(p0, 0, 500, 500, 400);
  p0.best = 400;
  setCell(p1, 0, 1500, 1500, 400);
  state.food = [505, 500];

  bg.tick(state);
  assert.equal(p0.cells[0].mass, 400 + A.FOOD_MASS);
  assert.equal(p0.mass, 400 + A.FOOD_MASS);
  assert.equal(p0.best, 400 + A.FOOD_MASS);
  assert.ok(Math.abs(p0.cells[0].r - Math.sqrt(400 + A.FOOD_MASS)) < 1e-9);
  assert.equal(state.food.length, A.MAX_FOOD * 2);
});

test('split halves mass, launches forward, and respects 8-cell cap, min mass, and rate limit', () => {
  const state = fresh(2);
  state.food = [];
  const p0 = state.players[0];
  setCell(state.players[1], 0, 1800, 1800, 400);

  // Below min mass (2 * START_MASS = 800): cannot split.
  setCell(p0, 0, 500, 500, A.MIN_SPLIT_MASS - 1);
  assert.equal(bg.handleMove({ type: 'split' }, state, 0), null);
  assert.equal(p0.cells.length, 1);

  // Valid split: halves mass and launches in last/current direction (~3-4 radii over ~0.5 s).
  setCell(p0, 0, 500, 500, 1600);
  assert.equal(bg.handleMove({ type: 'dir', x: 1, y: 0 }, state, 0), null);
  assert.equal(bg.handleMove({ type: 'split' }, state, 0), null);
  assert.equal(p0.cells.length, 2);
  assert.equal(p0.cells[0].mass, 800);
  assert.equal(p0.cells[1].mass, 800);
  assert.notEqual(p0.cells[0].id, p0.cells[1].id);
  assert.ok(p0.cells[1].vx > 0);

  // Rate limit: immediate second split within 400 ms does not split.
  assert.equal(bg.handleMove({ type: 'split' }, state, 0), null);
  assert.equal(p0.cells.length, 2);

  // Stop joystick so only impulse acts, tick ~0.55 s (17 ticks), verify launch travel ~3-4 radii.
  assert.equal(bg.handleMove({ type: 'dir', x: 0, y: 0 }, state, 0), null);
  const childR = p0.cells[1].r;
  for (let t = 0; t < 17; t++) bg.tick(state);
  const travel = p0.cells[1].x - 500;
  assert.ok(travel >= childR * 2.2 && travel <= childR * 4.5, 'launch travel: ' + travel + ' vs r=' + childR);

  // Respects 8-cell cap.
  const big = fresh(2);
  big.food = [];
  setCell(big.players[0], 0, 1000, 1000, 16000);
  setCell(big.players[1], 0, 100, 100, 400);
  for (let round = 0; round < 5; round++) {
    assert.equal(bg.handleMove({ type: 'split' }, big, 0), null);
    for (let t = 0; t < 14; t++) bg.tick(big);
  }
  assert.equal(big.players[0].cells.length, A.MAX_CELLS);
  const total = big.players[0].cells.reduce((s, c) => s + c.mass, 0);
  assert.ok(total <= 16000 && total > 14000);
});

test('split cells push apart before mergeAt and merge after', () => {
  const state = fresh(2);
  state.food = [];
  const p0 = state.players[0];
  setCell(state.players[1], 0, 1800, 1800, 400);
  setCell(p0, 0, 800, 800, 1600);
  assert.equal(bg.handleMove({ type: 'dir', x: 1, y: 0 }, state, 0), null);
  assert.equal(bg.handleMove({ type: 'split' }, state, 0), null);
  assert.equal(bg.handleMove({ type: 'dir', x: 0, y: 0 }, state, 0), null);

  assert.equal(p0.cells.length, 2);
  const mergeAt = p0.cells[0].mergeAt;
  assert.ok(mergeAt > state.tick + 250);

  // Force overlap before mergeAt: cells push apart instead of merging.
  p0.cells[0].x = 800; p0.cells[0].y = 800; p0.cells[0].vx = 0; p0.cells[0].vy = 0;
  p0.cells[1].x = 810; p0.cells[1].y = 800; p0.cells[1].vx = 0; p0.cells[1].vy = 0;
  bg.tick(state);
  assert.equal(p0.cells.length, 2);
  const dBefore = Math.hypot(p0.cells[1].x - p0.cells[0].x, p0.cells[1].y - p0.cells[0].y);
  assert.ok(dBefore >= p0.cells[0].r + p0.cells[1].r - 1e-4, 'no overlap before mergeAt: ' + dBefore);

  // Advance past mergeAt and place overlapping: cells merge and masses add.
  while (state.tick < mergeAt) bg.tick(state);
  p0.cells[0].x = 800; p0.cells[0].y = 800;
  p0.cells[1].x = 810; p0.cells[1].y = 800;
  bg.tick(state);
  assert.equal(p0.cells.length, 1);
  assert.equal(p0.cells[0].mass, 1600);
});

test('eject reduces mass, creates a pellet, respects min mass, rate limit, and pellet cap', () => {
  const state = fresh(2);
  state.food = [];
  const p0 = state.players[0];
  setCell(state.players[1], 0, 1800, 1800, 400);

  // Below min eject mass (START_MASS + 2 * EJECT_MASS = 472): cannot eject.
  setCell(p0, 0, 500, 500, A.MIN_EJECT_MASS - 1);
  assert.equal(bg.handleMove({ type: 'eject' }, state, 0), null);
  assert.equal(state.pellets.length, 0);
  assert.equal(p0.cells[0].mass, A.MIN_EJECT_MASS - 1);

  // Valid eject.
  setCell(p0, 0, 500, 500, 600);
  assert.equal(bg.handleMove({ type: 'dir', x: 1, y: 0 }, state, 0), null);
  assert.equal(bg.handleMove({ type: 'eject' }, state, 0), null);
  assert.equal(p0.cells[0].mass, 600 - A.EJECT_MASS);
  assert.equal(state.pellets.length, 1);
  assert.equal(state.pellets[0].owner, 0);

  // Rate limit: second eject immediately is ignored.
  assert.equal(bg.handleMove({ type: 'eject' }, state, 0), null);
  assert.equal(state.pellets.length, 1);

  // After 4 ticks (132 ms >= 120 ms), eject succeeds again.
  for (let t = 0; t < 4; t++) bg.tick(state);
  assert.equal(bg.handleMove({ type: 'eject' }, state, 0), null);
  assert.equal(state.pellets.length, 2);

  // Cap pellets at MAX_PELLETS (120), removing oldest.
  setCell(p0, 0, 500, 500, 10000);
  state.pellets = Array.from({ length: A.MAX_PELLETS }, (_, k) => ({
    x: 100,
    y: 100,
    vx: 0,
    vy: 0,
    owner: 1,
    grace: 0,
    tag: k,
  }));
  for (let t = 0; t < 4; t++) bg.tick(state);
  assert.equal(bg.handleMove({ type: 'eject' }, state, 0), null);
  assert.equal(state.pellets.length, A.MAX_PELLETS);
  assert.equal(state.pellets[0].tag, 1, 'oldest pellet removed');
});

test('ejected pellet can be eaten by rivals and by the shooter', () => {
  const state = fresh(2);
  state.food = [];
  const p0 = state.players[0];
  const p1 = state.players[1];
  setCell(p0, 0, 500, 500, 400);
  setCell(p1, 0, 1200, 1200, 400);
  state.pellets = [
    { x: 505, y: 500, vx: 0, vy: 0, owner: 0, grace: 0 },
    { x: 1205, y: 1200, vx: 0, vy: 0, owner: 0, grace: 0 },
  ];

  bg.tick(state);
  assert.equal(state.pellets.length, 0);
  assert.equal(p0.cells[0].mass, 400 + A.PELLET_MASS);
  assert.equal(p1.cells[0].mass, 400 + A.PELLET_MASS);
});

test('eat rule per cell enforces 0.85 ratio, centre inside, shield, and respawns on last cell', () => {
  // 1. Ratio >= 0.85: cannot eat.
  let state = fresh(2);
  state.food = [];
  setCell(state.players[0], 0, 500, 500, 400);
  setCell(state.players[1], 0, 500, 500, 324); // r=18 vs 20 -> 0.90 >= 0.85
  bg.tick(state);
  assert.equal(state.players[1].alive, true);
  assert.equal(state.players[0].eats, 0);

  // 2. Ratio < 0.85 but centre outside: cannot eat.
  state = fresh(2);
  state.food = [];
  setCell(state.players[0], 0, 500, 500, 1600);
  setCell(state.players[1], 0, 555, 500, 400);
  bg.tick(state);
  assert.equal(state.players[1].alive, true);

  // 3. Victim has spawn shield: cannot be eaten.
  state = fresh(2);
  state.food = [];
  setCell(state.players[0], 0, 500, 500, 1600);
  setCell(state.players[1], 0, 510, 500, 400);
  state.players[1].shieldTicks = 10;
  bg.tick(state);
  assert.equal(state.players[1].alive, true);

  // 4. Eater has spawn shield: cannot eat.
  state = fresh(2);
  state.food = [];
  setCell(state.players[0], 0, 500, 500, 1600);
  state.players[0].shieldTicks = 10;
  setCell(state.players[1], 0, 510, 500, 400);
  bg.tick(state);
  assert.equal(state.players[1].alive, true);

  // 5. Victim with 2 cells loses only the eaten cell and stays alive.
  state = fresh(2);
  state.food = [];
  const p0 = state.players[0];
  const p1 = state.players[1];
  setCell(p0, 0, 500, 500, 1600);
  setCell(p1, 0, 525, 500, 400);
  setCell(p1, 1, 1500, 1500, 400);
  bg.tick(state);
  assert.equal(p1.alive, true);
  assert.equal(p1.cells.length, 1);
  assert.equal(p0.eats, 1);
  assert.equal(p0.cells[0].mass, 2000);

  // 6. Eating the last cell triggers respawn countdown and respawns with shield.
  setCell(p1, 0, 510, 500, 400);
  bg.tick(state);
  assert.equal(p1.alive, false);
  assert.equal(p1.cells.length, 0);
  assert.equal(p1.respawnTicks, A.RESPAWN_TICKS);

  for (let i = 0; i < A.RESPAWN_TICKS - 1; i++) {
    bg.tick(state);
    assert.equal(p1.alive, false);
  }
  bg.tick(state);
  assert.equal(p1.alive, true);
  assert.equal(p1.cells.length, 1);
  assert.ok(p1.mass >= A.START_MASS && p1.mass <= A.START_MASS * 1.2);
  assert.equal(p1.shieldTicks, A.SHIELD_TICKS);
});

test('total mass decides winner (including ties) and soft-cap decay applies to total mass', () => {
  const state = fresh(3, { minutes: 2 });
  state.food = [];
  // Player 0 has two 500-mass cells = 1000 total; player 1 has one 900-mass cell.
  setCell(state.players[0], 0, 300, 300, 500);
  setCell(state.players[0], 1, 360, 300, 500);
  setCell(state.players[1], 0, 1000, 1000, 900);
  setCell(state.players[2], 0, 1600, 1600, 400);
  state.tick = state.timeLimitTicks - 1;

  assert.equal(bg.tick(state), true);
  assert.equal(state.winner, 0);
  assert.deepEqual(state.winners, [0]);
  assert.equal(bg.tick(state), false, 'stops ticking after game ends');

  // Ties on total mass share winners.
  const tied = fresh(3, { minutes: 2 });
  tied.food = [];
  setCell(tied.players[0], 0, 300, 300, 400);
  setCell(tied.players[0], 1, 360, 300, 400);
  setCell(tied.players[1], 0, 1000, 1000, 800);
  setCell(tied.players[2], 0, 1600, 1600, 400);
  tied.tick = tied.timeLimitTicks - 1;
  bg.tick(tied);
  assert.deepEqual(tied.winners, [0, 1]);
  assert.equal(tied.winner, 0);

  // Soft-cap decay applies when total mass > DECAY_START_MASS across multiple small cells.
  const decayState = fresh(2);
  decayState.food = [];
  for (let ci = 0; ci < 4; ci++) {
    setCell(decayState.players[0], ci, 400 + ci * 120, 500, 1000); // total 4000 > 2500
  }
  setCell(decayState.players[1], 0, 1500, 1500, 400);
  bg.tick(decayState);
  assert.ok(decayState.players[0].mass < 4000, 'decay shrinks total mass above soft cap');
});

test('options are read from state._options and ignore state.options', () => {
  assert.equal(fresh(2).timeLimitTicks, 3 * 60 * A.TICKS_PER_SEC);
  assert.equal(fresh(2, { minutes: 2 }).timeLimitTicks, 2 * 60 * A.TICKS_PER_SEC);
  assert.equal(fresh(2, { minutes: '5' }).timeLimitTicks, 5 * 60 * A.TICKS_PER_SEC);
  assert.equal(fresh(2, { minutes: 99 }).timeLimitTicks, 3 * 60 * A.TICKS_PER_SEC);

  const s = bg.createState();
  s.options = { minutes: 2 };
  bg.initGame(s, 2);
  assert.equal(s.timeLimitTicks, 3 * 60 * A.TICKS_PER_SEC);
});

test('invalid moves return an error key, exist in server lang files, and do not change state', () => {
  const state = fresh(2);
  const snap = JSON.stringify(state);
  const badMoves = [
    null,
    {},
    { pass: true },
    { type: 'pos', x: 100, y: 100 },
    { type: 'dir', x: NaN, y: 0 },
    { type: 'dir', x: Infinity, y: 0 },
    { type: 'dir', x: 0, y: -Infinity },
    { type: 'dir', x: 1e6, y: 0 },
    { type: 'dir', x: 0, y: -500 },
    { type: 'dir', x: '1', y: 0 },
    { type: 'dir', x: null, y: 0 },
  ];

  const seenErrs = new Set();
  for (const mv of badMoves) {
    const err = bg.handleMove(mv, state, 0);
    assert.equal(typeof err, 'string');
    assert.ok(err.length > 0);
    seenErrs.add(err);
    assert.equal(JSON.stringify(state), snap, 'invalid move must not mutate state');
  }

  const seatErr = bg.handleMove({ type: 'dir', x: 1, y: 0 }, state, 2);
  assert.equal(seatErr, 'bg_not_player');
  seenErrs.add(seatErr);
  assert.equal(JSON.stringify(state), snap);

  // Dead player cannot split or eject.
  const deadState = fresh(2);
  deadState.players[0].alive = false;
  deadState.players[0].cells = [];
  const deadSplitErr = bg.handleMove({ type: 'split' }, deadState, 0);
  const deadEjectErr = bg.handleMove({ type: 'eject' }, deadState, 0);
  assert.equal(deadSplitErr, 'bg_not_alive');
  assert.equal(deadEjectErr, 'bg_not_alive');
  seenErrs.add(deadSplitErr);

  assert.deepEqual(bg.moveDelta({ type: 'dir', x: 1, y: 0 }), { op: 'bg_dir' });
  assert.equal(bg.moveDelta({ type: 'split' }), null);
  assert.equal(bg.moveDelta({ type: 'eject' }), null);

  state.winner = 0;
  const overErr = bg.handleMove({ type: 'dir', x: 1, y: 0 }, state, 0);
  assert.equal(overErr, 'g_game_over');
  seenErrs.add(overErr);

  const zh = require('../lang/server-zh');
  const en = require('../lang/server-en');
  for (const key of seenErrs) {
    assert.ok(zh[key], 'zh missing ' + key);
    assert.ok(en[key], 'en missing ' + key);
  }
});

test('playerView guards uninitialized state and sends integer cells and flat pellets', () => {
  const uninit = bg.createState();
  assert.doesNotThrow(() => bg.playerView(uninit, 0));

  const state = fresh(3);
  setCell(state.players[0], 0, 123.456, 789.123, 500);
  state.pellets = [{ x: 312.6, y: 418.2, vx: 0, vy: 0, owner: 1, grace: 0 }];
  const view = bg.playerView(state, 0);
  assert.equal(view.rng, undefined);
  assert.equal(view.players[0].cells.length, 1);
  assert.equal(view.players[0].cells[0].x, 123);
  assert.equal(view.players[0].cells[0].y, 789);
  assert.equal(view.players[0].cells[0].r, Math.round(Math.sqrt(500)));
  assert.ok(Number.isInteger(view.players[0].cells[0].id));
  assert.ok(Array.isArray(view.food));
  assert.equal(view.food.length, A.MAX_FOOD * 2);
  assert.deepEqual(view.pellets, [313, 418, 1]);
});

test('bot never mutates state and returns valid dir, split, and eject moves', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const state = fresh(4, { difficulty });
    const bot = botMod.createBot(1);
    const snap = JSON.stringify(state);
    const frozen = deepFreeze(JSON.parse(snap));
    const mv = bot.getMove(frozen);
    assert.ok(['dir', 'split', 'eject'].includes(mv.type));
    if (mv.type === 'dir') {
      assert.ok(Number.isFinite(mv.x) && Number.isFinite(mv.y));
      assert.ok(Math.hypot(mv.x, mv.y) <= 1.001);
    }
    assert.equal(bg.handleMove(mv, JSON.parse(snap), 1), null);
    assert.equal(JSON.stringify(state), snap);
  }

  // Works on playerView-shaped state without _options.
  const state = fresh(2);
  const view = JSON.parse(JSON.stringify(bg.playerView(state, 0)));
  const mv = botMod.createBot(0).getMove(deepFreeze(view));
  assert.equal(mv.type, 'dir');
  assert.equal(bg.handleMove(mv, state, 0), null);

  // Hard bot splits onto aligned smaller enemy within ~3 radii; easy bot never splits or ejects.
  const origRandom = Math.random;
  try {
    Math.random = () => 0.001;
    const hardState = fresh(2, { difficulty: 'hard' });
    hardState.food = [];
    setCell(hardState.players[0], 0, 500, 500, 1600); // r=40, after split r=28.28 -> can eat r < 24.04
    setCell(hardState.players[1], 0, 595, 500, 400);  // r=20, dist=95 (~2.38 radii)
    const hardBot = botMod.createBot(0);
    const hardView = deepFreeze(JSON.parse(JSON.stringify(bg.playerView(hardState, 0))));
    const first = hardBot.getMove(hardView);
    assert.equal(first.type, 'dir');
    hardState.tick += 1;
    const second = hardBot.getMove(deepFreeze(Object.assign({}, hardView, { tick: hardState.tick })));
    assert.equal(second.type, 'split');
    assert.equal(bg.handleMove(second, hardState, 0), null);

    // Hard bot can also emit eject when eligible and no prey is in split range.
    const ejectState = fresh(2, { difficulty: 'hard' });
    ejectState.food = [1800, 1800];
    setCell(ejectState.players[0], 0, 500, 500, 1200);
    setCell(ejectState.players[1], 0, 1800, 1800, 1200);
    const ejectBot = botMod.createBot(0);
    const eView = deepFreeze(JSON.parse(JSON.stringify(bg.playerView(ejectState, 0))));
    ejectBot.getMove(eView); // sets direction
    const eMove = ejectBot.getMove(deepFreeze(Object.assign({}, eView, { tick: 10 })));
    assert.equal(eMove.type, 'eject');

    // Easy bot never splits or ejects.
    const easyBot = botMod.createBot(0);
    const easyView = deepFreeze(Object.assign({}, JSON.parse(JSON.stringify(bg.playerView(hardState, 0))), { _options: { difficulty: 'easy' } }));
    for (let k = 0; k < 5; k++) {
      const em = easyBot.getMove(deepFreeze(Object.assign({}, easyView, { tick: k * 20 })));
      assert.equal(em.type, 'dir');
    }
  } finally {
    Math.random = origRandom;
  }
});

test('tick with 8 players x 8 cells for 2 minutes of ticks does not throw and stays fast', () => {
  const state = fresh(8, { minutes: 2, seed: 777 });
  for (let i = 0; i < 8; i++) {
    const p = state.players[i];
    const base = p.cells[0];
    for (let ci = 0; ci < 8; ci++) {
      setCell(p, ci, Math.min(1900, Math.max(100, base.x + (ci % 4) * 55)), Math.min(1900, Math.max(100, base.y + Math.floor(ci / 4) * 55)), 500);
      p.cells[ci].mergeAt = 300;
    }
  }

  const diffs = ['easy', 'normal', 'hard'];
  const bots = Array.from({ length: 8 }, (_, i) => botMod.createBot(i));

  const t0 = Date.now();
  for (let t = 0; t < state.timeLimitTicks; t++) {
    if (t % 3 === 0) {
      for (let i = 0; i < 8; i++) {
        const view = Object.assign({}, state, { _options: { difficulty: diffs[i % diffs.length] } });
        const mv = bots[i].getMove(view);
        assert.equal(bg.handleMove(mv, state, i), null);
      }
    }
    const ok = bg.tick(state);
    assert.equal(ok, true);
  }
  const elapsed = Date.now() - t0;

  assert.notEqual(state.winner, null);
  assert.ok(Array.isArray(state.winners) && state.winners.length >= 1);
  assert.ok(elapsed < 4000, '8x8 simulation should stay fast, took ' + elapsed + ' ms');
});
