// bots/rummikub.js — Rummikub AI with wild card support
const { botName } = require('./lib/bot-name');

exports.name = 'rummikub';
exports.nightmare = true;

const { getDifficulty, isNightmare } = require('./lib/difficulty');

exports.createBot = (playerIndex) => {
  let plan = null; // hard: table rearrangement prepared before entering manipulate mode
  let manipPlan = null; // nightmare: validated manipulate plan
  let breakPlan = null; // nightmare: multi-set break plan
  return {
  name: botName(playerIndex, 'zh'),
  getMove(state) {
    if (isNightmare(state)) {
      if (state.phase === 'manipulate') {
        const mp = manipPlan;
        manipPlan = null;
        if (mp && validateManipPlan(state, mp)) {
          return { action: 'submit', groups: mp.groups };
        }
        return { action: 'cancel' };
      }
      manipPlan = null;
      const acted = state.playedThisTurn[playerIndex] && !state.meldPending;
      const hand = state.hands[playerIndex];
      if (!hand || hand.length === 0) {
        breakPlan = null;
        return { pass: true };
      }
      const stop = () => (acted ? { endTurn: true } : { pass: true });
      const requireBreak = (state._options && state._options.requireBreak !== undefined)
        ? state._options.requireBreak : true;
      const hasBroken = state.hasBroken[playerIndex];

      const res = nightmareMove(state, playerIndex, hand, hasBroken, requireBreak, breakPlan);
      if (res) {
        breakPlan = res.nextBreakPlan || null;
        if (res.manipPlan) {
          manipPlan = res.manipPlan;
          return { action: 'start_manipulate' };
        }
        if (res.move) return res.move;
        return stop();
      }
      // Fallback to hard's move if anything does not add up
      breakPlan = null;
      if (!hasBroken && requireBreak) {
        const need = 30 - (state.meldPending ? state.meldPending.score : 0);
        const combo = findBreakCombo(hand, need, true);
        if (combo) return { tileIds: combo[0].map(t => t.id) };
        return { pass: true };
      }
      const fallbackMove = hardMove(state, hand);
      if (fallbackMove && fallbackMove.groups) {
        manipPlan = buildManipPlanMeta(state, hand, fallbackMove.groups);
        return { action: 'start_manipulate' };
      }
      return fallbackMove || stop();
    }

    const diff = getDifficulty(state);
    if (state.phase === 'manipulate') {
      const groups = plan;
      plan = null;
      return groups ? { action: 'submit', groups } : { action: 'cancel' };
    }
    plan = null;
    const acted = state.playedThisTurn[playerIndex] && !state.meldPending;
    // easy plays a single action per turn; normal/hard keep laying tiles until nothing is left to play
    if (acted && diff === 'easy') return { endTurn: true };
    const hand = state.hands[playerIndex];
    if (!hand || hand.length === 0) return { pass: true };
    const stop = () => (acted ? { endTurn: true } : { pass: true });

    if (diff === 'easy' && Math.random() < 0.35 && !state.meldPending) {
      return { pass: true };
    }

    const requireBreak = (state._options && state._options.requireBreak !== undefined)
      ? state._options.requireBreak : true;
    const hasBroken = state.hasBroken[playerIndex];

    // Try to find valid sets in hand (including wild cards)
    if (!hasBroken && requireBreak) {
      // Initial meld: several disjoint sets may add up to 30; lay them one per call
      // (the server keeps them pending until the total is reached).
      const need = 30 - (state.meldPending ? state.meldPending.score : 0);
      const combo = findBreakCombo(hand, need, diff === 'hard');
      if (combo) return { tileIds: combo[0].map(t => t.id) };
      return { pass: true };
    }

    if (diff === 'hard') {
      const move = hardMove(state, hand);
      if (move && move.groups) { plan = move.groups; return { action: 'start_manipulate' }; }
      return move || stop();
    }

    const candidates = findSets(hand, false);
    if (candidates.length > 0) {
      const best = candidates[0];
      return { tileIds: best.map(t => t.id) };
    }

    // Try to add a single tile to existing table sets
    if (hasBroken || !requireBreak) {
      for (let i = 0; i < hand.length; i++) {
        for (let j = 0; j < state.table.length; j++) {
          const test = [...state.table[j], hand[i]];
          if (isValidForBot(test)) {
            return { tileIds: [hand[i].id], targetSet: j };
          }
        }
      }
    }

    // Note: full table re-manipulation is intentionally not attempted by the bot —
    // a partial reform would drop existing table tiles (now rejected by the server).
    // The bot sticks to safe moves: play a hand set, append one tile, or draw.

    // Can't play, draw (or just end the turn if something was already played)
    return stop();
  },
  };
};

// hard: how many tiles a greedy dump (longest set first) can still get rid of
function dumpCount(hand) {
  let h = hand, total = 0;
  for (let guard = 0; guard < 8; guard++) {
    const sets = findSets(h, false);
    if (!sets.length) break;
    let pick = sets[0];
    for (const x of sets) if (x.length > pick.length) pick = x;
    const ids = new Set(pick.map(t => t.id));
    h = h.filter(t => !ids.has(t.id));
    total += pick.length;
  }
  return total;
}

