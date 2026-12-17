// bots/bubblegulp.js — Bubble Gulp bot: flees bigger/split-threat bubbles, split-hunts prey,
// chases food/pellets, and rarely ejects pellets. Never mutates state; works on playerView states.
const { botName } = require('./lib/bot-name');
const { getDifficulty } = require('./lib/difficulty');

exports.name = 'bubblegulp';

const START_MASS = 400;
const MIN_SPLIT_MASS = 2 * START_MASS; // 800
const EJECT_MASS = 36;
const MIN_EJECT_MASS = START_MASS + 2 * EJECT_MASS; // 472
const EAT_RATIO = 0.85;
const SPLIT_COOLDOWN_MS = 400;
const EJECT_COOLDOWN_MS = 120;

const CFG = {
  easy: {
    fleeDist: 150,
    chaseDist: 200,
    aimNoise: 0.48,
    fleeNoise: 0.55,
    wallMargin: 80,
    threatRatio: 0.85,
    splitProb: 0,
    ejectProb: 0,
    splitAvoidMult: 1.0,
  },
  normal: {
    fleeDist: 260,
    chaseDist: 380,
    aimNoise: 0.16,
    fleeNoise: 0.2,
    wallMargin: 130,
    threatRatio: 0.87,
    splitProb: 0.35,
    ejectProb: 0.008,
    splitAvoidMult: 1.0,
  },
  hard: {
    fleeDist: 360,
    chaseDist: 560,
    aimNoise: 0.03,
    fleeNoise: 0.04,
    wallMargin: 160,
    threatRatio: 0.9,
    splitProb: 0.85,
    ejectProb: 0.015,
    splitAvoidMult: 1.15,
  },
};

function rotate(vx, vy, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: vx * c - vy * s, y: vx * s + vy * c };
}

function toDirMove(vx, vy, noise) {
  const len = Math.hypot(vx, vy);
  if (!Number.isFinite(len) || len < 1e-6) return { type: 'dir', x: 0, y: 0 };
  let ux = vx / len;
  let uy = vy / len;
  if (noise) {
    const r = rotate(ux, uy, (Math.random() * 2 - 1) * noise);
    ux = r.x;
    uy = r.y;
  }
  const m = Math.hypot(ux, uy) || 1;
  return {
    type: 'dir',
    x: Math.round((ux / m) * 1000) / 1000,
    y: Math.round((uy / m) * 1000) / 1000,
  };
}

function playerCells(p) {
  if (!p || !p.alive) return [];
  if (Array.isArray(p.cells)) {
    const out = [];
    for (let i = 0; i < p.cells.length; i++) {
      const c = p.cells[i];
      if (c && c.r > 0) out.push(c);
    }
    return out;
  }
  return p.r > 0 ? [p] : [];
}

function cellMass(c) {
  return c.mass != null ? c.mass : c.r * c.r;
}

