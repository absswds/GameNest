// games/minigolf.js — turn-based mini golf for 1-6 players on 3/6/9 original holes.
// The server simulates each stroke deterministically (games/lib/minigolf-physics.js) and puts the
// sampled path in state.lastShot.frames; clients only replay it. Balls do not hit each other.
'use strict';

const physics = require('./lib/minigolf-physics');
const { COURSES } = require('./lib/minigolf-courses');

const PHYS = physics.PHYS;
const MAX_STROKES = 6;   // after the 6th stroke without holing out the ball is picked up
const PICKUP_SCORE = 7;
const HOLE_OPTIONS = [3, 6, 9];

function holeCount(state) {
  const o = (state && state._options) || {};
  const n = Number(o.holes);
  return HOLE_OPTIONS.indexOf(n) >= 0 ? n : 9;
}

function cloneCourse(c) {
  return JSON.parse(JSON.stringify(c));
}

function createState() {
  return {
    phase: 'playing',
    numPlayers: 0,
    course: [],
    holeIndex: 0,
    holeShots: 0,
    balls: [],
    scores: [],
    currentPlayer: 0,
    shotSeq: 0,
    lastShot: null,
    winner: null,
    winners: null,
  };
}

function startHole(state, h) {
  const c = state.course[h];
  state.holeIndex = h;
  state.holeShots = 0;
  state.balls = [];
  for (let i = 0; i < state.numPlayers; i++) {
    state.balls.push({ x: c.tee.x, y: c.tee.y, strokes: 0, done: false, holed: false });
  }
  // The first player rotates hole by hole
  state.currentPlayer = h % state.numPlayers;
}

function initGame(state, playerCount) {
  // Room options come from state._options (never state.options)
  const n = Math.max(1, Math.min(6, Number(playerCount) || 1));
  state.numPlayers = n;
  state.course = COURSES.slice(0, holeCount(state)).map(cloneCourse);
  state.scores = [];
  for (let i = 0; i < n; i++) state.scores.push([]);
  state.shotSeq = 0;
  state.lastShot = null;
  state.winner = null;
  state.winners = null;
  state.phase = 'playing';
  startHole(state, 0);
}

function totals(state) {
  return (state.scores || []).map((row) => row.reduce((a, b) => a + (b || 0), 0));
}

function nextActive(state, from) {
  const n = state.numPlayers;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (state.balls[i] && !state.balls[i].done) return i;
  }
  return -1;
}

function finishGame(state) {
  const t = totals(state);
  let best = Infinity;
  t.forEach((v) => { if (v < best) best = v; });
  const winners = [];
  t.forEach((v, i) => { if (v === best) winners.push(i); });
  state.winners = winners;
  state.winner = winners[0];
  state.phase = 'over';
  state.currentPlayer = -1;
}

function handleMove(data, state, playerIndex) {
  if (!state || state.phase === 'over' || (state.winner !== null && state.winner !== undefined)) return 'g_game_over';
  if (!Array.isArray(state.balls) || !state.balls.length) return 'g_game_over';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';
  if (!data || typeof data !== 'object' || data.type !== 'shot') return 'g_unknown_action';
  const { angle, power } = data;
  if (typeof angle !== 'number' || !Number.isFinite(angle)) return 'mg_invalid_shot';
  if (typeof power !== 'number' || !Number.isFinite(power) || power < PHYS.MIN_POWER || power > 1) return 'mg_invalid_shot';
  const ball = state.balls[playerIndex];
  if (!ball || ball.done) return 'mg_ball_done';

  const h = state.holeIndex;
  const course = state.course[h];
  const mIdx = physics.moverIndex(course, state.holeShots);
  const fromX = ball.x;
  const fromY = ball.y;
  const sim = physics.simulate(course, fromX, fromY, angle, power, mIdx);

  ball.strokes += 1;
  let penalty = 0;
  if (sim.result === 'water' || sim.result === 'out') {
    // +1 stroke and the ball goes back to where it was hit from
    penalty = 1;
    ball.strokes += 1;
  } else {
    ball.x = sim.x;
    ball.y = sim.y;
  }
  let pickedUp = false;
  if (sim.result === 'holed') {
    ball.holed = true;
    ball.done = true;
    state.scores[playerIndex][h] = ball.strokes;
  } else if (ball.strokes >= MAX_STROKES) {
    pickedUp = true;
    ball.done = true;
    state.scores[playerIndex][h] = PICKUP_SCORE;
  }

  state.holeShots += 1;
  state.shotSeq += 1;
  // The gate has moved one notch: a resting ball in its way is pushed out beside it
  const gateIdx = physics.moverIndex(course, state.holeShots);
  for (const b of state.balls) {
    if (!b.done) Object.assign(b, physics.pushOutOfMover(course, b.x, b.y, gateIdx));
  }
  const shot = {
    seq: state.shotSeq,
    shooter: playerIndex,
    hole: h,
    mover: mIdx,
    angle,
    power,
    fromX,
    fromY,
    result: sim.result,
    penalty,
    strokes: ball.strokes,
    score: ball.done ? state.scores[playerIndex][h] : null,
    pickedUp,
    holeDone: false,
    fps: PHYS.FPS,
    frames: sim.frames,
  };
  state.lastShot = shot;

  const next = nextActive(state, playerIndex);
  if (next >= 0) state.currentPlayer = next;
  else finishHole(state);
  return null;
}