// hard: choose the play (hand set or table append) that leaves the best follow-up dump.
function hardMove(state, hand) {
  const options = [];
  for (const set of findSets(hand, false).slice(0, 40)) {
    const ids = new Set(set.map(t => t.id));
    const rest = hand.filter(t => !ids.has(t.id));
    const jokers = set.filter(t => t.wild).length;
    options.push({
      move: { tileIds: set.map(t => t.id) },
      value: set.length + dumpCount(rest) - jokers * 0.75,
      pts: tileScore(set),
    });
  }
  for (const t of hand) {
    for (let j = 0; j < state.table.length; j++) {
      if (!isValidForBot([...state.table[j], t])) continue;
      const rest = hand.filter(x => x.id !== t.id);
      options.push({
        move: { tileIds: [t.id], targetSet: j },
        value: 1 + dumpCount(rest) - (t.wild ? 0.75 : 0),
        pts: t.wild ? 0 : t.num,
      });
      break;
    }
  }
  // borrow a spare tile from the table (end of a 4+ run, or one tile of a 4-group) to build a new set
  if (state.hasBroken[state.currentPlayer]) {
    for (let j = 0; j < state.table.length; j++) {
      const S = state.table[j];
      if (S.length < 4 || S.some(t => t.wild)) continue;
      const cand = [];
      if (new Set(S.map(t => t.num)).size === 1) S.forEach((t, k) => cand.push([t, S.filter((_, m) => m !== k)]));
      else {
        const sorted = S.slice().sort((a, b) => a.num - b.num);
        cand.push([sorted[0], sorted.slice(1)], [sorted[sorted.length - 1], sorted.slice(0, -1)]);
      }
      for (const [t, restSet] of cand) {
        if (!isValidForBot(restSet)) continue;
        for (const set of findSets(hand.concat([t]), false).slice(0, 30)) {
          if (!set.includes(t)) continue;
          const ids = new Set(set.map(x => x.id));
          const rest = hand.filter(x => !ids.has(x.id));
          const used = set.length - 1;
          if (used < 1) continue;
          const groups = state.table.map((x, k) => (k === j ? restSet : x).map(y => y.id));
          groups.push(set.map(y => y.id));
          options.push({ move: { groups }, value: used + dumpCount(rest) - 0.25, pts: tileScore(set) });
        }
      }
    }
  }
  if (!options.length) return null;
  options.sort((x, y) => (y.value - x.value) || (y.pts - x.pts));
  return options[0].move;
}

function isValidForBot(tiles) {
  if (tiles.length < 3) return false;
  const nonWild = tiles.filter(t => !t.wild);
  if (nonWild.length === 0) return false;
  const colors = new Set(nonWild.map(t => t.color));
  const nums = new Set(nonWild.map(t => t.num));

  // Check duplicates in runs
  const sortedNums = [...nums].sort((a, b) => a - b);
  if (colors.size === 1) {
    if (tiles.length > 13) return false;
    const s = nonWild.map(t => t.num).sort((a, b) => a - b);
    for (let i = 1; i < s.length; i++) {
      if (s[i] === s[i-1]) return false;
    }
    let gaps = 0;
    for (let i = 1; i < s.length; i++) gaps += s[i] - s[i - 1] - 1;
    return gaps <= tiles.filter(t => t.wild).length;
  }

  if (nums.size === 1 && colors.size === nonWild.length && tiles.length <= 4 && nonWild.length >= 2) return true;
  return false;
}

function tileScore(tiles) {
  return tiles.reduce((sum, t) => sum + (t.wild ? 0 : t.num), 0);
}

// Meld value of a set the bot builds: jokers count as the tile they stand for.
function meldValue(tiles) {
  const nonWild = tiles.filter(t => !t.wild);
  if (nonWild.length === 0) return 0;
  if (new Set(nonWild.map(t => t.num)).size === 1) return nonWild[0].num * tiles.length;
  const nums = nonWild.map(t => t.num);
  const min = Math.min(...nums), max = Math.max(...nums);
  let sum = 0;
  for (let n = min; n <= max; n++) sum += n;
  return sum;
}

// Smallest list of disjoint sets from hand whose meld values total >= need, or null.
function findBreakCombo(hand, need, preferMany) {
  const cands = findSets(hand, false).slice(0, 60)
    .map(set => ({ set, ids: set.map(t => t.id), val: meldValue(set) }));
  const dfs = (start, used, total, left, picked) => {
    if (total >= need) return picked;
    if (left === 0) return null;
    for (let i = start; i < cands.length; i++) {
      const c = cands[i];
      if (c.ids.some(id => used.has(id))) continue;
      const next = new Set(used); c.ids.forEach(id => next.add(id));
      const r = dfs(i + 1, next, total + c.val, left - 1, [...picked, c.set]);
      if (r) return r;
    }
    return null;
  };
  if (preferMany) {
    // hard: among combos that reach the target, lay the one that gets rid of the most tiles
    let bestCombo = null, bestTiles = -1;
    const all = (start, used, total, left, picked) => {
      if (total >= need) {
        const n = picked.reduce((a, x) => a + x.length, 0);
        if (n > bestTiles) { bestTiles = n; bestCombo = picked; }
        return;
      }
      if (left === 0) return;
      for (let i = start; i < Math.min(cands.length, 30); i++) {
        const c = cands[i];
        if (c.ids.some(id => used.has(id))) continue;
        const next = new Set(used); c.ids.forEach(id => next.add(id));
        all(i + 1, next, total + c.val, left - 1, [...picked, c.set]);
      }
    };
    all(0, new Set(), 0, 3, []);
    if (bestCombo) return bestCombo;
  }
  for (let depth = 1; depth <= 4; depth++) {
    const r = dfs(0, new Set(), 0, depth, []);
    if (r) return r;
  }
  return null;
}

