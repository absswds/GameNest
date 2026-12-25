const test = require('node:test');
const assert = require('node:assert/strict');
const ah = require('../games/airhockey');

const T = ah.TABLE;

function fresh(options) {
  const state = ah.createState();
  state._options = Object.assign({}, options);
  ah.initGame(state, 2);
  state.pause = 0;
  return state;
}

// Run ticks until the mallet has reached its target (or n ticks).
function settle(state, n) {
  for (let i = 0; i < (n || 40); i++) ah.tick(state);
}

// Tick until a goal is scored (at most 10 ticks).
function untilGoal(state) {
  const before = state.scores[0] + state.scores[1];
  for (let i = 0; i < 10 && state.scores[0] + state.scores[1] === before; i++) ah.tick(state);
}

test('handleMove returns null for a valid pos move and an error key otherwise', () => {
  const state = fresh();
  assert.equal(ah.handleMove({ type: 'pos', x: 300, y: 800 }, state, 0), null);
  assert.equal(ah.handleMove({ type: 'pos', x: 'a', y: 800 }, state, 0), 'ah_bad_move');
  assert.equal(ah.handleMove({ type: 'pos', x: Infinity, y: 800 }, state, 0), 'ah_bad_move');
  assert.equal(ah.handleMove({ type: 'shoot' }, state, 0), 'ah_bad_move');
  assert.equal(ah.handleMove(null, state, 0), 'ah_bad_move');
  assert.equal(ah.handleMove({}, state, 1), 'ah_bad_move');
  assert.equal(ah.handleMove({ pass: true }, state, 1), 'ah_bad_move');
  assert.equal(ah.handleMove({ type: 'pos', x: 300, y: 800 }, state, 2), 'ah_not_player');
  state.winner = 0;
  assert.equal(ah.handleMove({ type: 'pos', x: 300, y: 800 }, state, 0), 'g_game_over');
});

test('every server error key exists in both server lang packs', () => {
  const zh = require('../lang/server-zh');
  const en = require('../lang/server-en');
  for (const key of ['ah_bad_move', 'ah_not_player', 'g_game_over']) {
    assert.ok(zh[key], 'zh ' + key);
    assert.ok(en[key], 'en ' + key);
  }
});

test('a mallet is clamped to its own half and inside the rails', () => {
  const state = fresh();
  state.puck = { x: 300, y: 500, vx: 0, vy: 0 };
  // Seat 0 owns y >= L/2: asking for the far end keeps it fully on its side of the centre line.
  ah.handleMove({ type: 'pos', x: -500, y: 0 }, state, 0);
  assert.equal(state.mallets[0].tx, T.MALLET_R);
  assert.equal(state.mallets[0].ty, T.HALF + T.MALLET_R);
  // Seat 1 owns y <= L/2.
  ah.handleMove({ type: 'pos', x: 5000, y: 5000 }, state, 1);
  assert.equal(state.mallets[1].tx, T.W - T.MALLET_R);
  assert.equal(state.mallets[1].ty, T.HALF - T.MALLET_R);
  state.puck = { x: 300, y: 200, vx: 0, vy: 0 }; // out of the way of seat 0
  settle(state, 60);
  assert.ok(state.mallets[0].y >= T.HALF + T.MALLET_R - 1e-9);
  assert.ok(state.mallets[1].y <= T.HALF - T.MALLET_R + 1e-9);
});

test('a mallet moves at most MALLET_MAX_STEP per tick and reports that as its velocity', () => {
  const state = fresh();
  state.puck = { x: 300, y: 200, vx: 0, vy: 0 };
  const m = state.mallets[0];
  m.x = 100; m.y = 900; m.tx = 100; m.ty = 900;
  ah.handleMove({ type: 'pos', x: 500, y: 900 }, state, 0);
  ah.tick(state);
  assert.ok(Math.abs(m.x - (100 + T.MALLET_MAX_STEP)) < 0.02);
  assert.ok(Math.abs(m.vx - T.MALLET_MAX_STEP) < 0.02);
});

test('an optional maxStep slows the mallet down (never above the server cap)', () => {
  const state = fresh();
  state.puck = { x: 300, y: 200, vx: 0, vy: 0 };
  const m = state.mallets[0];
  m.x = 100; m.y = 900;
  ah.handleMove({ type: 'pos', x: 500, y: 900, maxStep: 10 }, state, 0);
  ah.tick(state);
  assert.ok(Math.abs(m.x - 110) < 0.02);
  ah.handleMove({ type: 'pos', x: 500, y: 900, maxStep: 999 }, state, 0);
  ah.tick(state);
  assert.ok(Math.abs(m.x - (110 + T.MALLET_MAX_STEP)) < 0.02);
  ah.handleMove({ type: 'pos', x: 100, y: 900, maxStep: 'fast' }, state, 0);
  assert.equal(m.ms, T.MALLET_MAX_STEP);
});

