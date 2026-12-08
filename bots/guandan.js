// bots/guandan.js
// 掼蛋 (Guandan) heuristic bot using GuandanPatterns + shared difficulty sampler.
exports.name = 'guandan';

const P = require('../public/js/guandan-patterns');
const { botName } = require('./lib/bot-name');
const { pickFor } = require('./lib/difficulty');

// Provisional
const PICK = {
  temp: { easy: 60, normal: 15 },
  maxLoss: { easy: 250, normal: 40 },
};

const ALL_RANKS = P.LEVELS.concat(['SJ', 'BJ']);

function without(hand, cards) {
  const gone = {};
  for (let i = 0; i < cards.length; i++) gone[cards[i].id] = true;
  return hand.filter(function (c) { return !gone[c.id]; });
}

// Estimate hand cost (lower is better): turns * 25 + leftoverSingles * 8 - wildBonus
function estimateHandCost(cards, levelRank) {
  if (!cards.length) return 0;
  const lv = levelRank || '2';
  const cnt = {};
  for (let i = 0; i < ALL_RANKS.length; i++) cnt[ALL_RANKS[i]] = 0;

  let wilds = 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    if (!c) continue;
    if (P.isWild(c, lv)) wilds++;
    else if (cnt[c.rank] !== undefined) cnt[c.rank]++;
  }

  let turns = 0;

  // Joker bomb
  if (cnt.SJ === 2 && cnt.BJ === 2) {
    turns++;
    cnt.SJ = 0;
    cnt.BJ = 0;
  }

  // Regular bombs (4+)
  for (let i = 0; i < P.LEVELS.length; i++) {
    const r = P.LEVELS[i];
    if (cnt[r] >= 4) {
      turns++;
      cnt[r] = 0;
    }
  }

  // Two consecutive triples (钢板)
  for (let w2 = 0; w2 <= 12; w2++) {
    const r1 = P.SEQ_RING[w2];
    const r2 = P.SEQ_RING[w2 + 1];
    if (cnt[r1] >= 3 && cnt[r2] >= 3) {
      cnt[r1] -= 3;
      cnt[r2] -= 3;
      turns++;
    }
  }

  // Triples (can carry a leftover pair as fullhouse)
  let triples = 0;
  for (let i = 0; i < P.LEVELS.length; i++) {
    const r = P.LEVELS[i];
    if (cnt[r] >= 3) {
      cnt[r] -= 3;
      triples++;
      turns++;
    }
  }

  // Three consecutive pairs (三连对)
  for (let w3 = 0; w3 <= 11; w3++) {
    const r1 = P.SEQ_RING[w3];
    const r2 = P.SEQ_RING[w3 + 1];
    const r3 = P.SEQ_RING[w3 + 2];
    if (cnt[r1] >= 2 && cnt[r2] >= 2 && cnt[r3] >= 2) {
      cnt[r1] -= 2;
      cnt[r2] -= 2;
      cnt[r3] -= 2;
      turns++;
    }
  }

  // Straights (5 consecutive)
  for (let guard = 0; guard < 5; guard++) {
    let found = false;
    for (let w5 = 0; w5 <= 9; w5++) {
      let ok = true;
      for (let k = 0; k < 5; k++) {
        if (cnt[P.SEQ_RING[w5 + k]] < 1) { ok = false; break; }
      }
      if (ok) {
        for (let k = 0; k < 5; k++) cnt[P.SEQ_RING[w5 + k]]--;
        turns++;
        found = true;
        break;
      }
    }
    if (!found) break;
  }

  // Remaining pairs & singles (pairs can pair up with triples for free)
  let pairs = 0;
  let singles = 0;
  for (let i = 0; i < ALL_RANKS.length; i++) {
    const r = ALL_RANKS[i];
    if (cnt[r] >= 2) {
      const p = Math.floor(cnt[r] / 2);
      pairs += p;
      cnt[r] -= p * 2;
    }
    if (cnt[r] === 1) singles++;
  }

  const pairedTriples = Math.min(triples, pairs);
  const leftoverPairs = pairs - pairedTriples;
  turns += leftoverPairs + singles;

  return turns * 25 + singles * 8 - wilds * 18;
}

function pickReturnCard(hand, levelRank) {
  const lv = levelRank || '2';
  const allowed = hand.filter(function (c) { return c && P.isNaturalReturnAllowed(c); });
  const pool = allowed.length > 0 ? allowed : hand.filter(Boolean);
  const counts = {};
  for (let i = 0; i < hand.length; i++) {
    if (hand[i]) counts[hand[i].rank] = (counts[hand[i].rank] || 0) + 1;
  }
  const scored = pool.map(function (c) {
    const rv = P.rankVal(c.rank, lv);
    const cnt = counts[c.rank] || 1;
    // Prefer lowest rank, non-wild, singleton over breaking pairs/triples/bombs
    const penalty = (P.isWild(c, lv) ? 50 : 0) + (cnt > 1 ? cnt * 3 : 0);
    return { move: { returnCard: c.id }, score: -(rv * 10 + penalty) };
  });
  return scored;
}