function findSets(hand, needBreak) {
  const results = [];
  const wilds = hand.filter(t => t.wild);

  // Look for runs (same color, consecutive)
  const byColor = {};
  for (const t of hand) {
    if (t.wild) continue;
    if (!byColor[t.color]) byColor[t.color] = [];
    byColor[t.color].push(t);
  }
  for (const [, tiles] of Object.entries(byColor)) {
    tiles.sort((a, b) => a.num - b.num);
    for (let i = 0; i < tiles.length; i++) {
      const run = [tiles[i]];
      let wildsUsed = 0;
      for (let j = i + 1; j < tiles.length; j++) {
        const last = run[run.length - 1].wild ? run[run.length - 2] : run[run.length - 1];
        if (tiles[j].num === last.num) continue;
        const gap = tiles[j].num - last.num - 1;
        if (gap === 0) {
          run.push(tiles[j]);
        } else if (wildsUsed + gap <= wilds.length) {
          // Use wilds to fill gaps if available
          for (let w = 0; w < gap; w++) run.push(wilds[wildsUsed++]);
          run.push(tiles[j]);
        } else {
          break;
        }
      }
      if (run.length >= 3 && isValidForBot(run)) {
        if (!needBreak || tileScore(run) >= 30) {
          results.push(run);
        }
      }
    }
  }

  // Look for groups (same number, different colors) — include wilds as color-fillers
  const byNum = {};
  for (const t of hand) {
    if (t.wild) continue;
    if (!byNum[t.num]) byNum[t.num] = [];
    if (!byNum[t.num].find(x => x.color === t.color)) {
      byNum[t.num].push(t);
    }
  }
  // Check if wilds can complete groups
  for (const [, tiles] of Object.entries(byNum)) {
    const group = tiles.slice(0, 4);
    if (group.length >= 2) {
      const total = group.length + wilds.length;
      if (total >= 3 && total <= 4) {
        if (!needBreak || tileScore(group) >= 30) {
          const full = [...group];
          for (let w = 0; w < Math.min(wilds.length, 4 - group.length); w++) {
            full.push(wilds[w]);
          }
          results.push(full);
        }
      }
    }
    if (tiles.length >= 3) {
      if (!needBreak || tileScore(tiles.slice(0, 4)) >= 30) {
        results.push(tiles.slice(0, 4));
      }
    }
  }

  results.sort((a, b) => tileScore(b) - tileScore(a));
  return results;
}

// ---- Nightmare mode (DP over tile values 1..13) ----

const RK_COLOR_IDX = { black: 0, blue: 1, red: 2, orange: 3 };
const POW10 = [1, 10, 100, 1000];
const RUN_PAIRS = [
  [0, 0], [0, 1], [0, 2], [0, 3],
  [1, 1], [1, 2], [1, 3],
  [2, 2], [2, 3],
  [3, 3],
];
const PAIR_IDX = new Int8Array(16).fill(-1);
for (let i = 0; i < RUN_PAIRS.length; i++) {
  PAIR_IDX[RUN_PAIRS[i][0] * 4 + RUN_PAIRS[i][1]] = i;
}

const GRP_PAIRS = [
  [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 1], [1, 2], [1, 3], [1, 4],
  [2, 2], [2, 3], [2, 4],
  [3, 3], [3, 4],
  [4, 4],
];
const GRP_IDX = new Int8Array(25).fill(-1);
for (let i = 0; i < GRP_PAIRS.length; i++) {
  GRP_IDX[GRP_PAIRS[i][0] * 5 + GRP_PAIRS[i][1]] = i;
}

let stageSlot = null;

function getStageSlot() {
  if (!stageSlot) stageSlot = new Int32Array(450000).fill(-1);
  return stageSlot;
}

function isClosedPack4(pack4) {
  const s0 = pack4 % 10;
  const s1 = ((pack4 / 10) | 0) % 10;
  const s2 = ((pack4 / 100) | 0) % 10;
  const s3 = ((pack4 / 1000) | 0) % 10;
  return (
    (s0 === 0 || s0 === 3 || s0 === 9) &&
    (s1 === 0 || s1 === 3 || s1 === 9) &&
    (s2 === 0 || s2 === 3 || s2 === 9) &&
    (s3 === 0 || s3 === 3 || s3 === 9)
  );
}

function packAct(u, gAssign, rReal, jRun, mode) {
  return u | (gAssign << 2) | (rReal << 4) | (jRun << 6) | (mode << 8);
}

// Precompute transitions for a single color slot pair s_c (0..9) given (t, h, jAvail).
function colorTransitions(s_c, t, h, jAvail) {
  const l0 = RUN_PAIRS[s_c][0];
  const l1 = RUN_PAIRS[s_c][1];
  const must0 = (l0 === 1 || l0 === 2) ? 1 : 0;
  const must1 = (l1 === 1 || l1 === 2) ? 1 : 0;
  const mustExt = must0 + must1;
  const out = [];

  for (let u = 0; u <= h; u++) {
    const realTot = t + u;
    for (let g = 0; g <= realTot; g++) {
      const rReal = realTot - g;
      if (rReal > 2) continue;
      for (let jRun = 0; jRun <= jAvail; jRun++) {
        const rTot = rReal + jRun;
        if (rTot > 2 || rTot < mustExt) continue;
        if (rTot === 0) {
          out.push({ ns: 0, u, g, rReal, jRun, mode: 0 });
        } else if (rTot === 1) {
          if (must0 && !must1) {
            const nl0 = l0 < 3 ? l0 + 1 : 3;
            out.push({ ns: PAIR_IDX[nl0], u, g, rReal, jRun, mode: 1 });
          } else if (must1 && !must0) {
            const nl1 = l1 < 3 ? l1 + 1 : 3;
            out.push({ ns: PAIR_IDX[nl1], u, g, rReal, jRun, mode: 2 });
          } else {
            // Neither l0 nor l1 is forced (both in {0, 3})
            const nl1 = l1 < 3 ? l1 + 1 : 3;
            out.push({ ns: PAIR_IDX[nl1], u, g, rReal, jRun, mode: 2 });
          }
        } else {
          const nl0 = l0 < 3 ? l0 + 1 : 3;
          const nl1 = l1 < 3 ? l1 + 1 : 3;
          out.push({ ns: PAIR_IDX[nl0 * 4 + nl1], u, g, rReal, jRun, mode: 3 });
        }
      }
    }
  }
  return out;
}

