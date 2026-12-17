const { pickFor, isNightmare } = require('./lib/difficulty');
const { sampleSearch } = require('./lib/sample-search');

// Calibrated 2026-11-22 with scripts/bot-tier-eval.js liarsdice --calibrate --dup:
// hard beats temp 13 about 68% and temp 45 about 98% of 40 games.
const PICK = { temp: { easy: 45, normal: 13 }, lossK: { easy: 4, normal: 4 } };

const FACE_ORDER = [2, 3, 4, 5, 6, 1];

function faceRank(face) {
  return face === 1 ? 7 : face;
}

function isLegalRaise(qty, face, currentBid) {
  if (!Number.isInteger(qty) || qty < 1) return false;
  if (!Number.isInteger(face) || face < 1 || face > 6) return false;
  if (!currentBid) return true;
  if (qty > currentBid.qty) return true;
  return qty === currentBid.qty && faceRank(face) > faceRank(currentBid.face);
}

function minimalRaise(currentBid) {
  if (!currentBid) return { type: 'bid', qty: 1, face: 2 };
  const idx = FACE_ORDER.indexOf(currentBid.face);
  if (idx >= 0 && idx < FACE_ORDER.length - 1) {
    return { type: 'bid', qty: currentBid.qty, face: FACE_ORDER[idx + 1] };
  }
  return { type: 'bid', qty: currentBid.qty + 1, face: 2 };
}

function binomAtLeast(n, p, k) {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let prob = 0;
  let comb = 1;
  for (let i = 0; i <= n; i++) {
    if (i >= k) {
      prob += comb * Math.pow(p, i) * Math.pow(1 - p, n - i);
    }
    comb = (comb * (n - i)) / (i + 1);
  }
  return prob;
}

function countOwnMatching(myDice, face, onesWildNow) {
  const wild = Boolean(onesWildNow && face !== 1);
  let count = 0;
  for (const d of myDice) {
    if (d === face || (wild && d === 1)) count++;
  }
  return count;
}

function getTotalDice(state) {
  if (Array.isArray(state.diceCounts) && state.diceCounts.length > 0) {
    return state.diceCounts.reduce((s, c) => s + c, 0);
  }
  if (Array.isArray(state.dice)) {
    return state.dice.reduce((s, d) => s + (Array.isArray(d) ? d.length : 0), 0);
  }
  return 0;
}

function buildCandidates(state, playerIndex) {
  const rawMine = Array.isArray(state.dice) && Array.isArray(state.dice[playerIndex])
    ? state.dice[playerIndex]
    : [];
  const myDice = rawMine.filter((d) => Number.isInteger(d) && d >= 1 && d <= 6);
  const totalDice = Math.max(myDice.length, getTotalDice(state));
  const unknownDice = Math.max(0, totalDice - myDice.length);
  const onesWildNow = Boolean(state.onesWildNow);
  const bid = state.currentBid || null;

  const cands = [];

  if (bid) {
    const ownForBid = countOwnMatching(myDice, bid.face, onesWildNow);
    const pBid = (onesWildNow && bid.face !== 1) ? 1 / 3 : 1 / 6;
    const pBidTrue = binomAtLeast(unknownDice, pBid, Math.max(0, bid.qty - ownForBid));
    const pChallengeWin = 1 - pBidTrue;
    cands.push({
      move: { type: 'challenge' },
      score: (pChallengeWin - 0.44) * 100,
    });
  }

  const minQty = bid ? bid.qty : 1;
  const maxQty = Math.max(minQty + 1, Math.min(totalDice + 1, minQty + 3));

  for (let qty = minQty; qty <= maxQty; qty++) {
    for (const face of FACE_ORDER) {
      if (!isLegalRaise(qty, face, bid)) continue;
      const ownM = countOwnMatching(myDice, face, onesWildNow);
      const pFace = (onesWildNow && face !== 1) ? 1 / 3 : 1 / 6;
      const pSafe = binomAtLeast(unknownDice, pFace, Math.max(0, qty - ownM));
      // Mild bonus for concealing dice / small qty jumps, slight penalty for burning wild 1s early
      const jump = qty - minQty;
      const wildBurn = (onesWildNow && face === 1 && !bid) ? -3 : 0;
      const score = (pSafe - 0.36) * 90 + ownM * 2.5 - jump * 6 + wildBurn;
      cands.push({
        move: { type: 'bid', qty, face },
        score,
      });
    }
  }

  if (cands.length === 0) {
    if (bid && bid.qty >= totalDice) {
      cands.push({ move: { type: 'challenge' }, score: 10 });
    } else {
      cands.push({ move: minimalRaise(bid), score: 0 });
    }
  }

  return cands;
}

// Nightmare: guess the other cups so that they fit the bids made so far, then play the round out.
// How many dice a player holds of the faces they have been bidding says how well a guess fits.
function guessDice(state, me) {
  const n = state.diceCounts.length;
  const roll = (k) => Array.from({ length: k }, () => 1 + Math.floor(Math.random() * 6));
  const dice = state.diceCounts.map((k, i) => (i === me ? state.dice[me].slice() : null));
  for (let p = 0; p < n; p++) {
    if (p === me) continue;
    const faces = [...new Set((state.bidHistory || []).filter((b) => b.player === p).slice(-2).map((b) => b.face))];
    const tries = Array.from({ length: faces.length ? 8 : 1 }, () => roll(state.diceCounts[p]));
    const ws = tries.map((d) => Math.exp(0.7 * faces.reduce((s, f) => s + countOwnMatching(d, f, state.onesWildNow), 0)));
    let r = Math.random() * ws.reduce((a, b) => a + b, 0), at = 0;
    while (at < tries.length - 1 && (r -= ws[at]) > 0) at++;
    dice[p] = tries[at];
  }
  return dice;
}

function nightmareMove(state, me, bots) {
  const game = require('../games/liarsdice');
  const cands = buildCandidates(state, me).sort((a, b) => b.score - a.score).slice(0, 10);
  const alive = state.diceCounts.filter((c) => c > 0).length;
  const { dice, lastReveal, ...open } = state;
  return sampleSearch({
    game, bots, me,
    moves: cands.map((c) => c.move),
    deal: () => Object.assign(structuredClone(open), {
      dice: guessDice(state, me), lastReveal: null,
      _options: Object.assign({}, state._options, { difficulty: 'hard' }),
    }),
    done: (s) => s.phase !== 'playing',
    reward: (s) => (s.lastReveal.loser === me ? -1 : 1 / (alive - 1)),
    budgetMs: (state._options && state._options.botMs) || 250,
    maxWorlds: 1500,
  }).move;
}

function createBot(playerIndex) {
  let bots = null;
  return {
    getMove(state) {
      if (!state) return null;
      if (state.phase === 'reveal') return { type: 'next' };
      if (state.phase !== 'playing') return null;
      if (isNightmare(state) && Array.isArray(state.dice[playerIndex]) && state.dice[playerIndex].length) {
        if (!bots) bots = state.diceCounts.map((_, i) => createBot(i));
        return nightmareMove(state, playerIndex, bots);
      }
      const cands = buildCandidates(state, playerIndex);
      return pickFor(state, cands, PICK);
    },
  };
}

module.exports = {
  name: 'liarsdice',
  nightmare: true,
  createBot,
};
