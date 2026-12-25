// bots/airhockey.js — air hockey bot: defends when the puck heads home, strikes when it is on its side.
// Works on the full server state and on a playerView-shaped state (same fields). Never mutates state;
// it only keeps its own puck history in the closure for the reaction delay.
const { botName } = require('./lib/bot-name');
const { getDifficulty, pickFor } = require('./lib/difficulty');
const game = require('../games/airhockey');

const T = game.TABLE;
const W = T.W, L = T.L, HALF = T.HALF;
const PR = T.PUCK_R, MR = T.MALLET_R;

exports.name = 'airhockey';

// Provisional (not calibrated with bot-tier-eval yet).
//   lag: reaction delay in ticks (puck seen this many ticks late)
//   speed: max mallet travel per tick, sent as the move's maxStep (server cap is T.MALLET_MAX_STEP)
//   aimErr: random error (table units) on the aim point at the far goal line
//   predict: look ahead along the puck path when defending
//   jitter: random wobble of the target (units)
//   defErr: how far off the blocking spot can be, drawn once per incoming shot (units)
//   incoming: a puck coming home faster than this (units/tick) is blocked on the defence line
//             instead of attacked
const CFG = {
  easy: { lag: 7, speed: 15, aimErr: 140, predict: false, jitter: 24, defY: L - 110, defErr: 110, incoming: 3 },
  normal: { lag: 4, speed: 24, aimErr: 60, predict: true, jitter: 8, defY: L - 125, defErr: 85, incoming: 5 },
  hard: { lag: 2, speed: 40, aimErr: 18, predict: true, jitter: 0, defY: L - 135, defErr: 50, incoming: 9 },
};
// Aim choice among direct and bank shots (pickFor: softmax over clearance scores). Provisional.
const PICK = { temp: { easy: 60, normal: 20 }, maxLoss: { easy: 200, normal: 60 } };

// Local frame: own goal at y = L for both seats.
const toLocal = (seat, x, y) => (seat === 0 ? { x, y } : { x: W - x, y: L - y });
const toLocalV = (seat, vx, vy) => (seat === 0 ? { vx, vy } : { vx: -vx, vy: -vy });

// Puck path with the table's own rail bounces (spin included), until it reaches lineY (local, moving +y).
// null if it stops first. The local frame is the table turned half round, so spin keeps its sign.
function predictX(p, lineY) {
  const q = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, spin: p.spin || 0 };
  for (let i = 0; i < 90; i++) {
    if (q.vy <= 0.2) return null;
    q.x += q.vx; q.y += q.vy;
    if (q.x < PR) { q.x = PR; game.railHit(q, 1, 0); }
    if (q.x > W - PR) { q.x = W - PR; game.railHit(q, -1, 0); }
    if (q.y >= lineY) return q.x;
    q.vx *= game.FRICTION; q.vy *= game.FRICTION; q.spin *= game.FRICTION;
  }
  return null;
}
exports.predictX = predictX;

// Puck position k ticks ahead (rails folded in).
function ahead(p, k) {
  let x = p.x + p.vx * k, y = p.y + p.vy * k;
  if (x < PR) x = 2 * PR - x;
  if (x > W - PR) x = 2 * (W - PR) - x;
  if (y < PR) y = 2 * PR - y;
  if (y > L - PR) y = 2 * (L - PR) - y;
  return { x: Math.min(W - PR, Math.max(PR, x)), y: Math.min(L - PR, Math.max(PR, y)) };
}

// Distance from point q to segment a-b.
function segDist(q, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2));
  return Math.hypot(q.x - (a.x + dx * t), q.y - (a.y + dy * t));
}

