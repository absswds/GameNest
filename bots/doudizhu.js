// bots/doudizhu.js
exports.name = 'doudizhu';
exports.nightmare = true;

const { RANKS, rankGroups } = require('./lib/cards');
const { botName } = require('./lib/bot-name');
const { getDifficulty, isNightmare } = require('./lib/difficulty');
const { sampleSearch, dealInto } = require('./lib/sample-search');
const ddz = require('../games/doudizhu');

const SUITS = ['s', 'h', 'c', 'd'];

function rankVal(rank) {
  if (rank === '小王') return 13;
  if (rank === '大王') return 14;
  return RANKS.indexOf(rank);
}

function countBombs(hand) {
  const m = new Map();
  for (const c of hand) m.set(c.rank, (m.get(c.rank)||0)+1);
  let bombs = 0;
  for (const [r, c] of m) if (c === 4) bombs++;
  if (hand.some(c => c.id === 'SJ') && hand.some(c => c.id === 'BJ')) bombs++;
  return bombs;
}

// Lowest play that beats lastPlay, or null. Candidates are validated with the server's own
// detectType/canBeat so the bot never proposes an illegal play (which would hang the room).
function findBeat(hand, lastPlay) {
  if (!lastPlay || !lastPlay.play) return null;
  const tp = lastPlay.play;
  const ok = (cards) => {
    const t = ddz.detectType(cards);
    return t && ddz.canBeat(t, tp) ? cards : null;
  };
  const sorted = [...hand].sort((a, b) => rankVal(a.rank) - rankVal(b.rank));
  const groups = [...rankGroups(hand)].sort((a, b) => rankVal(a[0]) - rankVal(b[0]));
  const byRank = new Map(groups);
  const normal = groups.filter(([r]) => r !== '大王' && r !== '小王');
  let found = null;

  if (tp.type === 'single') {
    for (const c of sorted) { if ((found = ok([c]))) return found; }
  } else if (tp.type === 'pair') {
    for (const [, cs] of normal) { if (cs.length >= 2 && (found = ok(cs.slice(0, 2)))) return found; }
  } else if (tp.type === 'triple' || tp.type === 'triple_one' || tp.type === 'triple_two') {
    for (const [r, cs] of normal) {
      if (cs.length < 3) continue;
      const tri = cs.slice(0, 3);
      if (tp.type === 'triple') found = ok(tri);
      else if (tp.type === 'triple_one') {
        const k = sorted.find(c => c.rank !== r);
        found = k && ok(tri.concat([k]));
      } else {
        const pr = normal.find(([r2, c2]) => r2 !== r && c2.length >= 2);
        found = pr && ok(tri.concat(pr[1].slice(0, 2)));
      }
      if (found) return found;
    }
  } else if (tp.type === 'straight' || tp.type === 'consecutive_pairs' || tp.type === 'plane') {
    const per = tp.type === 'straight' ? 1 : tp.type === 'consecutive_pairs' ? 2 : 3;
    const len = tp.length;
    // ranks 3..A (index 0..11) only; 2 and jokers cannot be part of a run
    for (let start = 0; start + len <= 12; start++) {
      const cards = [];
      for (let i = start; i < start + len; i++) {
        const cs = byRank.get(RANKS[i]);
        if (!cs || cs.length < per) { cards.length = 0; break; }
        cards.push(...cs.slice(0, per));
      }
      if (cards.length && (found = ok(cards))) return found;
    }
  }

  // A bomb beats any non-bomb play; a bigger bomb beats a bomb; the rocket beats everything.
  for (const [, cs] of groups) { if (cs.length === 4 && (found = ok(cs.slice()))) return found; }
  const sj = hand.find(c => c.id === 'SJ');
  const bj = hand.find(c => c.id === 'BJ');
  if (sj && bj && tp.type !== 'rocket') return [sj, bj];
  return null;
}


