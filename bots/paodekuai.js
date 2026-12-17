// bots/paodekuai.js
// 跑得快 bot: enumerate every legal play, score it by how fast it empties the hand while keeping
// pairs / triples / straights / bombs together, and pick through the shared difficulty sampler.
exports.name = 'paodekuai';
exports.nightmare = true;

const P = require('../public/js/paodekuai-patterns');
const { botName } = require('./lib/bot-name');
const { isNightmare, pickFor } = require('./lib/difficulty');
const { sampleSearch, dealInto } = require('./lib/sample-search');
const pdk = require('../games/paodekuai');

// Calibrated 2026-11-07 (bot-tier-eval paodekuai --n=300 --dup, 3 seats, 1 round): hard beats random
// 75% (n=40), hard vs easy 70.0%, normal vs easy 67.3%, hard vs normal 57.3%. The game is luck-driven,
// so the tiers sit close together; the sweep put easy at about random strength and the current
// values already give the ordering hard > normal > easy, so they were kept.
const PICK = {
  temp: { easy: 60, normal: 15 },
  maxLoss: { easy: 250, normal: 40 },
};

// Rough number of plays needed to empty `cards`: bombs, airplanes / triples (their extra cards come
// from the lowest leftovers), runs of pairs, straights, then pairs and singles.
function estimateTurns(cards) {
  const cnt = new Array(13).fill(0);
  for (const c of cards) cnt[P.rankVal(c.rank)]++;
  let turns = 0;
  for (let v = 0; v < 13; v++) if (cnt[v] === 4) { turns++; cnt[v] = 0; }

  let wings = 0;
  let v = 0;
  while (v < 13) {
    if (cnt[v] >= 3) {
      let e = v;
      while (e + 1 <= P.SEQ_MAX && cnt[e + 1] >= 3) e++;
      for (let i = v; i <= e; i++) cnt[i] -= 3;
      turns++;
      wings += 2 * (e - v + 1);
      v = e + 1;
    } else {
      v++;
    }
  }
  for (let pass = 1; pass <= 2 && wings > 0; pass++) {
    for (let u = 0; u < 13 && wings > 0; u++) {
      while (wings > 0 && cnt[u] > 0 && (pass === 2 || cnt[u] === 1)) { cnt[u]--; wings--; }
    }
  }

  // runs of at least three pairs
  for (let s = 0; s + 2 <= P.SEQ_MAX; s++) {
    let e = s;
    while (e <= P.SEQ_MAX && cnt[e] >= 2) e++;
    if (e - s >= 3) {
      for (let i = s; i < e; i++) cnt[i] -= 2;
      turns++;
    }
  }
  // straights of at least five
  for (let guard = 0; guard < 6; guard++) {
    let done = true;
    for (let s = 0; s + 4 <= P.SEQ_MAX; s++) {
      let e = s;
      while (e <= P.SEQ_MAX && cnt[e] >= 1) e++;
      if (e - s >= 5) {
        for (let i = s; i < e; i++) cnt[i]--;
        turns++;
        done = false;
        break;
      }
    }
    if (done) break;
  }
  for (let u = 0; u < 13; u++) if (cnt[u] > 0) turns++;
  return turns;
}

function without(hand, cards) {
  const gone = {};
  for (const c of cards) gone[c.id] = true;
  return hand.filter((c) => !gone[c.id]);
}

function scorePlay(cand, hand, ctx) {
  const rem = without(hand, cand.cards);
  if (!rem.length) return 10000;
  const p = cand.play;
  let s = -estimateTurns(rem) * 25;
  s += cand.cards.length * 2;
  let sum = 0;
  for (const c of cand.cards) sum += P.rankVal(c.rank);
  s -= (sum / cand.cards.length) * (ctx.leading ? 1.5 : 2.5);
  if (p.type === 'bomb') {
    // keep bombs for the race: spend one only when it takes the lead of a close finish
    s -= ctx.minOpp <= 3 || rem.length <= 5 ? 5 : 45;
  }
  if (ctx.leading && p.type === 'single' && ctx.minOpp <= 1) s -= 40;
  if (ctx.leading && p.type !== 'single' && ctx.minOpp <= 2) s += 8;
  if (!ctx.leading && ctx.minOpp <= 3) s += 20;
  return s;
}