function aimCandidates(puck, opp, oppGoal, itemLocal) {
  const g0 = oppGoal ? oppGoal.x0 : T.GOAL_X0;
  const g1 = oppGoal ? oppGoal.x1 : T.GOAL_X1;
  const goals = [W / 2, g0 + 35, g1 - 35];
  const cands = [];
  goals.forEach((gx) => {
    const aim = { x: gx, y: 0 };
    cands.push({ move: aim, score: Math.min(220, segDist(opp, puck, aim)) });
  });
  // Bank shots: aim at the goal mirrored in a side rail.
  [-(W / 2) + 2 * PR, 2 * W - W / 2 - 2 * PR].forEach((mx) => {
    const aim = { x: mx, y: 0 };
    const wallX = mx < 0 ? PR : W - PR;
    const t = (wallX - puck.x) / ((mx - puck.x) || 1);
    const hit = { x: wallX, y: puck.y + (0 - puck.y) * t };
    const goal = { x: W / 2, y: 0 };
    const clear = Math.min(segDist(opp, puck, hit), segDist(opp, hit, goal));
    cands.push({ move: aim, score: Math.min(220, clear) - 45 });
  });
  // Opportunistic item grab when the item sits forward of the puck.
  if (itemLocal && itemLocal.y < puck.y - 30 && itemLocal.y > 40) {
    const clear = segDist(opp, puck, itemLocal);
    cands.push({ move: { x: itemLocal.x, y: itemLocal.y }, score: Math.min(180, clear) + 25 });
  }
  return cands;
}

// Pick the most urgent puck (local frame: own goal at y = L).
function pickTargetPuck(pucks, seat) {
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < pucks.length; i++) {
    const raw = pucks[i];
    if (!raw) continue;
    const pl = toLocal(seat, raw.x, raw.y);
    const pv = toLocalV(seat, raw.vx || 0, raw.vy || 0);
    let score;
    if (pv.vy > 0.5) {
      const tGoal = Math.max(0.5, (L - pl.y) / pv.vy);
      score = 2000 - tGoal * 25 + (pl.y > HALF - PR ? 400 : 0);
    } else if (pl.y > HALF - PR) {
      score = 800 + (pl.y - HALF);
    } else {
      score = Math.max(0, 300 - (HALF - pl.y) * 0.5);
    }
    if (score > bestScore) {
      bestScore = score;
      best = { id: raw.id == null ? i : raw.id, x: pl.x, y: pl.y, vx: pv.vx, vy: pv.vy, spin: raw.spin || 0 };
    }
  }
  return best;
}

// Turn a local-frame target into a move: jittered, clamped to my half, with the difficulty's mallet
// speed as maxStep (the server moves the mallet there at that speed, even if no new move comes).
function toMove(seat, target, cfg, myR) {
  let tx = target.x, ty = target.y;
  if (cfg.jitter) {
    tx += (Math.random() * 2 - 1) * cfg.jitter;
    ty += (Math.random() * 2 - 1) * cfg.jitter;
  }
  const c = game.clampToHalf(seat, seat === 0 ? tx : W - tx, seat === 0 ? ty : L - ty, myR);
  return { type: 'pos', x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10, maxStep: cfg.speed };
}