exports.createBot = (seat) => {
  let lastDirX = 0;
  let lastDirY = 0;
  let lastSplitTick = -1000;
  let lastEjectTick = -1000;

  function rememberDir(mv) {
    if (mv && mv.type === 'dir') {
      const mag = Math.hypot(mv.x, mv.y);
      if (mag > 1e-6) {
        lastDirX = mv.x / mag;
        lastDirY = mv.y / mag;
      }
    }
    return mv;
  }

  return {
    name: botName(seat),
    getMove(state) {
      if (!state || !Array.isArray(state.players) || !state.players[seat]) {
        return { type: 'dir', x: 0, y: 0 };
      }
      if (state.winner !== null && state.winner !== undefined) {
        return { type: 'dir', x: 0, y: 0 };
      }
      const me = state.players[seat];
      const myCells = playerCells(me);
      if (myCells.length === 0) return { type: 'dir', x: 0, y: 0 };

      const tick = state.tick || 0;
      const tickMs = state.tickMs || 33;
      if (tick < lastSplitTick) lastSplitTick = -1000;
      if (tick < lastEjectTick) lastEjectTick = -1000;

      const diff = getDifficulty(state);
      const cfg = CFG[diff] || CFG.normal;
      const W = (state.arena && state.arena.w) || 2000;
      const H = (state.arena && state.arena.h) || 2000;
      const players = state.players;

      // Biggest cell and mass-weighted center.
      let biggest = myCells[0];
      let sumM = 0;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < myCells.length; i++) {
        const c = myCells[i];
        const m = cellMass(c);
        sumM += m;
        cx += c.x * m;
        cy += c.y * m;
        if (c.r > biggest.r) biggest = c;
      }
      if (sumM > 0) {
        cx /= sumM;
        cy /= sumM;
      } else {
        cx = biggest.x;
        cy = biggest.y;
      }

      // Collect all active enemy cells (ignoring shielded players).
      const enemyCells = [];
      for (let i = 0; i < players.length; i++) {
        if (i === seat) continue;
        const o = players[i];
        if (!o || !o.alive || (o.shieldTicks || 0) > 0) continue;
        const oCells = playerCells(o);
        for (let ci = 0; ci < oCells.length; ci++) {
          const ec = oCells[ci];
          enemyCells.push({
            cell: ec,
            canSplit: oCells.length < 8 && cellMass(ec) >= MIN_SPLIT_MASS,
          });
        }
      }

      // 1. Flee predators and extra-distant split threats (> 2.4x cell radius).
      if ((me.shieldTicks || 0) <= 5 && enemyCells.length > 0) {
        let fx = 0;
        let fy = 0;
        let threatened = false;
        let wallRefX = cx;
        let wallRefY = cy;
        let maxThreatW = 0;

        for (let mi = 0; mi < myCells.length; mi++) {
          const mc = myCells[mi];
          const mm = cellMass(mc);
          for (let ei = 0; ei < enemyCells.length; ei++) {
            const enemy = enemyCells[ei];
            const ec = enemy.cell;
            const splitThreat = ec.r > mc.r * 2.4 && enemy.canSplit;
            const normalThreat = mc.r < ec.r * cfg.threatRatio;
            if (!normalThreat && !splitThreat) continue;

            const dx = mc.x - ec.x;
            const dy = mc.y - ec.y;
            const d = Math.hypot(dx, dy);
            const extraDist = splitThreat ? ec.r * 2.0 * cfg.splitAvoidMult : 0;
            const dangerDist = ec.r + cfg.fleeDist + extraDist;
            if (d < dangerDist) {
              threatened = true;
              const w = (mm / Math.max(20, d - ec.r)) * (splitThreat ? 1.35 : 1);
              if (w > maxThreatW) {
                maxThreatW = w;
                wallRefX = mc.x;
                wallRefY = mc.y;
              }
              if (d > 1e-4) {
                fx += (dx / d) * w;
                fy += (dy / d) * w;
              } else {
                fx += w;
              }
            }
          }
        }
        if (threatened) {
          if (wallRefX < cfg.wallMargin) fx += ((cfg.wallMargin - wallRefX) / cfg.wallMargin) * 0.015;
          if (wallRefX > W - cfg.wallMargin) fx -= ((wallRefX - (W - cfg.wallMargin)) / cfg.wallMargin) * 0.015;
          if (wallRefY < cfg.wallMargin) fy += ((cfg.wallMargin - wallRefY) / cfg.wallMargin) * 0.015;
          if (wallRefY > H - cfg.wallMargin) fy -= ((wallRefY - (H - cfg.wallMargin)) / cfg.wallMargin) * 0.015;
          return rememberDir(toDirMove(fx, fy, cfg.fleeNoise));
        }
      }

      // 2. Split-attack smaller enemy cells within ~3 radii in front of our cell.
      if (diff !== 'easy' && (me.shieldTicks || 0) <= 0 && myCells.length < 8) {
        const splitReady = (tick - lastSplitTick) * tickMs >= SPLIT_COOLDOWN_MS;
        let bestSplitTarget = null;
        let bestSplitFrom = null;
        let bestSplitScore = 0;

        for (let mi = 0; mi < myCells.length; mi++) {
          const mc = myCells[mi];
          if (cellMass(mc) < MIN_SPLIT_MASS) continue;
          const afterR = mc.r * Math.SQRT1_2;
          const maxPreyR = afterR * EAT_RATIO; // afterR > target.r / 0.85

          for (let ei = 0; ei < enemyCells.length; ei++) {
            const ec = enemyCells[ei].cell;
            if (ec.r >= maxPreyR) continue;
            const dx = ec.x - mc.x;
            const dy = ec.y - mc.y;
            const d = Math.hypot(dx, dy);
            if (d < mc.r * 0.85 || d > mc.r * 3.3) continue;

            // Avoid splitting into range of a bigger predator.
            let risky = false;
            for (let pi = 0; pi < enemyCells.length; pi++) {
              const pred = enemyCells[pi].cell;
              if (pred === ec) continue;
              if (afterR < pred.r * cfg.threatRatio && Math.hypot(ec.x - pred.x, ec.y - pred.y) < pred.r + 160) {
                risky = true;
                break;
              }
            }
            if (risky) continue;

            const score = cellMass(ec) / Math.max(30, d);
            if (score > bestSplitScore) {
              bestSplitScore = score;
              bestSplitTarget = ec;
              bestSplitFrom = mc;
            }
          }
        }

        if (bestSplitTarget && bestSplitFrom) {
          const dx = bestSplitTarget.x - bestSplitFrom.x;
          const dy = bestSplitTarget.y - bestSplitFrom.y;
          const d = Math.hypot(dx, dy) || 1;
          const aligned = (lastDirX !== 0 || lastDirY !== 0) && ((dx / d) * lastDirX + (dy / d) * lastDirY) >= 0.84;
          if (aligned && splitReady && Math.random() < cfg.splitProb) {
            lastSplitTick = tick;
            return { type: 'split' };
          }
          // Line up directly toward the target first.
          return rememberDir(toDirMove(dx, dy, cfg.aimNoise));
        }
      }

      // 3. Rare eject (never on easy).
      if (diff !== 'easy' && (me.shieldTicks || 0) <= 0 && (tick - lastEjectTick) * tickMs >= EJECT_COOLDOWN_MS) {
        const canEject = myCells.some((c) => cellMass(c) >= Math.max(MIN_EJECT_MASS, 700));
        if (canEject && (lastDirX !== 0 || lastDirY !== 0) && Math.random() < cfg.ejectProb) {
          lastEjectTick = tick;
          return { type: 'eject' };
        }
      }

      // 4. Chase an edible smaller enemy cell within chaseDist if safe.
      if ((me.shieldTicks || 0) <= 0) {
        let bestPrey = null;
        let bestFrom = null;
        let bestScore = 0;
        for (let mi = 0; mi < myCells.length; mi++) {
          const mc = myCells[mi];
          for (let ei = 0; ei < enemyCells.length; ei++) {
            const ec = enemyCells[ei].cell;
            if (ec.r >= mc.r * EAT_RATIO) continue;
            const d = Math.hypot(ec.x - mc.x, ec.y - mc.y);
            if (d > mc.r + cfg.chaseDist) continue;
            let risky = false;
            if (diff !== 'easy') {
              for (let pi = 0; pi < enemyCells.length; pi++) {
                const pred = enemyCells[pi].cell;
                if (mc.r < pred.r * cfg.threatRatio && Math.hypot(ec.x - pred.x, ec.y - pred.y) < pred.r + 140) {
                  risky = true;
                  break;
                }
              }
            }
            if (risky) continue;
            const score = cellMass(ec) / Math.max(40, d - mc.r);
            if (score > bestScore) {
              bestScore = score;
              bestPrey = ec;
              bestFrom = mc;
            }
          }
        }
        if (bestPrey && bestFrom) {
          return rememberDir(toDirMove(bestPrey.x - bestFrom.x, bestPrey.y - bestFrom.y, cfg.aimNoise));
        }
      }

      // 5. Chase nearest food dot or ejected pellet, avoiding spots guarded by predators on hard.
      let bestFx = null;
      let bestFy = null;
      let bestFrom = biggest;
      let bestScoreDist2 = Infinity;

      const evalDot = (fx, fy, weight) => {
        for (let mi = 0; mi < myCells.length; mi++) {
          const mc = myCells[mi];
          const dx = fx - mc.x;
          const dy = fy - mc.y;
          let d2 = (dx * dx + dy * dy) * weight;
          if (diff === 'hard') {
            for (let pi = 0; pi < enemyCells.length; pi++) {
              const pred = enemyCells[pi].cell;
              if (mc.r >= pred.r * cfg.threatRatio) continue;
              const pdx = fx - pred.x;
              const pdy = fy - pred.y;
              if (pdx * pdx + pdy * pdy < (pred.r + 130) * (pred.r + 130)) {
                d2 += 400000;
                break;
              }
            }
          }
          if (d2 < bestScoreDist2) {
            bestScoreDist2 = d2;
            bestFx = fx;
            bestFy = fy;
            bestFrom = mc;
          }
        }
      };

      const food = state.food;
      if (Array.isArray(food) && food.length >= 2) {
        for (let fi = 0; fi < food.length - 1; fi += 2) {
          evalDot(food[fi], food[fi + 1], 1);
        }
      }

      const pellets = state.pellets;
      if (Array.isArray(pellets) && pellets.length > 0) {
        if (typeof pellets[0] === 'number') {
          for (let pi = 0; pi < pellets.length - 2; pi += 3) {
            evalDot(pellets[pi], pellets[pi + 1], 0.7);
          }
        } else {
          for (let pi = 0; pi < pellets.length; pi++) {
            const pel = pellets[pi];
            if (pel && (pel.owner !== seat || (pel.grace || 0) <= 0)) {
              evalDot(pel.x, pel.y, 0.7);
            }
          }
        }
      }

      if (bestFx !== null) {
        return rememberDir(toDirMove(bestFx - bestFrom.x, bestFy - bestFrom.y, cfg.aimNoise));
      }

      // 6. Fallback: drift toward arena center.
      return rememberDir(toDirMove(W / 2 - cx, H / 2 - cy, cfg.aimNoise));
    },
  };
};