function groupStepChoices(grpCode, g) {
  const a = GRP_PAIRS[grpCode][0];
  const b = GRP_PAIRS[grpCode][1];
  if (g === 0) return [{ ng: grpCode, assign: 0 }];
  if (g === 1) {
    const res = [];
    if (a < b) res.push({ ng: GRP_IDX[(a + 1) * 5 + b], assign: 1 });
    if (b < 4) res.push({ ng: GRP_IDX[a * 5 + (b + 1)], assign: 2 });
    return res;
  }
  // g === 2
  if (b < 4) return [{ ng: GRP_IDX[(a + 1) * 5 + (b + 1)], assign: 3 }];
  return [];
}

function stage4JokerChoices(grpCode, jAvail) {
  const a = GRP_PAIRS[grpCode][0];
  const b = GRP_PAIRS[grpCode][1];
  if (a === 1 || b === 1) return [];
  const aOpts = a === 0 ? [0] : (a === 2 ? [1, 2] : (a === 3 ? [0, 1] : [0]));
  const bOpts = b === 0 ? [0] : (b === 2 ? [1, 2] : (b === 3 ? [0, 1] : [0]));
  const out = [];
  for (let i = 0; i < aOpts.length; i++) {
    for (let j = 0; j < bOpts.length; j++) {
      if (aOpts[i] + bOpts[j] <= jAvail) {
        out.push({ jToA: aOpts[i], jToB: bOpts[j] });
      }
    }
  }
  return out;
}

function classifyTiles(table, hand) {
  const tTiles = Array.from({ length: 14 }, () => [[], [], [], []]);
  const hTiles = Array.from({ length: 14 }, () => [[], [], [], []]);
  const tJokers = [];
  const hJokers = [];

  for (let i = 0; i < table.length; i++) {
    const set = table[i];
    for (let j = 0; j < set.length; j++) {
      const t = set[j];
      if (!t) return null;
      if (t.wild) {
        tJokers.push(t);
      } else {
        const ci = RK_COLOR_IDX[t.color];
        if (ci === undefined || t.num < 1 || t.num > 13) return null;
        tTiles[t.num][ci].push(t);
      }
    }
  }
  for (let i = 0; i < hand.length; i++) {
    const t = hand[i];
    if (!t) return null;
    if (t.wild) {
      hJokers.push(t);
    } else {
      const ci = RK_COLOR_IDX[t.color];
      if (ci === undefined || t.num < 1 || t.num > 13) return null;
      hTiles[t.num][ci].push(t);
    }
  }
  for (let v = 1; v <= 13; v++) {
    for (let c = 0; c < 4; c++) {
      if (tTiles[v][c].length + hTiles[v][c].length > 2) return null;
    }
  }
  if (tJokers.length + hJokers.length > 2) return null;
  return { tTiles, hTiles, tJokers, hJokers };
}

function reconstructTableSolution(records, finalKey, tTiles, hTiles, tJokers, hJokers) {
  const path = new Array(14);
  let k = finalKey;
  for (let v = 13; v >= 1; v--) {
    const rec = records[v].get(k);
    if (!rec) return null;
    path[v] = rec;
    k = rec.prevKey;
  }

  const jFromHand = Math.max(0, (finalKey % 3) - tJokers.length);
  const jPool = tJokers.concat(hJokers.slice(0, jFromHand));
  let jPtr = 0;
  const takeJoker = () => (jPtr < jPool.length ? jPool[jPtr++] : null);

  const open0 = [[], [], [], []];
  const open1 = [[], [], [], []];
  const groups = [];
  let handNonWildPlayed = 0;
  let handValueSum = 0;

  for (let v = 1; v <= 13; v++) {
    const rec = path[v];
    const acts = [rec.a0, rec.a1, rec.a2, rec.a3];
    const grpA = [];
    const grpB = [];

    for (let c = 0; c < 4; c++) {
      const act = acts[c];
      const u = act & 3;
      const gAssign = (act >> 2) & 3;
      const rReal = (act >> 4) & 3;
      const jRun = (act >> 6) & 3;
      const mode = (act >> 8) & 7;

      const realUsed = tTiles[v][c].concat(hTiles[v][c].slice(0, u));
      handNonWildPlayed += u;
      handValueSum += u * v;
      let rPtr = 0;
      const takeReal = () => realUsed[rPtr++];

      if (gAssign === 1) grpA.push(takeReal());
      else if (gAssign === 2) grpB.push(takeReal());
      else if (gAssign === 3) {
        grpA.push(takeReal());
        grpB.push(takeReal());
      }

      if (mode === 0) {
        if (open0[c].length >= 3) groups.push(open0[c]);
        if (open1[c].length >= 3) groups.push(open1[c]);
        open0[c] = [];
        open1[c] = [];
      } else if (mode === 1) {
        const item = rReal >= 1 ? takeReal() : takeJoker();
        if (!item) return null;
        open0[c].push(item);
        if (open1[c].length >= 3) groups.push(open1[c]);
        open1[c] = [];
        const tmp = open0[c]; open0[c] = open1[c]; open1[c] = tmp;
      } else if (mode === 2) {
        const item = rReal >= 1 ? takeReal() : takeJoker();
        if (!item) return null;
        if (open0[c].length >= 3) groups.push(open0[c]);
        open0[c] = [];
        open1[c].push(item);
      } else if (mode === 3) {
        if (rReal === 2) {
          open0[c].push(takeReal());
          open1[c].push(takeReal());
        } else if (rReal === 1 && jRun === 1) {
          const jk = takeJoker();
          const rt = takeReal();
          if (!jk || !rt) return null;
          // Give the real tile to a run that currently lacks real tiles if any
          const o0HasReal = open0[c].some(t => !t.wild);
          if (!o0HasReal && open0[c].length > 0) {
            open0[c].push(rt);
            open1[c].push(jk);
          } else {
            open0[c].push(jk);
            open1[c].push(rt);
          }
        } else if (jRun === 2) {
          const j0 = takeJoker();
          const j1 = takeJoker();
          if (!j0 || !j1) return null;
          open0[c].push(j0);
          open1[c].push(j1);
        }
      }
      if (rPtr !== realUsed.length) return null;
    }

    for (let j = 0; j < rec.jToA; j++) {
      const jk = takeJoker();
      if (!jk) return null;
      grpA.push(jk);
    }
    for (let j = 0; j < rec.jToB; j++) {
      const jk = takeJoker();
      if (!jk) return null;
      grpB.push(jk);
    }
    if (grpA.length > 0) groups.push(grpA);
    if (grpB.length > 0) groups.push(grpB);
  }

  for (let c = 0; c < 4; c++) {
    if (open0[c].length >= 3) groups.push(open0[c]);
    if (open1[c].length >= 3) groups.push(open1[c]);
  }
  if (jPtr !== jPool.length) return null;

  return {
    groups,
    handTilesPlayed: handNonWildPlayed + jFromHand,
    nonWildPlayed: handNonWildPlayed,
    handValueSum,
  };
}