exports.createBot = (seat) => {
  let hist = [];          // recent puck sightings (local frame), for the reaction delay and jam check
  let lastPuckId = null;  // reset history when multiball switches the tracked puck
  let aim = null;         // aim point kept for the current strike
  let strikeKey = null;
  let defOff = null;      // blocking error for the current incoming shot
  let backOff = 0;        // ticks left to back away from a jammed puck

  return {
    name: botName(seat),
    getMove(state) {
      const pucks = state && Array.isArray(state.pucks) && state.pucks.length
        ? state.pucks
        : (state && state.puck ? [state.puck] : null);
      if (!state || !pucks || !Array.isArray(state.mallets) || !state.mallets[seat]) {
        return { type: 'pos', x: W / 2, y: seat === 0 ? L - 120 : 120 };
      }
      const chosen = pickTargetPuck(pucks, seat);
      if (!chosen) {
        return { type: 'pos', x: W / 2, y: seat === 0 ? L - 120 : 120 };
      }
      const diff = getDifficulty(state);
      const cfg = CFG[diff] || CFG.normal;
      const myR = game.malletRadius ? game.malletRadius(state, seat) : MR;
      const ownGoal = game.goalBounds ? game.goalBounds(state, seat) : { x0: T.GOAL_X0, x1: T.GOAL_X1 };
      const oppGoal = game.goalBounds ? game.goalBounds(state, 1 - seat) : { x0: T.GOAL_X0, x1: T.GOAL_X1 };
      const tick = Number(state.tick) || 0;
      const meT = state.mallets[seat];
      const me = toLocal(seat, meT.x, meT.y);
      const oppT = state.mallets[1 - seat] || { x: W / 2, y: seat === 0 ? 120 : L - 120 };
      const opp = toLocal(seat, oppT.x, oppT.y);

      // Reaction delay: act on the puck as it was `lag` ticks ago (stateless callers just see it now).
      const now = { tick, x: chosen.x, y: chosen.y, vx: chosen.vx, vy: chosen.vy, spin: chosen.spin };
      if (lastPuckId !== chosen.id || (hist.length && hist[hist.length - 1].tick > tick)) {
        hist = []; aim = null; strikeKey = null; defOff = null; backOff = 0;
        lastPuckId = chosen.id;
      }
      if (!hist.length || hist[hist.length - 1].tick !== tick) hist.push(now);
      if (hist.length > 20) hist.shift();
      let seen = hist[0];
      for (let i = hist.length - 1; i >= 0; i--) { if (hist[i].tick <= tick - cfg.lag) { seen = hist[i]; break; } }

      if (state.pause > 0) {
        aim = null; defOff = null; backOff = 0;
        hist = []; // the puck only waits for the serve: that must not look like a jam afterwards
        return toMove(seat, { x: W / 2, y: L - 130 }, cfg, myR);
      }

      // Jam: the puck has barely moved for ~half a second right next to my mallet (trapped against
      // a rail or in a corner). Back away toward the open table so it can come loose, then go again.
      const dist = Math.hypot(now.x - me.x, now.y - me.y);
      if (backOff === 0 && hist.length >= 15 && dist < myR + PR + 14) {
        const old = hist[hist.length - 15];
        if (Math.hypot(now.x - old.x, now.y - old.y) < 20) backOff = 10;
      }
      if (backOff > 0) {
        backOff--;
        const cx = W / 2 - now.x, cy = (HALF + L) / 2 - now.y, cl = Math.hypot(cx, cy) || 1;
        return toMove(seat, { x: now.x + cx / cl * (myR + PR + 90), y: now.y + cy / cl * (myR + PR + 90) }, cfg, myR);
      }

      if (seen.y > HALF - PR && !(seen.vy > cfg.incoming && seen.y < cfg.defY - 30)) {
        // Puck on my side: strike it toward the far goal (or through a forward power-up).
        defOff = null;
        const lead = Math.min(8, Math.hypot(seen.x - me.x, seen.y - me.y) / Math.max(8, cfg.speed));
        const p = ahead(seen, lead);
        const key = Math.floor(tick / 45);
        if (!aim || strikeKey !== key) {
          const itemLocal = state.item && diff !== 'easy' ? toLocal(seat, state.item.x, state.item.y) : null;
          const pick = pickFor(state, aimCandidates(p, opp, oppGoal, itemLocal), PICK) || { x: W / 2, y: 0 };
          aim = { x: pick.x + (Math.random() * 2 - 1) * cfg.aimErr, y: 0 };
          if (itemLocal && pick.y > 0) aim.y = pick.y;
          strikeKey = key;
        }
        let dx = aim.x - p.x, dy = aim.y - p.y;
        const dl = Math.hypot(dx, dy) || 1;
        dx /= dl; dy /= dl;
        const behind = (me.x - p.x) * dx + (me.y - p.y) * dy; // < 0: I am on the far side of the puck from the aim
        if (behind < -(myR * 0.6)) return toMove(seat, { x: p.x + dx * 60, y: p.y + dy * 60 }, cfg, myR); // drive through
        // Get round behind the puck first, passing on the side I am already on.
        const side = ((me.x - p.x) * -dy + (me.y - p.y) * dx) >= 0 ? 1 : -1;
        const back = myR + PR + 26, swing = (myR + PR) * 0.8;
        const target = { x: p.x - dx * back - dy * side * swing, y: p.y - dy * back + dx * side * swing };
        return toMove(seat, target.y > L - myR ? { x: p.x, y: p.y } : target, cfg, myR); // no room behind: shove it
      }
      aim = null;
      if (seen.vy > 0.5) {
        // Puck coming toward me: block its path on the defence line.
        if (defOff === null) defOff = (Math.random() * 2 - 1) * cfg.defErr;
        let x = cfg.predict ? predictX(seen, cfg.defY) : seen.x;
        if (x === null) x = seen.x;
        x = Math.min(ownGoal.x1 + 50, Math.max(ownGoal.x0 - 50, x + defOff));
        return toMove(seat, { x, y: cfg.defY }, cfg, myR);
      }
      defOff = null;
      return toMove(seat, { x: W / 2 + (seen.x - W / 2) * 0.35, y: L - 130 }, cfg, myR);
    },
  };
};
