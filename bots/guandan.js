// bots/guandan.js
// 掼蛋 (Guandan) heuristic bot using GuandanPatterns + shared difficulty sampler.
exports.name = 'guandan';
exports.nightmare = true;

const P = require('../public/js/guandan-patterns');
const gdGame = require('../games/guandan');
const { botName } = require('./lib/bot-name');
const { isNightmare, pickFor } = require('./lib/difficulty');
const { sampleSearch, dealInto } = require('./lib/sample-search');

// bot-tier-eval --dup (2026-12-22): hard vs normal 67%, normal vs easy 88%, hard vs easy 97% (n=100)
const PICK = {
  temp: { easy: 24, normal: 9 },
  maxLoss: { easy: 96, normal: 36 },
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

function copyCard(c) {
  return { rank: c.rank, suit: c.suit, id: c.id };
}

function moveWithAs(cards, play, lv) {
  const move = { cards: cards.map((c) => c.id) };
  if (cards.some((c) => P.isWild(c, lv)) || play.type === 'straightFlush') {
    move.as = { type: play.type, rank: play.rank };
  }
  return move;
}

// Fast play-out policy for nightmare worlds: cheapest beat by simple rank grouping + partner awareness.
function lightPlay(state, playerIndex) {
  if (!state || state.phase === 'roundEnd') return { action: 'next_round' };
  const hand = state.hands && state.hands[playerIndex];
  if (!Array.isArray(hand) || hand.length === 0 || hand.some((c) => !c)) return { cards: [] };
  const lv = state.levelRank || '2';

  if (state.phase === 'returnTribute') {
    const cands = pickReturnCard(hand, lv);
    const mv = pickFor(state, cands, PICK);
    return mv || (cands[0] && cands[0].move) || { returnCard: hand[0].id };
  }
  if (state.phase !== 'playing' || state.currentPlayer !== playerIndex) return { cards: [] };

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

  // Partner awareness: do not beat partner's strong play
  if (!leading && tableOnPartner) {
    const partnerWeak = (table.type === 'single' && table.rank <= 5) ||
      (table.type === 'pair' && table.rank <= 4);
    if (!partnerWeak || minOpp > 5 || P.isBomb(table)) return { cards: [] };
  }

  const sorted = P.sortCards(hand.slice(), lv, false);
  const wilds = [];
  const byRank = {};
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    if (P.isWild(c, lv)) wilds.push(c);
    else (byRank[c.rank] = byRank[c.rank] || []).push(c);
  }
  const wLen = wilds.length;

  const tryCards = (cards, asHint) => {
    const p = P.resolvePlay(cards, lv, table, asHint || null);
    return p ? moveWithAs(cards, p, lv) : null;
  };

  // Order ranks ascending by rankVal(r, lv)
  const ranksAsc = P.LEVELS.slice().sort((a, b) => P.rankVal(a, lv) - P.rankVal(b, lv));
  const allAsc = ranksAsc.concat(['SJ', 'BJ']);

  if (leading) {
    // Whole hand in one play if legal
    if (sorted.length <= 10) {
      const allOut = tryCards(sorted);
      if (allOut) return allOut;
    }
    // Lead lowest non-bomb group (prefer multi-card low plays before single)
    for (let w2 = 0; w2 <= 12; w2++) {
      const g1 = byRank[P.SEQ_RING[w2]] || [];
      const g2 = byRank[P.SEQ_RING[w2 + 1]] || [];
      if (g1.length === 3 && g2.length === 3) {
        const mv = tryCards(g1.concat(g2), { type: 'triples2', rank: w2 });
        if (mv) return mv;
      }
    }
    for (let w3 = 0; w3 <= 11; w3++) {
      const g1 = byRank[P.SEQ_RING[w3]] || [];
      const g2 = byRank[P.SEQ_RING[w3 + 1]] || [];
      const g3 = byRank[P.SEQ_RING[w3 + 2]] || [];
      if (g1.length >= 2 && g1.length < 4 && g2.length >= 2 && g2.length < 4 && g3.length >= 2 && g3.length < 4) {
        const mv = tryCards([g1[0], g1[1], g2[0], g2[1], g3[0], g3[1]], { type: 'pairs3', rank: w3 });
        if (mv) return mv;
      }
    }
    for (let w5 = 0; w5 <= 9; w5++) {
      const st = [];
      let ok = true;
      for (let k = 0; k < 5; k++) {
        const g = byRank[P.SEQ_RING[w5 + k]];
        if (!g || g.length === 0 || g.length >= 4) { ok = false; break; }
        st.push(g[0]);
      }
      if (ok) {
        const mv = tryCards(st, { type: 'straight', rank: w5 });
        if (mv) return mv;
      }
    }
    for (let i = 0; i < ranksAsc.length; i++) {
      const tr = ranksAsc[i];
      const gt = byRank[tr] || [];
      if (gt.length !== 3) continue;
      for (let j = 0; j < allAsc.length; j++) {
        const pr = allAsc[j];
        if (pr === tr) continue;
        const gp = byRank[pr] || [];
        if (gp.length === 2) {
          const mv = tryCards(gt.concat(gp), { type: 'fullhouse', rank: P.rankVal(tr, lv) });
          if (mv) return mv;
        }
      }
      const mv3 = tryCards(gt);
      if (mv3) return mv3;
    }
    for (let i = 0; i < allAsc.length; i++) {
      const g = byRank[allAsc[i]] || [];
      if (g.length === 2) {
        const mv = tryCards(g);
        if (mv) return mv;
      }
    }
    for (let i = 0; i < allAsc.length; i++) {
      const g = byRank[allAsc[i]] || [];
      if (g.length === 1) {
        const mv = tryCards(g);
        if (mv) return mv;
      }
    }
    for (let i = 0; i < sorted.length; i++) {
      const g = byRank[sorted[i].rank] || [];
      if (g.length >= 4) {
        const mv = tryCards(g);
        if (mv) return mv;
      }
    }
    return tryCards([sorted[0]]) || { cards: [sorted[0].id] };
  }

  // Following: cheapest beat of the same pattern first
  if (!P.isBomb(table)) {
    if (table.type === 'single') {
      for (let i = 0; i < allAsc.length; i++) {
        const r = allAsc[i];
        const g = byRank[r] || [];
        if (g.length === 1) {
          const mv = tryCards([g[0]]);
          if (mv) return mv;
        }
      }
      for (let i = 0; i < allAsc.length; i++) {
        const g = byRank[allAsc[i]] || [];
        if (g.length >= 2 && g.length < 4) {
          const mv = tryCards([g[0]]);
          if (mv) return mv;
        }
      }
      if (wLen >= 1 && 12 > table.rank) {
        const mv = tryCards([wilds[0]], { type: 'single', rank: 12 });
        if (mv) return mv;
      }
    } else if (table.type === 'pair') {
      for (let i = 0; i < allAsc.length; i++) {
        const g = byRank[allAsc[i]] || [];
        if (g.length === 2) {
          const mv = tryCards(g);
          if (mv) return mv;
        }
      }
      for (let i = 0; i < allAsc.length; i++) {
        const g = byRank[allAsc[i]] || [];
        if (g.length === 3) {
          const mv = tryCards([g[0], g[1]]);
          if (mv) return mv;
        }
      }
      if (wLen >= 1) {
        for (let i = 0; i < ranksAsc.length; i++) {
          const r = ranksAsc[i];
          const g = byRank[r] || [];
          if (g.length === 1 && P.rankVal(r, lv) > table.rank) {
            const mv = tryCards([g[0], wilds[0]], { type: 'pair', rank: P.rankVal(r, lv) });
            if (mv) return mv;
          }
        }
      }
    } else if (table.type === 'triple') {
      for (let i = 0; i < ranksAsc.length; i++) {
        const r = ranksAsc[i];
        const g = byRank[r] || [];
        if (g.length === 3) {
          const mv = tryCards(g);
          if (mv) return mv;
        } else if (g.length > 0 && g.length < 4 && g.length + wLen >= 3) {
          const mv = tryCards(g.concat(wilds.slice(0, 3 - g.length)), { type: 'triple', rank: P.rankVal(r, lv) });
          if (mv) return mv;
        }
      }
    } else if (table.type === 'fullhouse') {
      for (let i = 0; i < ranksAsc.length; i++) {
        const tr = ranksAsc[i];
        if (P.rankVal(tr, lv) <= table.rank) continue;
        const gt = byRank[tr] || [];
        if (gt.length < 2 || gt.length >= 4) continue;
        const needW = 3 - gt.length;
        if (needW > wLen) continue;
        const tri = gt.concat(wilds.slice(0, needW));
        for (let j = 0; j < allAsc.length; j++) {
          const pr = allAsc[j];
          if (pr === tr) continue;
          const gp = byRank[pr] || [];
          if (gp.length >= 2 && gp.length < 4) {
            const mv = tryCards(tri.concat([gp[0], gp[1]]), { type: 'fullhouse', rank: P.rankVal(tr, lv) });
            if (mv) return mv;
          }
        }
      }
    } else if (table.type === 'straight') {
      for (let w5 = table.rank + 1; w5 <= 9; w5++) {
        const st = [];
        let wU = 0;
        let ok = true;
        for (let k = 0; k < 5; k++) {
          const g = byRank[P.SEQ_RING[w5 + k]] || [];
          if (g.length >= 1) st.push(g[0]);
          else if (wU < wLen) st.push(wilds[wU++]);
          else { ok = false; break; }
        }
        if (ok) {
          const mv = tryCards(st, { type: 'straight', rank: w5 });
          if (mv) return mv;
        }
      }
    } else if (table.type === 'pairs3') {
      for (let w3 = table.rank + 1; w3 <= 11; w3++) {
        const p3 = [];
        let wU = 0;
        let ok = true;
        for (let k = 0; k < 3; k++) {
          const g = byRank[P.SEQ_RING[w3 + k]] || [];
          const take = Math.min(2, g.length);
          for (let m = 0; m < take; m++) p3.push(g[m]);
          const miss = 2 - take;
          if (wU + miss > wLen) { ok = false; break; }
          for (let m = 0; m < miss; m++) p3.push(wilds[wU++]);
        }
        if (ok) {
          const mv = tryCards(p3, { type: 'pairs3', rank: w3 });
          if (mv) return mv;
        }
      }
    } else if (table.type === 'triples2') {
      for (let w2 = table.rank + 1; w2 <= 12; w2++) {
        const t2 = [];
        let wU = 0;
        let ok = true;
        for (let k = 0; k < 2; k++) {
          const g = byRank[P.SEQ_RING[w2 + k]] || [];
          const take = Math.min(3, g.length);
          for (let m = 0; m < take; m++) t2.push(g[m]);
          const miss = 3 - take;
          if (wU + miss > wLen) { ok = false; break; }
          for (let m = 0; m < miss; m++) t2.push(wilds[wU++]);
        }
        if (ok) {
          const mv = tryCards(t2, { type: 'triples2', rank: w2 });
          if (mv) return mv;
        }
      }
    }
  }

  // Bombs only when not beating partner and either answering a bomb or close finish
  if (!tableOnPartner && (P.isBomb(table) || minOpp <= 5 || hand.length <= 6)) {
    for (let sz = 4; sz <= 10; sz++) {
      for (let i = 0; i < ranksAsc.length; i++) {
        const r = ranksAsc[i];
        const g = byRank[r] || [];
        if (g.length === 0) continue;
        if (g.length + wLen >= sz && g.length <= sz) {
          const mv = tryCards(g.concat(wilds.slice(0, sz - g.length)), { type: 'bomb', rank: P.rankVal(r, lv) });
          if (mv) return mv;
        }
      }
    }
    if (byRank.SJ && byRank.SJ.length === 2 && byRank.BJ && byRank.BJ.length === 2) {
      const mv = tryCards(byRank.SJ.concat(byRank.BJ));
      if (mv) return mv;
    }
  }

  return { cards: [] };
}