// Greedy decomposition of a hand into plays, lowest first: runs of pairs / singles, triples with a kicker,
// pairs, singles. Bombs and the rocket are kept apart. Leading the lowest whole group sheds cards faster
// than a lone low card.
function buildPlan(hand) {
  const byRank = new Map();
  for (const c of [...hand].sort((a, b) => rankVal(a.rank) - rankVal(b.rank))) {
    const v = rankVal(c.rank);
    if (!byRank.has(v)) byRank.set(v, []);
    byRank.get(v).push(c);
  }
  const bombs = [];
  for (const [v, cs] of [...byRank]) {
    if (cs.length === 4) { bombs.push(cs.slice()); byRank.delete(v); }
  }
  let rocket = null;
  if (byRank.has(13) && byRank.has(14)) {
    rocket = [byRank.get(13)[0], byRank.get(14)[0]];
    byRank.delete(13); byRank.delete(14);
  }
  const cnt = (v) => (byRank.has(v) ? byRank.get(v).length : 0);
  const take = (v, n) => { const out = byRank.get(v).splice(0, n); if (!byRank.get(v).length) byRank.delete(v); return out; };
  const plays = [];
  while (byRank.size) {
    const v = Math.min(...byRank.keys());
    const n = cnt(v);
    // runs only inside 3..A
    if (v <= 11) {
      let pairRun = 0;
      while (v + pairRun <= 11 && cnt(v + pairRun) === 2) pairRun++;
      if (pairRun >= 3) {
        const cards = [];
        for (let k = 0; k < pairRun; k++) cards.push(...take(v + k, 2));
        plays.push({ cards, rank: v, size: cards.length });
        continue;
      }
      let run = 0;
      while (v + run <= 11 && cnt(v + run) >= 1 && (run === 0 ? cnt(v) === 1 : cnt(v + run) <= 2)) run++;
      if (run >= 5 && cnt(v) === 1) {
        const cards = [];
        for (let k = 0; k < run; k++) cards.push(...take(v + k, 1));
        plays.push({ cards, rank: v, size: cards.length });
        continue;
      }
    }
    if (n === 3) {
      const cards = take(v, 3);
      // kicker: lowest lone card, else lowest pair
      let kv = -1;
      for (const [q, cs] of byRank) if (cs.length === 1 && (kv < 0 || q < kv)) kv = q;
      if (kv >= 0) cards.push(...take(kv, 1));
      else {
        for (const [q, cs] of byRank) if (cs.length === 2 && (kv < 0 || q < kv)) kv = q;
        if (kv >= 0) cards.push(...take(kv, 2));
      }
      plays.push({ cards, rank: v, size: cards.length });
    } else if (n === 2) {
      plays.push({ cards: take(v, 2), rank: v, size: 2 });
    } else {
      plays.push({ cards: take(v, 1), rank: v, size: 1 });
    }
  }
  return { plays, bombs, rocket };
}

// hard bidding: honest hand value (big cards, bombs) minus the number of turns needed to go out
function handValue(hand) {
  const { plays, bombs, rocket } = buildPlan(hand);
  let v = 0;
  for (const c of hand) {
    if (c.id === 'BJ') v += 2;
    else if (c.id === 'SJ') v += 1.5;
    else if (c.rank === '2') v += 1;
    else if (c.rank === 'A') v += 0.4;
  }
  v += bombs.length * 2 + (rocket ? 1.5 : 0);
  v -= (plays.length + bombs.length + (rocket ? 1 : 0) - 8) * 0.6;
  return v;
}

const HT = 2.5;
function isBombPlay(tp) {
  return tp && (tp.type === 'bomb' || tp.type === 'rocket');
}

function findFreePlay(hand, diff, state, playerIndex) {
  const sorted = [...hand].sort((a, b) => rankVal(a.rank) - rankVal(b.rank));
  if (diff === 'easy') return [sorted[0]];
  const { plays, bombs, rocket } = buildPlan(hand);
  if (!plays.length) {
    if (bombs.length) return bombs[0];
    if (rocket) return rocket;
    return [sorted[0]];
  }
  let pick = plays[0];
  if (diff === 'hard') {
    const opp = (state.hands || []).map((h, i) => (i === playerIndex ? 99 : h.length));
    // enemies: the landlord for a farmer, both farmers for the landlord
    const foes = (state.landlord === playerIndex || state.landlord == null)
      ? opp.filter((n) => n < 99)
      : [opp[state.landlord]];
    const minFoe = Math.min(...foes);
    const total = plays.length + bombs.length + (rocket ? 1 : 0);
    if (total <= 2) {
      // out in two plays: lead the one the enemy is least likely to answer, finish with the rest
      const extra = [...plays.map((pl) => pl.cards), ...bombs, ...(rocket ? [rocket] : [])];
      if (extra.length === 2) {
        const strong = extra.find((cs) => { const t = ddz.detectType(cs); return t && (isBombPlay(t) || t.rank >= 12); });
        if (strong) return extra.find((cs) => cs !== strong);
        const top = plays.slice().sort((a, b) => b.rank - a.rank)[0];
        return top.cards;
      }
    }
    if (minFoe <= 2) {
      // an enemy is nearly out: small singles would be answered at once, so lead groups first
      const groups = plays.filter((pl) => pl.size > 1);
      if (groups.length) pick = groups[0];
      else pick = plays[plays.length - 1];
    } else {
      // prefer shedding multi-card plays early while the enemy has to answer them
      const multi = plays.filter((pl) => pl.size >= 3 && pl.rank <= 9);
      if (multi.length) pick = multi[0];
    }
  }
  return ddz.detectType(pick.cards) ? pick.cards : [sorted[0]];
}