test('room option target is read from state._options (default 7)', () => {
  assert.equal(fresh().target, 7);
  assert.equal(fresh({ target: 5 }).target, 5);
  assert.equal(fresh({ target: '9' }).target, 9);
  assert.equal(fresh({ target: 4 }).target, 7);
  const s = ah.createState();
  s.options = { target: 5 }; // the wrong field must be ignored
  ah.initGame(s, 2);
  assert.equal(s.target, 7);
});

test('a puck crossing a goal line scores, pauses and is re-served on the conceding side', () => {
  const state = fresh();
  // Into seat 1's goal (y = 0): seat 0 scores.
  state.puck = { x: T.W / 2, y: 30, vx: 0, vy: -20 };
  untilGoal(state);
  assert.deepEqual(state.scores, [1, 0]);
  assert.equal(state.lastGoal.by, 0);
  assert.equal(state.pause, T.GOAL_PAUSE_TICKS);
  assert.ok(state.puck.y < T.HALF, 'served in seat 1 half');
  assert.equal(state.puck.vx, 0);
  assert.equal(state.puck.vy, 0);
  // The puck waits while paused, then play resumes.
  const y = state.puck.y;
  for (let i = 0; i < T.GOAL_PAUSE_TICKS; i++) ah.tick(state);
  assert.equal(state.pause, 0);
  assert.equal(state.puck.y, y);
  // Into seat 0's goal (y = L): seat 1 scores, puck served in seat 0's half.
  state.puck = { x: T.W / 2, y: T.L - 30, vx: 0, vy: 20 };
  untilGoal(state);
  assert.deepEqual(state.scores, [1, 1]);
  assert.equal(state.lastGoal.by, 1);
  assert.ok(state.puck.y > T.HALF);
  assert.equal(state.winner, null);
});

test('the rail outside the goal mouth bounces the puck instead of scoring', () => {
  const state = fresh();
  state.puck = { x: 60, y: 40, vx: 0, vy: -20 };
  ah.tick(state);
  assert.deepEqual(state.scores, [0, 0]);
  assert.ok(state.puck.vy > 0, 'bounced back');
  assert.ok(state.puck.y >= T.PUCK_R);
});

test('reaching the target score sets the winner', () => {
  const state = fresh({ target: 5 });
  state.scores = [4, 2];
  state.puck = { x: T.W / 2, y: 30, vx: 0, vy: -20 };
  untilGoal(state);
  assert.deepEqual(state.scores, [5, 2]);
  assert.equal(state.winner, 0);
  assert.equal(ah.tick(state), false, 'no more ticks after the game ends');
});

test('while the puck waits to be served, a mallet stops at its edge instead of lying on it', () => {
  const { PUCK_R, MALLET_R } = ah.TABLE;
  const s = ah.createState();
  ah.initGame(s, 2);
  const seat = s.puck.y > 500 ? 0 : 1;
  const spot = { x: s.puck.x, y: s.puck.y };
  while (s.pause > 0) {
    ah.handleMove({ type: 'pos', x: spot.x, y: spot.y }, s, seat);
    ah.tick(s);
    assert.ok(Math.hypot(s.mallets[seat].x - s.puck.x, s.mallets[seat].y - s.puck.y) >= PUCK_R + MALLET_R - 0.1);
  }
  assert.deepStrictEqual({ x: s.puck.x, y: s.puck.y }, spot);
});

test('a fast mallet hits the puck instead of passing through it, and the speed is capped', () => {
  const state = fresh();
  state.puck = { x: 300, y: 700, vx: 0, vy: 0 };
  const m = state.mallets[0];
  m.x = 300; m.y = 800; m.tx = 300; m.ty = 800;
  ah.handleMove({ type: 'pos', x: 300, y: 560 }, state, 0);
  ah.tick(state);
  assert.ok(state.puck.vy < -10, 'puck sent up the table');
  assert.ok(Math.hypot(state.puck.vx, state.puck.vy) <= T.MAX_PUCK_SPEED + 0.01);
  assert.ok(state.puck.y < m.y - T.MALLET_R - T.PUCK_R + 1, 'puck ends up in front of the mallet');
});

test('a fast puck and a fast mallet meeting head-on never tunnel through each other', () => {
  const state = fresh();
  const m = state.mallets[0];
  m.x = 300; m.y = 800; m.tx = 300; m.ty = 800;
  // 75 units apart, closing at 38 + 45 = 83 units in one tick: without sub-steps the puck centre
  // would end up behind the mallet centre and be pushed toward the goal.
  state.puck = { x: 300, y: 725, vx: 0, vy: T.MAX_PUCK_SPEED };
  ah.handleMove({ type: 'pos', x: 300, y: 560 }, state, 0);
  ah.tick(state);
  assert.ok(state.puck.y < m.y, 'puck stayed in front of the mallet');
  assert.ok(state.puck.vy < 0, 'puck sent back up the table');
  for (let i = 0; i < 10; i++) ah.tick(state);
  assert.deepEqual(state.scores, [0, 0]);
});

// ---------------------------------------------------------------- bot
const botMod = require('../bots/airhockey');