function runTableDP(classified, jHandLimit, deadline) {
  const { tTiles, hTiles, tJokers, hJokers } = classified;
  const jTable = tJokers.length;
  const maxJ = jTable + Math.min(jHandLimit, hJokers.length);
  const slot = getStageSlot();

  let curKeys = [0];
  let curScores = [0];
  const records = new Array(14);

  for (let v = 1; v <= 13; v++) {
    if (performance.now() > deadline) return null;

    let stKeys = [];
    let stScores = [];
    let stPrev = [];
    let stA0 = [];
    let stA1 = [];
    let stA2 = [];
    let stA3 = [];

    // Stage 0: color 0
    {
      const t0 = tTiles[v][0].length;
      const h0 = hTiles[v][0].length;
      for (let i = 0; i < curKeys.length; i++) {
        const endKey = curKeys[i];
        const baseScore = curScores[i];
        const jUsed = endKey % 3;
        const pack4 = (endKey - jUsed) / 3;
        const s0 = pack4 % 10;
        const trans = colorTransitions(s0, t0, h0, maxJ - jUsed);
        for (let ti = 0; ti < trans.length; ti++) {
          const tr = trans[ti];
          const nPack = pack4 + (tr.ns - s0);
          const nJ = jUsed + tr.jRun;
          const prevFromHand = Math.max(0, jUsed - jTable);
          const nowFromHand = Math.max(0, nJ - jTable);
          const handAdd = tr.u * (1000 + v) + (nowFromHand - prevFromHand) * 1000;
          const nScore = baseScore + handAdd;
          const gChoices = groupStepChoices(0, tr.g);
          for (let gi = 0; gi < gChoices.length; gi++) {
            const gc = gChoices[gi];
            const key = (nPack * 3 + nJ) * 15 + gc.ng;
            const act = packAct(tr.u, gc.assign, tr.rReal, tr.jRun, tr.mode);
            const idx = slot[key];
            if (idx < 0) {
              slot[key] = stKeys.length;
              stKeys.push(key);
              stScores.push(nScore);
              stPrev.push(endKey);
              stA0.push(act);
              stA1.push(0);
              stA2.push(0);
              stA3.push(0);
            } else if (nScore > stScores[idx]) {
              stScores[idx] = nScore;
              stPrev[idx] = endKey;
              stA0[idx] = act;
            }
          }
        }
      }
      for (let i = 0; i < stKeys.length; i++) slot[stKeys[i]] = -1;
    }

    // Stages 1..3: colors 1..3
    for (let c = 1; c < 4; c++) {
      const tc = tTiles[v][c].length;
      const hc = hTiles[v][c].length;
      const pow = POW10[c];
      const nKeys = [];
      const nScores = [];
      const nPrev = [];
      const nA0 = [];
      const nA1 = [];
      const nA2 = [];
      const nA3 = [];

      for (let i = 0; i < stKeys.length; i++) {
        const key = stKeys[i];
        const baseScore = stScores[i];
        const grpCode = key % 15;
        const pj = (key - grpCode) / 15;
        const jUsed = pj % 3;
        const pack4 = (pj - jUsed) / 3;
        const sc = ((pack4 / pow) | 0) % 10;
        const trans = colorTransitions(sc, tc, hc, maxJ - jUsed);
        for (let ti = 0; ti < trans.length; ti++) {
          const tr = trans[ti];
          const nPack = pack4 + (tr.ns - sc) * pow;
          const nJ = jUsed + tr.jRun;
          const prevFromHand = Math.max(0, jUsed - jTable);
          const nowFromHand = Math.max(0, nJ - jTable);
          const handAdd = tr.u * (1000 + v) + (nowFromHand - prevFromHand) * 1000;
          const nScore = baseScore + handAdd;
          const gChoices = groupStepChoices(grpCode, tr.g);
          for (let gi = 0; gi < gChoices.length; gi++) {
            const gc = gChoices[gi];
            const nKey = (nPack * 3 + nJ) * 15 + gc.ng;
            const act = packAct(tr.u, gc.assign, tr.rReal, tr.jRun, tr.mode);
            const idx = slot[nKey];
            if (idx < 0) {
              slot[nKey] = nKeys.length;
              nKeys.push(nKey);
              nScores.push(nScore);
              nPrev.push(stPrev[i]);
              nA0.push(stA0[i]);
              nA1.push(c === 1 ? act : stA1[i]);
              nA2.push(c === 2 ? act : stA2[i]);
              nA3.push(c === 3 ? act : stA3[i]);
            } else if (nScore > nScores[idx]) {
              nScores[idx] = nScore;
              nPrev[idx] = stPrev[i];
              nA0[idx] = stA0[i];
              nA1[idx] = c === 1 ? act : stA1[i];
              nA2[idx] = c === 2 ? act : stA2[i];
              nA3[idx] = c === 3 ? act : stA3[i];
            }
          }
        }
      }
      for (let i = 0; i < nKeys.length; i++) slot[nKeys[i]] = -1;
      stKeys = nKeys; stScores = nScores; stPrev = nPrev;
      stA0 = nA0; stA1 = nA1; stA2 = nA2; stA3 = nA3;
    }

    // Stage 4: close & validate groups at value v
    const nextKeys = [];
    const nextScores = [];
    const recMap = new Map();
    for (let i = 0; i < stKeys.length; i++) {
      const key = stKeys[i];
      const baseScore = stScores[i];
      const grpCode = key % 15;
      const pj = (key - grpCode) / 15;
      const jUsed = pj % 3;
      const pack4 = (pj - jUsed) / 3;
      const jChoices = stage4JokerChoices(grpCode, maxJ - jUsed);
      for (let ji = 0; ji < jChoices.length; ji++) {
        const jc = jChoices[ji];
        const nJ = jUsed + jc.jToA + jc.jToB;
        const prevFromHand = Math.max(0, jUsed - jTable);
        const nowFromHand = Math.max(0, nJ - jTable);
        const nScore = baseScore + (nowFromHand - prevFromHand) * 1000;
        const endKey = pack4 * 3 + nJ;
        const idx = slot[endKey];
        if (idx < 0) {
          slot[endKey] = nextKeys.length;
          nextKeys.push(endKey);
          nextScores.push(nScore);
          recMap.set(endKey, {
            prevKey: stPrev[i],
            a0: stA0[i], a1: stA1[i], a2: stA2[i], a3: stA3[i],
            jToA: jc.jToA, jToB: jc.jToB,
          });
        } else if (nScore > nextScores[idx]) {
          nextScores[idx] = nScore;
          recMap.set(endKey, {
            prevKey: stPrev[i],
            a0: stA0[i], a1: stA1[i], a2: stA2[i], a3: stA3[i],
            jToA: jc.jToA, jToB: jc.jToB,
          });
        }
      }
    }
    for (let i = 0; i < nextKeys.length; i++) slot[nextKeys[i]] = -1;

    if (nextKeys.length === 0) return null;

    // Beam guard on pathological dense tables
    if (nextKeys.length > 2500) {
      const order = nextKeys.map((k, idx) => ({ k, s: nextScores[idx] }));
      order.sort((a, b) => b.s - a.s);
      const kept = order.slice(0, 2000);
      curKeys = kept.map(x => x.k);
      curScores = kept.map(x => x.s);
    } else {
      curKeys = nextKeys;
      curScores = nextScores;
    }
    records[v] = recMap;
  }

  let bestEndKey = -1;
  let bestScore = -1;
  for (let i = 0; i < curKeys.length; i++) {
    const endKey = curKeys[i];
    const jUsed = endKey % 3;
    const pack4 = (endKey - jUsed) / 3;
    if (isClosedPack4(pack4) && jUsed >= jTable && curScores[i] > bestScore) {
      bestScore = curScores[i];
      bestEndKey = endKey;
    }
  }
  if (bestEndKey < 0) return null;

  const sol = reconstructTableSolution(records, bestEndKey, tTiles, hTiles, tJokers, hJokers);
  if (!sol) return null;

  // Verify every emitted set and table preservation
  const seenIds = new Set();
  for (let g = 0; g < sol.groups.length; g++) {
    if (!isValidForBot(sol.groups[g])) return null;
    for (let t = 0; t < sol.groups[g].length; t++) {
      const id = sol.groups[g][t].id;
      if (seenIds.has(id)) return null;
      seenIds.add(id);
    }
  }
  let tableCount = tJokers.length;
  for (let v = 1; v <= 13; v++) {
    for (let c = 0; c < 4; c++) {
      for (const t of tTiles[v][c]) {
        tableCount++;
        if (!seenIds.has(t.id)) return null;
      }
    }
  }
  for (const t of tJokers) if (!seenIds.has(t.id)) return null;
  if (seenIds.size !== tableCount + sol.handTilesPlayed) return null;

  return sol;
}