function hardBidMove(state, playerIndex) {
  const hand = state.hands[playerIndex];
  const hv = handValue(hand);
  const strong = hv >= HT;
  const bidMode = (state._options && state._options.bidMode) || state.bidMode || 'rob';

  if (bidMode !== 'score' && state.callPhase === 'call') {
    return strong ? { call: true } : { pass: true };
  }
  if (bidMode !== 'score' && state.callPhase === 'rob') {
    if (!state.eligibleForRob || !state.eligibleForRob[playerIndex]) return { passRob: true };
    if (state.robAttempts && state.robAttempts.indexOf(playerIndex) >= 0) return { passRob: true };
    if (hv >= HT + 1.5) return { rob: true };
    return { passRob: true };
  }

  let score = hv >= HT + 2.5 ? 3 : hv >= HT + 1 ? 2 : hv >= HT - 1 ? 1 : 0;
  if (score <= state.currentBid) score = 0;
  return { score };
}

function hardPlayMove(state, playerIndex) {
  const hand = state.hands[playerIndex];
  const lastPlay = state.lastPlay;
  const isFreePlay = !lastPlay || lastPlay.player === playerIndex;

  if (isFreePlay) {
    const toPlay = findFreePlay(hand, 'hard', state, playerIndex);
    return { cards: toPlay.map(c => c.id) };
  }

  const outType = ddz.detectType(hand);
  if (outType && ddz.canBeat(outType, lastPlay.play)) return { cards: hand.map(c => c.id) };

  const isFarmer = state.landlord !== undefined && state.landlord !== null && playerIndex !== state.landlord;
  if (isFarmer && lastPlay.player !== state.landlord) {
    const partnerHand = state.hands[lastPlay.player] || [];
    const tpPartner = lastPlay.play;
    if (partnerHand.length <= 4 || (tpPartner && tpPartner.rank >= 9)) return { cards: [] };
    if (tpPartner && !isBombPlay(tpPartner) && tpPartner.rank >= 6 && hand.length > 4) return { cards: [] };
  }

  let beat = findBeat(hand, lastPlay);
  if (beat) {
    const bt = ddz.detectType(beat);
    if (isBombPlay(bt) && !isBombPlay(lastPlay.play)) {
      const foeCards = isFarmer ? (state.hands[state.landlord] || []).length
        : Math.min(...state.hands.map((h, i) => (i === playerIndex ? 99 : h.length)));
      const rest = hand.length - beat.length;
      if (!(foeCards <= 4 || rest <= 5)) beat = null;
    }
  }
  if (beat) return { cards: beat.map(c => c.id) };
  return { cards: [] };
}

// ---- Nightmare mode (sample search over hidden hands) ----

function createFullDeck() {
  const deck = [];
  for (let r = 0; r < RANKS.length; r++) {
    for (let s = 0; s < SUITS.length; s++) {
      deck.push({ rank: RANKS[r], suit: SUITS[s], id: RANKS[r] + SUITS[s] });
    }
  }
  deck.push({ rank: '小王', suit: '', id: 'SJ' });
  deck.push({ rank: '大王', suit: '', id: 'BJ' });
  return deck;
}

function sortByRank(cards) {
  return cards.sort((a, b) => rankVal(a.rank) - rankVal(b.rank));
}