function buildHardCandidates(state, playerIndex) {
  const hand = state.hands[playerIndex];
  const lv = state.levelRank || '2';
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
  if (!plays.length) return [];

  const ctx = {
    leading: leading,
    table: table,
    tableOnPartner: tableOnPartner,
    minOpp: minOpp,
    levelRank: lv,
  };

  const cands = plays.map(function (cand) {
    const move = moveWithAs(cand.cards, cand.play, lv);
    return {
      move: move,
      cand: cand,
      score: scorePlay(cand, hand, ctx),
    };
  });

  if (!leading) {
    let passScore = -estimateHandCost(hand, lv);
    if (tableOnPartner) passScore += 45;
    else if (minOpp <= 5) passScore -= 35;
    else passScore -= 12;
    cands.push({ move: { cards: [] }, cand: null, score: passScore });
  }
  return cands;
}

function buildWorldFactory(state, me) {
  if (!Array.isArray(state.seenCards)) return null;
  if (!Array.isArray(state.hands) || state.hands.length !== 4) return null;
  const myHand = state.hands[me];
  if (!Array.isArray(myHand) || myHand.some((c) => !c)) return null;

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
  for (let i = 0; i < 4; i++) {
    if (i === me) continue;
    if (!Array.isArray(state.hands[i])) return null;
    others.push(i);
    otherLenSum += state.hands[i].length;
  }
  const unknown = deck.filter((c) => !seenSet.has(c.id) && !mySet.has(c.id));
  if (unknown.length !== otherLenSum) return null;

  const lv = state.levelRank || '2';
  const template = {};
  for (const k of Object.keys(state)) {
    if (k === 'hands' || k === 'roundResult' || k === 'pendingTribute') continue;
    template[k] = state[k];
  }
  const hardOpts = { ...(state._options || {}), difficulty: 'hard' };
  delete hardOpts.botMs;
  const sizes = others.map((i) => state.hands[i].length);

  return function deal() {
    const dealt = dealInto(unknown, sizes);
    const world = structuredClone(template);
    world._options = { ...hardOpts };
    if ('botMs' in world) delete world.botMs;
    world.roundResult = null;
    world.pendingTribute = null;
    world.hands = [[], [], [], []];
    world.hands[me] = P.sortCards(myHand.map(copyCard), lv, false);
    for (let idx = 0; idx < others.length; idx++) {
      world.hands[others[idx]] = P.sortCards(dealt[idx].map(copyCard), lv, false);
    }
    return world;
  };
}