// Every ball is done: on to the next hole or the final result.
function finishHole(state) {
  if (state.lastShot) state.lastShot.holeDone = true;
  if (state.holeIndex + 1 < state.course.length) startHole(state, state.holeIndex + 1);
  else finishGame(state);
}

function getCurrentActor(state) {
  if (!state || state.phase === 'over' || (state.winner !== null && state.winner !== undefined)) return -1;
  return typeof state.currentPlayer === 'number' ? state.currentPlayer : -1;
}

// The server skips a seat whose player is gone: `idx` is the next seat that is still taken and
// `active` the set of all of them. The turn goes to the next of those with a ball in play. Once they
// have all finished, the balls of the absent players are picked up (7 for the hole) and the game
// goes on; waiting for them would leave the table without anyone to move.
function setCurrentActor(state, idx, active) {
  if (!state || !Array.isArray(state.balls) || !state.balls.length) return;
  const gone = state.currentPlayer;
  const n = state.numPlayers;
  const firstPresentFrom = (from) => {
    for (let k = 0; k < n; k++) {
      const i = (from + k) % n;
      const present = active ? active.has(i) : i !== gone;
      if (present && !state.balls[i].done) { state.currentPlayer = i; return true; }
    }
    return false;
  };
  if (firstPresentFrom(idx)) return;
  state.balls.forEach((b, i) => {
    if (b.done) return;
    b.done = true;
    state.scores[i][state.holeIndex] = PICKUP_SCORE;
  });
  finishHole(state);
  if (state.phase !== 'over') firstPresentFrom(state.currentPlayer);
}

// A legal stroke: straight at the cup, firm enough to get there on open grass.
function botFallback(state, idx) {
  const course = state && state.course && state.course[state.holeIndex];
  const ball = state && state.balls && state.balls[idx];
  if (!course || !ball) return { type: 'shot', angle: 0, power: 0.5 };
  const dx = course.cup.x - ball.x;
  const dy = course.cup.y - ball.y;
  const dist = Math.hypot(dx, dy);
  const v = Math.sqrt(2 * PHYS.FRICTION * dist);
  const power = Math.max(0.1, Math.min(1, v / PHYS.MAX_SPEED));
  return { type: 'shot', angle: Math.atan2(dy, dx), power };
}

const BOT_PAUSE_MS = 900;
const BOT_AIM_MS = 1100;
const HOLE_CARD_MS = 1800;
const BOT_DELAY_MAX_MS = 16000;

// Let the replay (and the next-hole card) finish before the bot strikes again.
function botDelayMs(state) {
  const shot = state && state.lastShot;
  let replayMs = 0;
  if (shot && Array.isArray(shot.frames)) replayMs = (shot.frames.length / 2) * (1000 / (shot.fps || PHYS.FPS));
  const card = shot && shot.holeDone ? HOLE_CARD_MS : 0;
  return Math.min(BOT_DELAY_MAX_MS, Math.round(replayMs + card + BOT_PAUSE_MS + BOT_AIM_MS));
}

exports.name = 'minigolf';
exports.maxPlayers = 6;
exports.minPlayers = 1;
exports.MAX_STROKES = MAX_STROKES;
exports.PICKUP_SCORE = PICKUP_SCORE;
exports.COURSES = COURSES;
exports.physics = physics;
exports.createState = createState;
exports.initGame = initGame;
exports.handleMove = handleMove;
exports.getCurrentActor = getCurrentActor;
exports.setCurrentActor = setCurrentActor;
exports.botFallback = botFallback;
exports.botDelayMs = botDelayMs;
exports.totals = totals;