function groupByRankVal(hand) {
  const sorted = sortByRank([...hand]);
  const byRank = new Map();
  for (const c of sorted) {
    const v = rankVal(c.rank);
    if (!byRank.has(v)) byRank.set(v, []);
    byRank.get(v).push(c);
  }
  return { sorted, byRank };
}

function pickKickerRanks(byRank, excludeSet, minLen) {
  const ranks = [];
  for (const [v, cs] of byRank) if (!excludeSet.has(v) && cs.length >= minLen) ranks.push(v);
  const exact = ranks.filter(v => byRank.get(v).length === minLen);
  const nonBomb = ranks.filter(v => byRank.get(v).length < 4);
  const picked = [];
  const push = (v) => { if (picked.length < 3 && picked.indexOf(v) < 0) picked.push(v); };
  for (let i = 0; i < Math.min(2, exact.length); i++) push(exact[i]);
  if (nonBomb.length) push(nonBomb[0]);
  for (const v of exact) push(v);
  for (const v of nonBomb) push(v);
  for (const v of ranks) push(v);
  return picked;
}

function pickMultiSingleKickers(byRank, excludeSet, count) {
  const pool = [];
  for (const [v, cs] of byRank) {
    if (excludeSet.has(v)) continue;
    for (let i = 0; i < cs.length; i++) pool.push({ card: cs[i], v, len: cs.length });
  }
  if (pool.length < count) return [];
  const useful = [...pool].sort((a, b) => (
    (a.len === 4 ? 3 : a.len === 3 ? 2 : a.len === 2 ? 1 : 0) -
    (b.len === 4 ? 3 : b.len === 3 ? 2 : b.len === 2 ? 1 : 0) ||
    a.v - b.v
  ));
  const lowest = [...pool].sort((a, b) => (a.len === 4 ? 1 : 0) - (b.len === 4 ? 1 : 0) || a.v - b.v);
  return [useful.slice(0, count).map(x => x.card), lowest.slice(0, count).map(x => x.card)];
}

function pickMultiPairKickers(byRank, excludeSet, count) {
  const ranks = [];
  for (const [v, cs] of byRank) if (!excludeSet.has(v) && cs.length >= 2) ranks.push({ v, len: cs.length });
  if (ranks.length < count) return [];
  const useful = [...ranks].sort((a, b) => (a.len === 2 ? 0 : a.len === 3 ? 1 : 2) - (b.len === 2 ? 0 : b.len === 3 ? 1 : 2) || a.v - b.v);
  const lowest = [...ranks].sort((a, b) => (a.len === 4 ? 1 : 0) - (b.len === 4 ? 1 : 0) || a.v - b.v);
  const take = (arr) => arr.slice(0, count).flatMap(x => byRank.get(x.v).slice(0, 2));
  return [take(useful), take(lowest)];
}