function solveTableAndHand(table, hand, minOppLen, deadline) {
  const classified = classifyTiles(table, hand);
  if (!classified) return null;
  const jHand = classified.hJokers.length;
  const solFull = runTableDP(classified, jHand, deadline);
  if (!solFull) return null;
  if (solFull.handTilesPlayed === 0) return solFull;

  // Keep a joker back only when it is the only tile gained and nobody is close to finishing
  const jUsedFromHand = solFull.handTilesPlayed - solFull.nonWildPlayed;
  if (jUsedFromHand > 0 && solFull.handTilesPlayed < hand.length && minOppLen > 4) {
    for (let lim = 0; lim < jUsedFromHand; lim++) {
      if (performance.now() > deadline - 30) break;
      const solLim = runTableDP(classified, lim, deadline);
      if (solLim && solLim.nonWildPlayed >= solFull.nonWildPlayed) {
        return solLim;
      }
    }
  }
  return solFull;
}

// Initial break DP (hand only, table empty, requires total meld value >= need)
function runBreakDP(classified, need, jHandLimit, deadline) {
  const { tTiles, hTiles, hJokers } = classified;
  const maxJ = Math.min(jHandLimit, hJokers.length);

  // State key: ((pack4 * 3 + jUsed) * 32 + ptsCapped)
  let curMap = new Map();
  curMap.set(0, { score: 0, records: null });
  const vRecords = new Array(14);

  for (let v = 1; v <= 13; v++) {
    if (performance.now() > deadline) return null;

    let stMap = new Map();
    for (const [endKey, val] of curMap) {
      const ptsCapped = endKey % 32;
      const pj = (endKey - ptsCapped) / 32;
      const jUsed = pj % 3;
      const pack4 = (pj - jUsed) / 3;
      const s0 = pack4 % 10;
      const trans = colorTransitions(s0, 0, hTiles[v][0].length, maxJ - jUsed);
      for (let ti = 0; ti < trans.length; ti++) {
        const tr = trans[ti];
        const nPack = pack4 + (tr.ns - s0);
        const nJ = jUsed + tr.jRun;
        const nPts = Math.min(need, ptsCapped + (tr.u + tr.jRun) * v);
        const nScore = val.score + (tr.u + tr.jRun) * 1000 + (tr.u + tr.jRun) * v;
        const gChoices = groupStepChoices(0, tr.g);
        for (let gi = 0; gi < gChoices.length; gi++) {
          const gc = gChoices[gi];
          const key = ((nPack * 3 + nJ) * 32 + nPts) * 15 + gc.ng;
          const act = packAct(tr.u, gc.assign, tr.rReal, tr.jRun, tr.mode);
          const prev = stMap.get(key);
          if (!prev || nScore > prev.score) {
            stMap.set(key, { score: nScore, prevKey: endKey, a0: act, a1: 0, a2: 0, a3: 0 });
          }
        }
      }
    }

    for (let c = 1; c < 4; c++) {
      const pow = POW10[c];
      const nMap = new Map();
      for (const [key, val] of stMap) {
        const grpCode = key % 15;
        const pjp = (key - grpCode) / 15;
        const ptsCapped = pjp % 32;
        const pj = (pjp - ptsCapped) / 32;
        const jUsed = pj % 3;
        const pack4 = (pj - jUsed) / 3;
        const sc = ((pack4 / pow) | 0) % 10;
        const trans = colorTransitions(sc, 0, hTiles[v][c].length, maxJ - jUsed);
        for (let ti = 0; ti < trans.length; ti++) {
          const tr = trans[ti];
          const nPack = pack4 + (tr.ns - sc) * pow;
          const nJ = jUsed + tr.jRun;
          const nPts = Math.min(need, ptsCapped + (tr.u + tr.jRun) * v);
          const nScore = val.score + (tr.u + tr.jRun) * 1000 + (tr.u + tr.jRun) * v;
          const gChoices = groupStepChoices(grpCode, tr.g);
          for (let gi = 0; gi < gChoices.length; gi++) {
            const gc = gChoices[gi];
            const nKey = ((nPack * 3 + nJ) * 32 + nPts) * 15 + gc.ng;
            const act = packAct(tr.u, gc.assign, tr.rReal, tr.jRun, tr.mode);
            const prev = nMap.get(nKey);
            if (!prev || nScore > prev.score) {
              nMap.set(nKey, {
                score: nScore,
                prevKey: val.prevKey,
                a0: val.a0,
                a1: c === 1 ? act : val.a1,
                a2: c === 2 ? act : val.a2,
                a3: c === 3 ? act : val.a3,
              });
            }
          }
        }
      }
      stMap = nMap;
    }

    const nextMap = new Map();
    const recMap = new Map();
    for (const [key, val] of stMap) {
      const grpCode = key % 15;
      const pjp = (key - grpCode) / 15;
      const ptsCapped = pjp % 32;
      const pj = (pjp - ptsCapped) / 32;
      const jUsed = pj % 3;
      const pack4 = (pj - jUsed) / 3;
      const jChoices = stage4JokerChoices(grpCode, maxJ - jUsed);
      for (let ji = 0; ji < jChoices.length; ji++) {
        const jc = jChoices[ji];
        const jAdd = jc.jToA + jc.jToB;
        const nJ = jUsed + jAdd;
        const nPts = Math.min(need, ptsCapped + jAdd * v);
        const nScore = val.score + jAdd * (1000 + v);
        const endKey = (pack4 * 3 + nJ) * 32 + nPts;
        const prev = nextMap.get(endKey);
        if (!prev || nScore > prev.score) {
          nextMap.set(endKey, { score: nScore });
          recMap.set(endKey, {
            prevKey: val.prevKey,
            a0: val.a0, a1: val.a1, a2: val.a2, a3: val.a3,
            jToA: jc.jToA, jToB: jc.jToB,
          });
        }
      }
    }
    if (nextMap.size === 0) return null;
    curMap = nextMap;
    vRecords[v] = recMap;
  }

  let bestEndKey = -1;
  let bestScore = -1;
  for (const [endKey, val] of curMap) {
    const ptsCapped = endKey % 32;
    const pj = (endKey - ptsCapped) / 32;
    const jUsed = pj % 3;
    const pack4 = (pj - jUsed) / 3;
    if (isClosedPack4(pack4) && ptsCapped >= need && val.score > bestScore) {
      bestScore = val.score;
      bestEndKey = endKey;
    }
  }
  if (bestEndKey < 0) return null;

  // Reconstruct using same helper by remapping record keys (only final jUsed matters for jFromHand)
  const remappedRecords = new Array(14);
  const path = new Array(14);
  let k = bestEndKey;
  for (let v = 13; v >= 1; v--) {
    const rec = vRecords[v].get(k);
    if (!rec) return null;
    path[v] = rec;
    k = rec.prevKey;
  }
  // Build fake linear records keyed cleanly for reconstructTableSolution
  const fakeKey = (bestEndKey - (bestEndKey % 32)) / 32;
  let curFake = 0;
  for (let v = 1; v <= 13; v++) {
    const rec = path[v];
    const nextFake = v === 13 ? fakeKey : v;
    remappedRecords[v] = new Map([[nextFake, {
      prevKey: curFake,
      a0: rec.a0, a1: rec.a1, a2: rec.a2, a3: rec.a3,
      jToA: rec.jToA, jToB: rec.jToB,
    }]]);
    curFake = nextFake;
  }

  const sol = reconstructTableSolution(remappedRecords, fakeKey, tTiles, hTiles, [], hJokers);
  if (!sol || sol.groups.length === 0) return null;
  let totalMeldPts = 0;
  const seenIds = new Set();
  for (const g of sol.groups) {
    if (!isValidForBot(g)) return null;
    totalMeldPts += meldValue(g);
    for (const t of g) {
      if (seenIds.has(t.id)) return null;
      seenIds.add(t.id);
    }
  }
  if (totalMeldPts < need) return null;
  return sol;
}