function buildNightmareCandidates(state, playerIndex, scoredCands, hardChoice) {
  const hand = state.hands[playerIndex];
  const lv = state.levelRank || '2';
  const byId = new Map(hand.map((c) => [c.id, c]));
  const leading = !state.lastPlay || state.lastPlay.player === playerIndex;

  const moveSig = (item) => {
    const m = item.move;
    if (!m.cards || m.cards.length === 0) return 'PASS';
    const cards = m.cards.map((id) => byId.get(id)).filter(Boolean);
    const p = item.cand ? item.cand.play : P.resolvePlay(cards, lv, leading ? null : state.lastPlay.play, m.as || null);
    const ranks = cards.map((c) => P.rankVal(c.rank, lv)).sort((a, b) => a - b).join(',');
    if (!p) return ranks;
    return p.type + ':' + p.rank + ':' + p.size + ':' + (p.bombTier || 0) + ':' + ranks;
  };

  const hardItem = scoredCands.find((x) => x.move === hardChoice) || { move: hardChoice, cand: null, score: Infinity };
  const seen = new Set([moveSig(hardItem)]);
  const rest = [];
  const sorted = scoredCands.slice().sort((a, b) => b.score - a.score);
  let passItem = null;
  for (const item of sorted) {
    const sig = moveSig(item);
    if (seen.has(sig)) continue;
    seen.add(sig);
    if (sig === 'PASS') passItem = item.move;
    else rest.push(item.move);
  }

  const out = [hardChoice];
  if (passItem) out.push(passItem);
  for (const mv of rest) {
    if (out.length >= 10) break;
    out.push(mv);
  }
  return out;
}