function legalPlays(hand, lastPlay) {
  const { byRank } = groupByRankVal(hand);
  const lastType = lastPlay && lastPlay.play ? lastPlay.play : null;
  const needType = lastType ? lastType.type : null;
  const needLen = lastType ? lastType.length : 0;
  const out = [];
  const seenKeys = new Set();

  const tryAdd = (cards, expectType) => {
    const tp = ddz.detectType(cards);
    if (!tp) return;
    if (expectType && tp.type !== expectType) return;
    if (lastType && !ddz.canBeat(tp, lastType)) return;
    const key = cards.map(c => rankVal(c.rank)).sort((a, b) => a - b).join(',');
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    out.push({ cards: cards.map(c => c.id) });
  };

  if (byRank.has(13) && byRank.has(14)) {
    tryAdd([byRank.get(13)[0], byRank.get(14)[0]], 'rocket');
  }
  for (const [, cs] of byRank) {
    if (cs.length === 4) tryAdd(cs.slice(), 'bomb');
  }

  if (!lastType || (needType !== 'bomb' && needType !== 'rocket')) {
    if (!needType || needType === 'single') {
      for (const [, cs] of byRank) tryAdd([cs[0]], 'single');
    }
    if (!needType || needType === 'pair') {
      for (const [, cs] of byRank) if (cs.length >= 2) tryAdd(cs.slice(0, 2), 'pair');
    }
    if (!needType || needType === 'triple') {
      for (const [, cs] of byRank) if (cs.length >= 3) tryAdd(cs.slice(0, 3), 'triple');
    }
    if (!needType || needType === 'triple_one') {
      for (const [v, cs] of byRank) {
        if (cs.length < 3) continue;
        const tri = cs.slice(0, 3);
        for (const kv of pickKickerRanks(byRank, new Set([v]), 1)) {
          tryAdd(tri.concat([byRank.get(kv)[0]]), 'triple_one');
        }
      }
    }
    if (!needType || needType === 'triple_two') {
      for (const [v, cs] of byRank) {
        if (cs.length < 3) continue;
        const tri = cs.slice(0, 3);
        for (const kv of pickKickerRanks(byRank, new Set([v]), 2)) {
          tryAdd(tri.concat(byRank.get(kv).slice(0, 2)), 'triple_two');
        }
      }
    }
    if (!needType || needType === 'straight') {
      for (let start = 0; start <= 7; start++) {
        const cards = [];
        for (let r = start; r <= 11 && byRank.has(r); r++) {
          cards.push(byRank.get(r)[0]);
          if (cards.length >= 5 && (!needType || cards.length === needLen)) {
            tryAdd(cards.slice(), 'straight');
          }
        }
      }
    }
    if (!needType || needType === 'consecutive_pairs') {
      for (let start = 0; start <= 9; start++) {
        const cards = [];
        for (let r = start; r <= 11 && (byRank.get(r)?.length || 0) >= 2; r++) {
          cards.push(...byRank.get(r).slice(0, 2));
          const len = cards.length / 2;
          if (len >= 3 && (!needType || len === needLen)) {
            tryAdd(cards.slice(), 'consecutive_pairs');
          }
        }
      }
    }
    if (!needType || needType === 'plane' || needType === 'plane_wings_1' || needType === 'plane_wings_2') {
      for (let start = 0; start <= 10; start++) {
        const bodyCards = [];
        const bodySet = new Set();
        for (let r = start; r <= 11 && (byRank.get(r)?.length || 0) >= 3; r++) {
          bodyCards.push(...byRank.get(r).slice(0, 3));
          bodySet.add(r);
          const body = bodySet.size;
          if (body < 2) continue;
          if (!needType || needType === 'plane') {
            if (!needType || body === needLen) tryAdd(bodyCards.slice(), 'plane');
          }
          if (!needType || needType === 'plane_wings_1') {
            if (!needType || body === needLen) {
              for (const k of pickMultiSingleKickers(byRank, bodySet, body)) {
                tryAdd(bodyCards.concat(k), 'plane_wings_1');
              }
            }
          }
          if (!needType || needType === 'plane_wings_2') {
            if (!needType || body === needLen) {
              for (const k of pickMultiPairKickers(byRank, bodySet, body)) {
                tryAdd(bodyCards.concat(k), 'plane_wings_2');
              }
            }
          }
        }
      }
    }
    if (!needType || needType === 'four_two') {
      for (const [v, cs] of byRank) {
        if (cs.length !== 4) continue;
        for (const k of pickMultiSingleKickers(byRank, new Set([v]), 2)) {
          tryAdd(cs.concat(k), 'four_two');
        }
      }
    }
    if (!needType || needType === 'four_two_pairs') {
      for (const [v, cs] of byRank) {
        if (cs.length !== 4) continue;
        for (const k of pickMultiPairKickers(byRank, new Set([v]), 2)) {
          tryAdd(cs.concat(k), 'four_two_pairs');
        }
      }
    }
  }

  if (lastType) out.push({ cards: [] });
  return out;
}

function buildPlayCandidates(hand, lastPlay, hardMove) {
  const cands = legalPlays(hand, lastPlay);
  const byId = new Map(hand.map(c => [c.id, c]));
  const sigOf = (ids) => ids.map(id => (byId.has(id) ? rankVal(byId.get(id).rank) : -1)).sort((a, b) => a - b).join(',');
  const hardSig = sigOf(hardMove.cards);
  const rest = cands.filter(c => sigOf(c.cards) !== hardSig);
  const hardResult = { cards: hardMove.cards };
  if (1 + rest.length <= 24) {
    return [hardResult, ...rest];
  }

  const mandatory = [];
  const optional = [];
  for (const c of rest) {
    if (c.cards.length === 0) {
      mandatory.push(c);
      continue;
    }
    const tp = ddz.detectType(c.cards.map(id => byId.get(id)));
    if (tp && (tp.type === 'bomb' || tp.type === 'rocket')) {
      mandatory.push(c);
    } else {
      const used = new Set(c.cards);
      const plan = buildPlan(hand.filter(card => !used.has(card.id)));
      optional.push({
        move: c,
        afterGroups: plan.plays.length + plan.bombs.length + (plan.rocket ? 1 : 0),
        rank: tp ? tp.rank : 0,
      });
    }
  }
  optional.sort((a, b) => (
    a.afterGroups - b.afterGroups ||
    b.move.cards.length - a.move.cards.length ||
    a.rank - b.rank
  ));
  const keepBudget = Math.max(0, 24 - 1 - mandatory.length);
  const kept = optional.slice(0, keepBudget).map(x => x.move);
  return [hardResult, ...mandatory, ...kept];
}