function scorePlay(cand, hand, ctx) {
  const rem = without(hand, cand.cards);
  if (rem.length === 0) return 10000;

  const p = cand.play;
  const lv = ctx.levelRank;
  let wildsUsed = 0;
  for (let i = 0; i < cand.cards.length; i++) {
    if (P.isWild(cand.cards[i], lv)) wildsUsed++;
  }

  let s = -estimateHandCost(rem, lv);
  s += cand.cards.length * 2.5;
  s -= p.rank * (ctx.leading ? 1.5 : 2.5);

  if (wildsUsed > 0) {
    if (P.isBomb(p)) s -= 4 * wildsUsed;
    else if (p.size >= 5) s -= 12 * wildsUsed;
    else s -= 28 * wildsUsed;
  }

  if (P.isBomb(p)) {
    const tierCost = (p.bombTier - 4) * 12;
    if (ctx.leading) {
      s -= (rem.length <= 4 ? 10 : 80) + tierCost;
    } else if (ctx.tableOnPartner) {
      s -= 220 + tierCost;
    } else if (ctx.minOpp <= 5 || rem.length <= 5) {
      s += (ctx.minOpp <= 3 ? 20 : -8) - tierCost * 0.5;
    } else {
      s -= 75 + tierCost;
    }
  } else if (!ctx.leading && ctx.tableOnPartner) {
    // Do not beat partner unless partner is very weak and an opponent is close to going out
    const partnerWeak = (ctx.table.type === 'single' && ctx.table.rank <= 5) ||
      (ctx.table.type === 'pair' && ctx.table.rank <= 4);
    if (partnerWeak && ctx.minOpp <= 5) {
      s -= 12;
    } else {
      s -= 85;
    }
  }

  if (ctx.leading && ctx.minOpp === 1) {
    if (p.type === 'single' && p.rank < 10) s -= 40;
    if (p.type !== 'single') s += 12;
  }
  if (!ctx.leading && !ctx.tableOnPartner && ctx.minOpp <= 5 && !P.isBomb(p)) {
    s += 18;
  }

  return s;
}

exports.createBot = function (playerIndex) {
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex: playerIndex,
    getMove: function (state) {
      if (!state) return { cards: [] };
      if (state.phase === 'roundEnd') return { action: 'next_round' };

      const hand = state.hands && state.hands[playerIndex];
      if (!Array.isArray(hand) || hand.length === 0 || hand.some(function (c) { return !c; })) {
        return { cards: [] };
      }

      const lv = state.levelRank || '2';

      if (state.phase === 'returnTribute') {
        const cands = pickReturnCard(hand, lv);
        const mv = pickFor(state, cands, PICK);
        return mv || (cands[0] && cands[0].move) || { returnCard: hand[0].id };
      }

      if (state.phase !== 'playing' || state.currentPlayer !== playerIndex) {
        return { cards: [] };
      }

      const leading = !state.lastPlay || state.lastPlay.player === playerIndex;
      const table = leading ? null : state.lastPlay.play;
      const partnerIdx = (playerIndex + 2) % 4;
      const tableOnPartner = !leading && state.lastPlay.player === partnerIdx;

      let minOpp = 27;
      for (let i = 0; i < 4; i++) {
        if (i === playerIndex || i === partnerIdx) continue;
        const h = state.hands[i];
        if (Array.isArray(h) && h.length > 0 && h.length < minOpp) minOpp = h.length;
      }

      const plays = P.enumerate(hand, lv, table);
      if (!plays.length) return { cards: [] };

      const ctx = {
        leading: leading,
        table: table,
        tableOnPartner: tableOnPartner,
        minOpp: minOpp,
        levelRank: lv,
      };

      const cands = plays.map(function (cand) {
        const move = { cards: cand.cards.map(function (c) { return c.id; }) };
        const hasWild = cand.cards.some(function (c) { return P.isWild(c, lv); });
        if (hasWild || cand.play.type === 'straightFlush') {
          move.as = { type: cand.play.type, rank: cand.play.rank };
        }
        return {
          move: move,
          score: scorePlay(cand, hand, ctx),
        };
      });

      if (!leading) {
        let passScore = -estimateHandCost(hand, lv);
        if (tableOnPartner) passScore += 45;
        else if (minOpp <= 5) passScore -= 35;
        else passScore -= 12;
        cands.push({ move: { cards: [] }, score: passScore });
      }

      const chosen = pickFor(state, cands, PICK);
      return chosen || cands[0].move;
    },
  };
};