function nightmareMove(state, playerIndex, worldBots) {
  const lv = state.levelRank || '2';
  const hand = state.hands && state.hands[playerIndex];

  if (state.phase === 'returnTribute') {
    const cands = pickReturnCard(hand, lv);
    const mv = pickFor(state, cands, PICK);
    return mv || (cands[0] && cands[0].move) || { returnCard: hand[0].id };
  }
  if (state.phase !== 'playing' || state.currentPlayer !== playerIndex) {
    return { cards: [] };
  }

  const scoredCands = buildHardCandidates(state, playerIndex);
  if (!scoredCands.length) return { cards: [] };
  const hardChoice = pickFor(state, scoredCands, PICK) || scoredCands[0].move;
  const moves = buildNightmareCandidates(state, playerIndex, scoredCands, hardChoice);
  if (moves.length <= 1) return moves[0] || hardChoice;

  const deal = buildWorldFactory(state, playerIndex);
  if (!deal) return hardChoice;

  const startLevels = (state.teamLevels || [0, 0]).slice();
  const done = (w) => (
    w.phase === 'roundEnd' ||
    w.phase === 'matchEnd' ||
    (w.winner !== null && w.winner !== undefined) ||
    (w.roundResult !== null && w.roundResult !== undefined)
  );
  const myTeam = playerIndex % 2;
  const oppTeam = 1 - myTeam;
  const reward = (w) => {
    const myGain = ((w.teamLevels && w.teamLevels[myTeam]) || 0) - (startLevels[myTeam] || 0);
    const oppGain = ((w.teamLevels && w.teamLevels[oppTeam]) || 0) - (startLevels[oppTeam] || 0);
    let net = myGain - oppGain;
    if (net === 0 && w.roundResult && typeof w.roundResult.delta === 'number') {
      net = w.roundResult.winningTeam === myTeam ? w.roundResult.delta : -w.roundResult.delta;
    }
    return net / 3;
  };

  const res = sampleSearch({
    game: gdGame,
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

exports.createBot = function (playerIndex, isWorldBot) {
  let worldBots = null;
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex: playerIndex,
    getMove: function (state) {
      if (isWorldBot) return lightPlay(state, playerIndex);
      if (!state) return { cards: [] };
      if (state.phase === 'roundEnd') return { action: 'next_round' };

      const hand = state.hands && state.hands[playerIndex];
      if (!Array.isArray(hand) || hand.length === 0 || hand.some(function (c) { return !c; })) {
        return { cards: [] };
      }

      if (isNightmare(state)) {
        if (!worldBots) {
          worldBots = [0, 1, 2, 3].map(function (i) { return exports.createBot(i, true); });
        }
        return nightmareMove(state, playerIndex, worldBots);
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

      const cands = buildHardCandidates(state, playerIndex);
      if (!cands.length) return { cards: [] };
      const chosen = pickFor(state, cands, PICK);
      return chosen || cands[0].move;
    },
  };
};