function heuristicCands(state, playerIndex) {
  const hand = state.hands[playerIndex];
  const n = state.hands.length;
  const leading = !state.lastPlay || state.lastPlay.player === playerIndex;
  const table = leading ? null : state.lastPlay.play;
  const next = state.hands[(playerIndex + 1) % n];
  let minOpp = 99;
  for (let i = 0; i < n; i++) {
    if (i !== playerIndex && Array.isArray(state.hands[i])) minOpp = Math.min(minOpp, state.hands[i].length);
  }
  const plays = P.enumerate(hand, table, {
    mustInclude: !table && state.firstCard && hand.some((c) => c.id === state.firstCard) ? state.firstCard : null,
    nextOneCard: Array.isArray(next) && next.length === 1,
  });
  if (!plays.length) return { cands: [], minOpp, leading };

  const ctx = { leading, minOpp };
  const cands = plays.map((cand) => ({
    move: { cards: cand.cards.map((c) => c.id) },
    score: scorePlay(cand, hand, ctx),
  }));
  // Passing is only on the table when the room does not force a beating play
  if (!leading && state.mustBeat === false) {
    cands.push({ move: { cards: [] }, score: -estimateTurns(hand) * 25 - (minOpp <= 3 ? 60 : 0) });
  }
  return { cands, minOpp, leading };
}

function copyCard(c) {
  return { rank: c.rank, suit: c.suit, id: c.id };
}

function buildWorldFactory(state, me) {
  if (!Array.isArray(state.seenCards)) return null;
  const n = Array.isArray(state.hands) ? state.hands.length : 0;
  if (n < 2 || n > 3) return null;
  const myHand = state.hands[me];
  if (!Array.isArray(myHand)) return null;

  const deck = P.createDeck();
  const deckMap = new Map(deck.map((c) => [c.id, c]));
  const seenSet = new Set();
  for (const id of state.seenCards) {
    if (typeof id !== 'string' || !deckMap.has(id) || seenSet.has(id)) return null;
    seenSet.add(id);
  }
  const mySet = new Set();
  for (const c of myHand) {
    if (!c || !deckMap.has(c.id) || seenSet.has(c.id) || mySet.has(c.id)) return null;
    mySet.add(c.id);
  }

  const others = [];
  let otherLenSum = 0;
  for (let i = 0; i < n; i++) {
    if (i === me) continue;
    if (!Array.isArray(state.hands[i])) return null;
    others.push(i);
    otherLenSum += state.hands[i].length;
  }
  const unknown = deck.filter((c) => !seenSet.has(c.id) && !mySet.has(c.id));
  const undealt = deck.length - n * pdk.HAND_SIZE;
  if (undealt < 0 || unknown.length !== otherLenSum + undealt) return null;

  const template = {};
  for (const k of Object.keys(state)) {
    if (k === 'hands' || k === 'roundResult') continue;
    template[k] = state[k];
  }
  const hardOpts = { ...(state._options || {}), difficulty: 'hard' };
  delete hardOpts.botMs;

  const sizes = others.map((i) => state.hands[i].length);
  const checkPass = !!(state.mustBeat && state.lastPlay && Array.isArray(state.passed));
  const nextOne = others.map((i) => {
    const next = state.hands[(i + 1) % n];
    return Array.isArray(next) && next.length === 1;
  });

  return function deal() {
    let bestDealt = null;
    let bestBad = Infinity;
    const maxTries = checkPass ? 5 : 1;
    for (let t = 0; t < maxTries; t++) {
      const dealt = dealInto(unknown, sizes);
      if (!checkPass) {
        bestDealt = dealt;
        break;
      }
      let bad = 0;
      for (let idx = 0; idx < others.length; idx++) {
        const seat = others[idx];
        if (!state.passed[seat]) continue;
        if (P.enumerate(dealt[idx], state.lastPlay.play, { nextOneCard: nextOne[idx] }).length > 0) bad++;
      }
      if (bad === 0) {
        bestDealt = dealt;
        break;
      }
      if (bad < bestBad) {
        bestBad = bad;
        bestDealt = dealt;
      }
    }

    const world = structuredClone(template);
    world._options = { ...hardOpts };
    if ('botMs' in world) delete world.botMs;
    world.roundResult = null;
    world.hands = new Array(n).fill(null);
    world.hands[me] = P.sortCards(myHand.map(copyCard));
    for (let idx = 0; idx < others.length; idx++) {
      world.hands[others[idx]] = P.sortCards(bestDealt[idx].map(copyCard));
    }
    return world;
  };
}