function solveBreak(hand, need, minOppLen, deadline) {
  if (need <= 0 || need > 30) return null;
  const classified = classifyTiles([], hand);
  if (!classified) return null;
  const jHand = classified.hJokers.length;
  const solFull = runBreakDP(classified, need, jHand, deadline);
  if (!solFull) return null;

  const jUsed = solFull.handTilesPlayed - solFull.nonWildPlayed;
  if (jUsed > 0 && solFull.handTilesPlayed < hand.length && minOppLen > 4) {
    for (let lim = 0; lim < jUsed; lim++) {
      if (performance.now() > deadline - 25) break;
      const solLim = runBreakDP(classified, need, lim, deadline);
      if (solLim && solLim.nonWildPlayed >= solFull.nonWildPlayed) {
        return solLim;
      }
    }
  }
  return solFull;
}

function validateBreakPlan(breakPlan, hand, need) {
  if (!Array.isArray(breakPlan) || breakPlan.length === 0) return false;
  const handIds = new Set(hand.map(t => t.id));
  let pts = 0;
  const used = new Set();
  for (const set of breakPlan) {
    if (!Array.isArray(set) || !isValidForBot(set)) return false;
    for (const t of set) {
      if (!handIds.has(t.id) || used.has(t.id)) return false;
      used.add(t.id);
    }
    pts += meldValue(set);
  }
  return pts >= need;
}