function dealHandStrength(hand) {
  let s = 0;
  const counts = new Map();
  let hasSJ = false;
  let hasBJ = false;
  for (const c of hand) {
    if (c.id === 'BJ') { s += 3; hasBJ = true; }
    else if (c.id === 'SJ') { s += 2.5; hasSJ = true; }
    else if (c.rank === '2') s += 1.5;
    else if (c.rank === 'A') s += 0.5;
    counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
  }
  if (hasSJ && hasBJ) s += 3;
  for (const n of counts.values()) if (n === 4) s += 3;
  return s;
}

function scoreDealFit(hands, state, others) {
  let fit = 0;
  const bidMode = (state._options && state._options.bidMode) || state.bidMode || 'rob';
  for (const p of others) {
    const str = dealHandStrength(hands[p]);
    if (state.phase === 'playing') {
      if (p === state.landlord) fit += str;
      else fit -= 0.3 * str;
    }
    if (bidMode === 'score') {
      const b = state.bids && state.bids[p];
      if (typeof b === 'number') fit += b > 0 ? 0.4 * b * str : -0.4 * str;
    } else {
      const called = state.calledPlayers && state.calledPlayers.indexOf(p) >= 0;
      const robbed = state.robAttempts && state.robAttempts.indexOf(p) >= 0;
      const passed = (state.passedCall && state.passedCall[p]) ||
        (state.eligibleForRob && state.eligibleForRob[p] === false && !called && !robbed);
      if (called || robbed) fit += 0.6 * str;
      else if (passed) fit -= 0.4 * str;
    }
  }
  return fit;
}