function buildNightmareCandidates(state, playerIndex, hardMove, leading, minOpp) {
  const hand = state.hands[playerIndex];
  const byId = new Map(hand.map((c) => [c.id, c]));
  const sigOf = (ids) => ids.map((id) => {
    const c = byId.get(id);
    return c ? P.rankVal(c.rank) : -1;
  }).sort((a, b) => a - b).join(',');

  const plays = pdk.legalPlays(state, playerIndex);
  const seen = new Set([sigOf(hardMove.cards)]);
  const rest = [];
  const ctx = { leading, minOpp };

  for (const cand of plays) {
    const ids = cand.cards.map((c) => c.id);
    const sig = sigOf(ids);
    if (seen.has(sig)) continue;
    seen.add(sig);
    rest.push({
      move: { cards: ids },
      isBomb: cand.play && cand.play.type === 'bomb',
      score: scorePlay(cand, hand, ctx),
    });
  }
  if (!leading && state.mustBeat === false && !seen.has('')) {
    seen.add('');
    rest.push({ move: { cards: [] }, isPass: true, score: -Infinity });
  }
  if (1 + rest.length <= 20) return [hardMove, ...rest.map((x) => x.move)];

  const mandatory = [];
  const optional = [];
  for (const item of rest) {
    if (item.isPass || item.isBomb) mandatory.push(item.move);
    else optional.push(item);
  }
  optional.sort((a, b) => b.score - a.score);
  const keep = Math.max(0, 20 - 1 - mandatory.length);
  return [hardMove, ...mandatory, ...optional.slice(0, keep).map((x) => x.move)];
}

function nightmareMove(state, playerIndex, worldBots) {
  const { cands, minOpp, leading } = heuristicCands(state, playerIndex);
  if (!cands.length) return { cards: [] };
  const hardChoice = pickFor(state, cands, PICK) || cands[0].move;
  const moves = buildNightmareCandidates(state, playerIndex, hardChoice, leading, minOpp);
  if (moves.length <= 1) return moves[0] || hardChoice;

  const deal = buildWorldFactory(state, playerIndex);
  if (!deal) return hardChoice;

  const done = (w) => (
    w.phase === 'roundEnd' ||
    w.phase === 'matchEnd' ||
    (w.winner !== null && w.winner !== undefined) ||
    (w.roundResult !== null && w.roundResult !== undefined)
  );
  const reward = (w) => ((w.roundScores && typeof w.roundScores[playerIndex] === 'number') ? w.roundScores[playerIndex] : 0) / 32;

  const res = sampleSearch({
    game: pdk,
    bots: worldBots,
    me: playerIndex,
    moves,
    deal,
    done,
    reward,
    budgetMs: (state._options && state._options.botMs) || 350,
  });
  return res.move || hardChoice;
}

exports.createBot = function (playerIndex) {
  let worldBots = null;
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex: playerIndex,
    getMove: function (state) {
      if (state.phase === 'roundEnd') return { action: 'next_round' };
      const hand = state.hands && state.hands[playerIndex];
      if (!Array.isArray(hand) || hand.length === 0 || hand.some((c) => !c)) return { cards: [] };

      if (isNightmare(state)) {
        const n = state.hands.length;
        if (!worldBots || worldBots.length !== n) {
          worldBots = Array.from({ length: n }, (_, i) => exports.createBot(i));
        }
        return nightmareMove(state, playerIndex, worldBots);
      }

      const { cands } = heuristicCands(state, playerIndex);
      if (!cands.length) return { cards: [] };
      const move = pickFor(state, cands, PICK);
      return move || cands[0].move;
    },
  };
};