function deepFreeze(o) {
  Object.values(o).forEach((v) => { if (v && typeof v === 'object') deepFreeze(v); });
  return Object.freeze(o);
}

test('bot returns a valid pos move inside its own half and does not mutate state', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    for (const seat of [0, 1]) {
      const state = fresh({ difficulty });
      const bot = botMod.createBot(seat);
      const puckSpots = [
        { x: 300, y: 500, vx: 0, vy: 0 },
        { x: 120, y: 800, vx: 5, vy: -12 },
        { x: 450, y: 200, vx: -8, vy: 20 },
        { x: 26, y: 974, vx: 0, vy: 0 },
        { x: 574, y: 26, vx: 0, vy: 0 },
      ];
      for (const puck of puckSpots) {
        state.puck = puck;
        const snapshot = JSON.stringify(state);
        const frozen = deepFreeze(JSON.parse(snapshot));
        const move = bot.getMove(frozen);
        assert.equal(move.type, 'pos');
        assert.ok(Number.isFinite(move.x) && Number.isFinite(move.y));
        const c = ah.clampToHalf(seat, move.x, move.y);
        assert.ok(Math.abs(c.x - move.x) < 0.11 && Math.abs(c.y - move.y) < 0.11, 'inside own half');
        assert.equal(ah.handleMove(move, JSON.parse(snapshot), seat), null);
        assert.equal(JSON.stringify(state), snapshot);
      }
    }
  }
});

test('bot works on a bare playerView-shaped state without history or options', () => {
  const state = fresh();
  const view = JSON.parse(JSON.stringify(state));
  delete view._options;
  const move = botMod.createBot(1).getMove(view);
  assert.equal(move.type, 'pos');
  assert.equal(ah.handleMove(move, state, 1), null);
});

test('two bots (hard vs easy) finish a game to 5 with a winner', () => {
  const state = fresh({ target: 5 });
  const bots = [botMod.createBot(0), botMod.createBot(1)];
  const views = [{ difficulty: 'hard' }, { difficulty: 'easy' }];
  for (let t = 0; t < 30 * 600 && state.winner === null; t++) {
    for (const seat of [0, 1]) {
      const move = bots[seat].getMove(Object.assign({}, state, { _options: views[seat] }));
      assert.equal(ah.handleMove(move, state, seat), null);
    }
    ah.tick(state);
  }
  assert.notEqual(state.winner, null);
  assert.equal(state.scores[state.winner], 5);
});

// The puck lies still in a seat's half, out of the way of both mallets.
function leaveLying(seat) {
  const state = fresh();
  state.puck = { x: 100, y: seat === 0 ? 700 : 300, vx: 0, vy: 0, spin: 0 };
  state.hold = 0;
  state.holdSeat = seat;
  return state;
}

test('10 second rule: a puck that stays in one half goes to the other player', () => {
  assert.equal(Math.round(T.HOLD_TICKS * T.TICK_MS / 1000), 10);
  for (const seat of [0, 1]) {
    const state = leaveLying(seat);
    settle(state, T.HOLD_TICKS - 1);
    assert.equal(state.lastFoul, null);
    ah.tick(state);
    assert.equal(state.lastFoul.by, seat);
    assert.deepEqual(state.scores, [0, 0], 'nobody scores');
    assert.equal(state.puck.y > T.HALF ? 0 : 1, 1 - seat, 'the other seat has the puck');
    assert.equal(state.pause, T.GOAL_PAUSE_TICKS);
    assert.equal(state.hold, 0);
    settle(state, T.GOAL_PAUSE_TICKS);
    assert.equal(state.hold, 0, 'the pause does not count');
    ah.tick(state);
    assert.equal(state.hold, 1);
    assert.equal(state.holdSeat, 1 - seat);
  }
});

test('10 second rule: holding the puck against a rail counts, crossing the line starts the clock again', () => {
  const pinned = leaveLying(0);
  pinned.puck.x = T.PUCK_R;
  Object.assign(pinned.mallets[0], { x: T.PUCK_R + T.PUCK_R + T.MALLET_R, y: 700 });
  ah.handleMove({ type: 'pos', x: 0, y: 700 }, pinned, 0);
  settle(pinned, T.HOLD_TICKS);
  assert.equal(pinned.lastFoul && pinned.lastFoul.by, 0);

  const passed = leaveLying(0);
  settle(passed, 250);
  passed.puck = { x: 100, y: 510, vx: 0, vy: -20, spin: 0 };
  ah.tick(passed);
  assert.equal(passed.holdSeat, 1);
  assert.equal(passed.hold, 1);
  settle(passed, 60);
  assert.equal(passed.lastFoul, null);
});

test('10 second rule: a puck that stops exactly on the line still counts for the half it came from', () => {
  const state = leaveLying(1);
  settle(state, 5);
  state.puck = { x: 100, y: T.HALF, vx: 0, vy: 0, spin: 0 };
  settle(state, T.HOLD_TICKS - 5);
  assert.equal(state.lastFoul && state.lastFoul.by, 1);
});