function buildWorldFactory(state, me) {
  if (!Array.isArray(state.seenCards)) return null;
  const myHand = state.hands && state.hands[me];
  if (!Array.isArray(myHand)) return null;

  const deck = createFullDeck();
  const deckMap = new Map(deck.map(c => [c.id, c]));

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

  const unknown = deck.filter(c => !seenSet.has(c.id) && !mySet.has(c.id));
  const others = [0, 1, 2].filter(i => i !== me);
  for (const i of others) {
    if (!Array.isArray(state.hands[i])) return null;
  }
  const otherLenSum = state.hands[others[0]].length + state.hands[others[1]].length;

  const mode = state.phase;
  const fixedLandlordBottom = [];
  let landlordSeat = null;
  let partnerSeat = null;
  let landlordNeed = 0;
  let partnerNeed = 0;
  let pool = unknown;

  if (mode === 'playing') {
    if (state.landlord !== 0 && state.landlord !== 1 && state.landlord !== 2) return null;
    if (!Array.isArray(state.bottomCards)) return null;
    if (unknown.length !== otherLenSum) return null;
    if (me !== state.landlord) {
      landlordSeat = state.landlord;
      partnerSeat = others.find(i => i !== landlordSeat);
      const fixedIds = new Set();
      for (const c of state.bottomCards) {
        if (!c || !deckMap.has(c.id)) return null;
        if (!seenSet.has(c.id)) {
          if (mySet.has(c.id) || fixedIds.has(c.id)) return null;
          fixedIds.add(c.id);
          fixedLandlordBottom.push(deckMap.get(c.id));
        }
      }
      landlordNeed = state.hands[landlordSeat].length - fixedLandlordBottom.length;
      partnerNeed = state.hands[partnerSeat].length;
      if (landlordNeed < 0 || partnerNeed < 0) return null;
      pool = unknown.filter(c => !fixedIds.has(c.id));
      if (pool.length !== landlordNeed + partnerNeed) return null;
    }
  } else if (mode === 'bidding') {
    const bottomLen = Array.isArray(state.bottomCards) ? state.bottomCards.length : 0;
    if (bottomLen !== 3 || unknown.length !== otherLenSum + 3) return null;
  } else {
    return null;
  }

  // Strip hands, bottomCards, and board so the template never leaks hidden info
  const template = {};
  for (const k of Object.keys(state)) {
    if (k === 'board' || k === 'hands' || k === 'bottomCards') continue;
    template[k] = state[k];
  }
  const hardOpts = { ...(state._options || {}), difficulty: 'hard' };
  delete hardOpts.botMs;

  const cloneCards = (cards) => sortByRank(cards.map(c => ({ rank: c.rank, suit: c.suit, id: c.id })));

  return function deal() {
    let bestHands = null;
    let bestBottom = null;
    let bestFit = -Infinity;

    for (let attempt = 0; attempt < 3; attempt++) {
      const candidateHands = [null, null, null];
      let candidateBottom;

      if (mode === 'playing') {
        candidateBottom = state.bottomCards;
        if (me !== state.landlord) {
          const [lRest, pCards] = dealInto(pool, [landlordNeed, partnerNeed]);
          candidateHands[landlordSeat] = fixedLandlordBottom.concat(lRest);
          candidateHands[partnerSeat] = pCards;
        } else {
          const [h0, h1] = dealInto(pool, [state.hands[others[0]].length, state.hands[others[1]].length]);
          candidateHands[others[0]] = h0;
          candidateHands[others[1]] = h1;
        }
      } else {
        const [h0, h1, bot] = dealInto(pool, [state.hands[others[0]].length, state.hands[others[1]].length, 3]);
        candidateHands[others[0]] = h0;
        candidateHands[others[1]] = h1;
        candidateBottom = bot;
      }

      const fit = scoreDealFit(candidateHands, state, others);
      if (fit > bestFit) {
        bestFit = fit;
        bestHands = candidateHands;
        bestBottom = candidateBottom;
      }
    }

    const world = structuredClone(template);
    world.board = null;
    world._options = { ...hardOpts };
    if ('botMs' in world) delete world.botMs;
    world.hands = [null, null, null];
    world.hands[me] = cloneCards(myHand);
    world.hands[others[0]] = cloneCards(bestHands[others[0]]);
    world.hands[others[1]] = cloneCards(bestHands[others[1]]);
    world.bottomCards = cloneCards(bestBottom);
    return world;
  };
}

function bidCandidates(state, playerIndex, hardBid) {
  const bidMode = (state._options && state._options.bidMode) || state.bidMode || 'rob';
  const cands = [];
  if (bidMode === 'score') {
    cands.push({ score: 0 });
    const cur = state.currentBid || 0;
    for (let s = cur + 1; s <= 3; s++) cands.push({ score: s });
  } else if (state.callPhase === 'call') {
    cands.push({ call: true }, { pass: true });
  } else if (state.callPhase === 'rob') {
    cands.push({ passRob: true });
    const canRob = state.eligibleForRob && state.eligibleForRob[playerIndex] &&
      !(state.robAttempts && state.robAttempts.indexOf(playerIndex) >= 0);
    if (canRob) cands.push({ rob: true });
  } else {
    return [hardBid];
  }
  const hardKey = JSON.stringify(hardBid);
  const rest = cands.filter(m => JSON.stringify(m) !== hardKey);
  return [hardBid, ...rest];
}

// Redeal resets bidding back to initial call state without ending the round
function isRedeal(w) {
  return w.phase === 'bidding' && w.callPhase === 'call' && w.passCount === 0 &&
    w.currentBid === 0 && (!w.calledPlayers || w.calledPlayers.length === 0);
}