function buildManipPlanMeta(state, hand, groups) {
  const tableIds = new Set();
  for (const s of state.table || []) for (const t of s) tableIds.add(t.id);
  const handIds = new Set(hand.map(t => t.id));
  return { groups, tableIds, handIds };
}

function validateManipPlan(state, mp) {
  if (!mp || !Array.isArray(mp.groups) || mp.groups.length === 0) return false;
  const ws = state.workspace;
  if (!Array.isArray(ws) || ws.length === 0) return false;
  const wsMap = new Map();
  for (const t of ws) if (t && t.id) wsMap.set(t.id, t);

  const seen = new Set();
  for (const g of mp.groups) {
    if (!Array.isArray(g) || g.length < 3) return false;
    const realTiles = [];
    for (const id of g) {
      const t = wsMap.get(id);
      if (!t || seen.has(id)) return false;
      seen.add(id);
      realTiles.push(t);
    }
    if (!isValidForBot(realTiles)) return false;
  }

  const reqTable = state.savedTable;
  if (Array.isArray(reqTable)) {
    for (const set of reqTable) {
      for (const t of set) if (!t || !seen.has(t.id)) return false;
    }
  } else if (mp.tableIds) {
    for (const id of mp.tableIds) if (!seen.has(id)) return false;
  }

  const reqHandIds = Array.isArray(state.savedHandIds) ? state.savedHandIds : Array.from(mp.handIds || []);
  let usedOwn = false;
  for (const id of reqHandIds) {
    if (seen.has(id)) { usedOwn = true; break; }
  }
  return usedOwn;
}

function nightmareMove(state, playerIndex, hand, hasBroken, requireBreak, existingBreakPlan) {
  const budgetMs = (state._options && state._options.botMs) || 350;
  const deadline = performance.now() + budgetMs - 15;

  let minOppLen = Infinity;
  const hands = state.hands || [];
  for (let i = 0; i < hands.length; i++) {
    if (i !== playerIndex && Array.isArray(hands[i])) {
      if (hands[i].length < minOppLen) minOppLen = hands[i].length;
    }
  }

  if (!hasBroken && requireBreak) {
    const need = 30 - (state.meldPending ? state.meldPending.score : 0);
    if (validateBreakPlan(existingBreakPlan, hand, need)) {
      const next = existingBreakPlan[0];
      return {
        move: { tileIds: next.map(t => t.id) },
        nextBreakPlan: existingBreakPlan.slice(1),
      };
    }
    const sol = solveBreak(hand, need, minOppLen, deadline);
    if (!sol || !sol.groups.length) return { move: { pass: true } };
    return {
      move: { tileIds: sol.groups[0].map(t => t.id) },
      nextBreakPlan: sol.groups.slice(1),
    };
  }

  const sol = solveTableAndHand(state.table || [], hand, minOppLen, deadline);
  if (!sol) return null; // triggers fallback to hardMove
  if (sol.handTilesPlayed === 0) return { move: null }; // triggers stop()

  if (!state.table || state.table.length === 0) {
    return { move: { tileIds: sol.groups[0].map(t => t.id) } };
  }

  const groups = sol.groups.map(g => g.map(t => t.id));
  return { manipPlan: buildManipPlanMeta(state, hand, groups) };
}