function nightmareMove(state, playerIndex, worldBots) {
  const isBidding = state.phase === 'bidding';
  const hardChoice = isBidding
    ? hardBidMove(state, playerIndex)
    : hardPlayMove(state, playerIndex);

  if (!isBidding) {
    const hand = state.hands[playerIndex];
    const lastPlay = state.lastPlay;
    const isFreePlay = !lastPlay || lastPlay.player === playerIndex;
    const wholeType = hand && hand.length ? ddz.detectType(hand) : null;
    if (wholeType && ddz.canBeat(wholeType, isFreePlay ? null : lastPlay.play)) {
      return { cards: hand.map(c => c.id) };
    }
  }

  const deal = buildWorldFactory(state, playerIndex);
  if (!deal) return hardChoice;

  const moves = isBidding
    ? bidCandidates(state, playerIndex, hardChoice)
    : buildPlayCandidates(
        state.hands[playerIndex],
        (!state.lastPlay || state.lastPlay.player === playerIndex) ? null : state.lastPlay,
        hardChoice
      );

  if (moves.length <= 1) return moves[0] || hardChoice;

  const done = (w) => (
    (isBidding && isRedeal(w)) ||
    (w.roundWinner !== null && w.roundWinner !== undefined) ||
    (w.winner !== null && w.winner !== undefined) ||
    w.phase === 'roundEnd' ||
    w.phase === 'continue_vote' ||
    w.phase === 'over'
  );

  const reward = (w) => {
    if (isBidding && isRedeal(w)) return 0;
    const landlordWon = w.roundWinner === -2 || (w.roundWinner == null && w.winner === -2);
    const won = (w.landlord === playerIndex) === landlordWon;
    const mult = Math.max(1, w.gameMultiplier || 1);
    return (won ? 1 : -1) * (1 + 0.1 * Math.log2(mult));
  };

  const res = sampleSearch({
    game: ddz,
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

exports.createBot = function(playerIndex) {
  let worldBots = null;
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex: playerIndex,
    getMove: function(state) {
      // ---- continue_vote phase ----
      if (state.phase === 'continue_vote') {
        return { action: 'continue_vote', vote: 'yes' };
      }

      // ---- roundEnd phase ----
      if (state.phase === 'roundEnd') {
        return { action: 'next_round' };
      }

      if (isNightmare(state)) {
        if (!worldBots) worldBots = [0, 1, 2].map(i => exports.createBot(i));
        return nightmareMove(state, playerIndex, worldBots);
      }

      const diff = getDifficulty(state);


      // ---- bidding phase ----
      if (state.phase === 'bidding') {
        if (diff === 'hard') return hardBidMove(state, playerIndex);
        const hand = state.hands[playerIndex];
        const bombs = countBombs(hand);
        const highCards = hand.filter(c => rankVal(c.rank) >= 12).length;
        let strong = (bombs >= 1 && highCards >= 3) || bombs >= 2;

        if (diff === 'easy') {
          // Easy: erratic bidding
          if (Math.random() < 0.3) strong = !strong;
        }

        // 叫抢 mode (state.bidMode === 'score' uses the 0-3 bids below)
        if (state.bidMode !== 'score' && state.callPhase === 'call') {
          return strong ? { call: true } : { pass: true };
        }
        if (state.bidMode !== 'score' && state.callPhase === 'rob') {
          if (!state.eligibleForRob || !state.eligibleForRob[playerIndex]) return { passRob: true };
          if (state.robAttempts && state.robAttempts.indexOf(playerIndex) >= 0) return { passRob: true };
          if (strong) return { rob: true };
          return { passRob: true };
        }

        // 叫分 mode
        let score = 0;
        if (bombs >= 2 || (bombs >= 1 && highCards >= 4)) score = 3;
        else if (bombs >= 1 || highCards >= 3) score = 2;
        else if (highCards >= 2) score = 1;
        if (diff === 'easy' && Math.random() < 0.3) score = Math.floor(Math.random() * 4);
        if (score <= state.currentBid) score = 0;
        return { score };
      }

      // ---- playing phase ----
      if (diff === 'hard') return hardPlayMove(state, playerIndex);
      const hand = state.hands[playerIndex];
      const lastPlay = state.lastPlay;
      const isFreePlay = !lastPlay || lastPlay.player === playerIndex;

      if (isFreePlay) {
        const toPlay = findFreePlay(hand, diff, state, playerIndex);
        return { cards: toPlay.map(c => c.id) };
      }

      if (diff === 'easy' && Math.random() < 0.25) return { cards: [] };

      // Going out beats everything else
      const outType = ddz.detectType(hand);
      if (outType && ddz.canBeat(outType, lastPlay.play)) return { cards: hand.map(c => c.id) };

      let beat = findBeat(hand, lastPlay);
      if (beat) return { cards: beat.map(c => c.id) };

      return { cards: [] };
    }
  };
};
