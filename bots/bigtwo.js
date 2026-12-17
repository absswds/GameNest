// bots/bigtwo.js
exports.name = 'bigtwo';
exports.nightmare = true;

const game = require('../games/bigtwo');
const { botName } = require('./lib/bot-name');
const { getDifficulty, isNightmare } = require('./lib/difficulty');
const { sampleSearch, dealInto } = require('./lib/sample-search');

const SUITS = ['s', 'h', 'c', 'd'];
const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const SEQ_VAL = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13, A: 14 };

// All combinations of k cards from list.
function combos(list, k) {
  const out = [];
  const pick = (start, acc) => {
    if (acc.length === k) { out.push(acc.slice()); return; }
    for (let i = start; i <= list.length - (k - acc.length); i++) {
      acc.push(list[i]); pick(i + 1, acc); acc.pop();
    }
  };
  pick(0, []);
  return out;
}

// Every legal play for this player right now, as { cards, play }.
function legalPlays(state, playerIndex) {
  const hand = state.hands[playerIndex];
  const sizes = state.lastPlay && state.lastPlayPlayer !== playerIndex
    ? [state.lastPlay.cards.length] : [1, 2, 3, 5];
  const out = [];
  for (const k of sizes) {
    for (const cards of combos(hand, k)) {
      const r = game.checkPlay(state, playerIndex, cards);
      if (!r.error) out.push({ cards, play: r.play });
    }
  }
  return out;
}

// Weakest first: five-card kind, then rank, then suit.
function strength(play) {
  return (play.kind || 0) * 1000 + play.rank * 10 + (play.suit || 0);
}

function createFullDeck() {
  const deck = [];
  for (const r of RANKS) {
    for (const s of SUITS) deck.push({ rank: r, suit: s, id: r + s });
  }
  return deck;
}

function copyCard(c) {
  return { rank: c.rank, suit: c.suit, id: c.id };
}

function sortHand(hand) {
  return hand.sort((a, b) => game.cardVal(a) - game.cardVal(b));
}

function groupHand(sorted) {
  const byRank = Array.from({ length: 13 }, () => []);
  const bySuit = { d: [], c: [], h: [], s: [] };
  const bySeq = Array.from({ length: 15 }, () => []);
  for (const c of sorted) {
    byRank[RANKS.indexOf(c.rank)].push(c);
    bySuit[c.suit].push(c);
    bySeq[SEQ_VAL[c.rank]].push(c);
    if (c.rank === 'A') bySeq[1].push(c);
  }
  return { byRank, bySuit, bySeq };
}

// Fast play-out policy for nightmare worlds: group by rank/suit without C(n, 5) search.
function lightPlay(state, playerIndex) {
  const hand = state.hands[playerIndex];
  if (!hand || hand.length === 0) return { cards: [] };
  const sorted = sortHand(hand.slice());
  const { byRank, bySuit, bySeq } = groupHand(sorted);
  const isFreePlay = !state.lastPlay || state.lastPlayPlayer === playerIndex;

  let best = null;
  let bestStr = Infinity;
  const consider = (cards) => {
    const r = game.checkPlay(state, playerIndex, cards);
    if (r.error) return;
    const s = strength(r.play);
    if (s < bestStr) { bestStr = s; best = cards; }
  };

  if (isFreePlay) {
    const low = (!state._opened && sorted.find((c) => c.id === '3d')) || sorted[0];
    const lowR = RANKS.indexOf(low.rank);
    const lowSeqs = low.rank === 'A' ? [1, 14] : [SEQ_VAL[low.rank]];

    // 5-card plays containing `low`
    for (const sv of lowSeqs) {
      const minStart = Math.max(1, sv - 4);
      const maxStart = Math.min(10, sv);
      for (let st = minStart; st <= maxStart; st++) {
        let ok = true;
        const run = [];
        for (let v = st; v <= st + 4; v++) {
          if (v === sv) { run.push(low); continue; }
          if (!bySeq[v].length) { ok = false; break; }
          run.push(bySeq[v][0]);
        }
        if (ok) consider(run);
        // Same-suit straight flush check
        if (bySuit[low.suit].length >= 5) {
          const sf = [];
          let sfOk = true;
          for (let v = st; v <= st + 4; v++) {
            const match = v === sv ? low : bySeq[v].find((c) => c.suit === low.suit);
            if (!match) { sfOk = false; break; }
            sf.push(match);
          }
          if (sfOk) consider(sf);
        }
      }
    }
    if (bySuit[low.suit].length >= 5) {
      const others = bySuit[low.suit].filter((c) => c.id !== low.id);
      if (others.length >= 4) consider([low, ...others.slice(0, 4)]);
    }
    if (byRank[lowR].length >= 3) {
      for (let p = 0; p < 13; p++) {
        if (p !== lowR && byRank[p].length >= 2) {
          consider(byRank[lowR].slice(0, 3).concat(byRank[p].slice(0, 2)));
          break;
        }
      }
    }
    if (byRank[lowR].length >= 2) {
      for (let t = 0; t < 13; t++) {
        if (t !== lowR && byRank[t].length >= 3) {
          consider(byRank[t].slice(0, 3).concat(byRank[lowR].slice(0, 2)));
          break;
        }
      }
    }
    if (byRank[lowR].length === 4) {
      const kicker = sorted.find((c) => RANKS.indexOf(c.rank) !== lowR);
      if (kicker) consider(byRank[lowR].concat([kicker]));
    } else {
      for (let q = 0; q < 13; q++) {
        if (q !== lowR && byRank[q].length === 4) {
          consider(byRank[q].concat([low]));
          break;
        }
      }
    }
    if (best) return { cards: best.map((c) => c.id) };

    if (byRank[lowR].length >= 3) {
      consider(byRank[lowR].slice(0, 3));
      if (best) return { cards: best.map((c) => c.id) };
    }
    if (byRank[lowR].length >= 2) {
      consider(byRank[lowR].slice(0, 2));
      if (best) return { cards: best.map((c) => c.id) };
    }
    consider([low]);
    if (best) return { cards: best.map((c) => c.id) };
    return { cards: [sorted[sorted.length - 1].id] };
  }

  const needLen = state.lastPlay.cards.length;
  const target = state.lastPlay.play;
  if (needLen === 1) {
    for (const c of sorted) {
      consider([c]);
      if (best) break;
    }
  } else if (needLen === 2) {
    for (let r = target.rank; r < 13; r++) {
      const g = byRank[r];
      if (g.length < 2) continue;
      consider([g[0], g[1]]);
      if (!best && g.length >= 3) {
        for (let i = 0; i < g.length; i++) {
          for (let j = i + 1; j < g.length; j++) consider([g[i], g[j]]);
        }
      }
      if (best) break;
    }
  } else if (needLen === 3) {
    for (let r = target.rank + 1; r < 13; r++) {
      if (byRank[r].length >= 3) {
        consider(byRank[r].slice(0, 3));
        if (best) break;
      }
    }
  } else if (needLen === 5) {
    const lastKind = target.kind || 0;
    if (lastKind <= 0) {
      for (let st = 1; st <= 10; st++) {
        let ok = true;
        const base = [];
        for (let v = st; v <= st + 4; v++) {
          if (!bySeq[v].length) { ok = false; break; }
          base.push(bySeq[v][0]);
        }
        if (!ok) continue;
        const topV = st === 1 ? 5 : st + 4;
        const topPos = st === 1 ? 3 : 4;
        for (const tc of bySeq[topV]) {
          const cand = base.slice();
          cand[topPos] = tc;
          consider(cand);
        }
      }
    }
    if (lastKind <= 1) {
      for (const s of SUITS) {
        const g = bySuit[s];
        if (g.length < 5) continue;
        for (let i = 4; i < g.length; i++) {
          consider(g.slice(0, 4).concat([g[i]]));
        }
      }
    }
    if (lastKind <= 2) {
      for (let t = 0; t < 13; t++) {
        if (byRank[t].length < 3) continue;
        for (let p = 0; p < 13; p++) {
          if (p !== t && byRank[p].length >= 2) {
            consider(byRank[t].slice(0, 3).concat(byRank[p].slice(0, 2)));
            break;
          }
        }
      }
    }
    if (lastKind <= 3) {
      for (let q = 0; q < 13; q++) {
        if (byRank[q].length !== 4) continue;
        const k = sorted.find((c) => RANKS.indexOf(c.rank) !== q);
        if (k) consider(byRank[q].concat([k]));
      }
    }
    for (const s of SUITS) {
      const g = bySuit[s];
      if (g.length < 5) continue;
      const bySuitSeq = Array.from({ length: 15 }, () => null);
      for (const c of g) {
        bySuitSeq[SEQ_VAL[c.rank]] = c;
        if (c.rank === 'A') bySuitSeq[1] = c;
      }
      for (let st = 1; st <= 10; st++) {
        const sf = [];
        let ok = true;
        for (let v = st; v <= st + 4; v++) {
          if (!bySuitSeq[v]) { ok = false; break; }
          sf.push(bySuitSeq[v]);
        }
        if (ok) consider(sf);
      }
    }
  }
  return best ? { cards: best.map((c) => c.id) } : { cards: [] };
}

function pickHardFromPlays(state, playerIndex, plays) {
  const hand = state.hands[playerIndex];
  const isFreePlay = !state.lastPlay || state.lastPlayPlayer === playerIndex;
  let pick;
  if (isFreePlay) {
    const lowest = hand.reduce((a, b) => (game.cardVal(b) < game.cardVal(a) ? b : a));
    const withLowest = plays.filter((p) => p.cards.indexOf(lowest) >= 0);
    const pool = withLowest.length ? withLowest : plays;
    pool.sort((a, b) => (b.cards.length - a.cards.length) || (strength(a.play) - strength(b.play)));
    pick = pool[0];
  } else {
    plays.sort((a, b) => strength(a.play) - strength(b.play));
    pick = plays[0];
    const minOpp = Math.min(...state.hands.map((h, i) => (i === playerIndex ? 99 : h.length)));
    if (minOpp <= 2) pick = plays[plays.length - 1];
  }
  return { cards: pick.cards.map((c) => c.id) };
}

function buildWorldFactory(state, me) {
  if (!Array.isArray(state.seenCards)) return null;
  if (!Array.isArray(state.hands) || state.hands.length < 3 || state.hands.length > 4) return null;
  const n = state.hands.length;
  const myHand = state.hands[me];
  if (!Array.isArray(myHand) || myHand.some((c) => !c)) return null;

  const deck = createFullDeck();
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
  if (unknown.length !== otherLenSum) return null;

  const template = {};
  for (const k of Object.keys(state)) {
    if (k === 'hands' || k === 'roundResult') continue;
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
    world.hands = new Array(n);
    world.hands[me] = sortHand(myHand.map(copyCard));
    for (let idx = 0; idx < others.length; idx++) {
      world.hands[others[idx]] = sortHand(dealt[idx].map(copyCard));
    }
    return world;
  };
}

function buildCandidates(state, playerIndex, plays, hardMove) {
  const hand = state.hands[playerIndex];
  const byId = new Map(hand.map((c) => [c.id, c]));
  const isFreePlay = !state.lastPlay || state.lastPlayPlayer === playerIndex;

  const sigOfIds = (ids) => {
    if (!ids || ids.length === 0) return 'PASS';
    const cards = ids.map((id) => byId.get(id)).filter(Boolean);
    const tp = game.detectType(cards);
    const ranks = cards.map((c) => RANKS.indexOf(c.rank)).sort((a, b) => a - b).join(',');
    if (!tp) return ranks;
    return tp.type + ':' + (tp.kind || 0) + ':' + tp.rank + ':' + (tp.suit || 0) + ':' + ranks;
  };

  const seen = new Set([sigOfIds(hardMove.cards)]);
  const rest = [];
  for (const p of plays) {
    const ids = p.cards.map((c) => c.id);
    const sig = sigOfIds(ids);
    if (seen.has(sig)) continue;
    seen.add(sig);
    rest.push({ move: { cards: ids }, play: p.play, len: ids.length });
  }
  if (!isFreePlay && !seen.has('PASS')) {
    seen.add('PASS');
    rest.push({ move: { cards: [] }, isPass: true, len: 0 });
  }

  if (1 + rest.length <= 20) return [hardMove, ...rest.map((x) => x.move)];

  const mandatory = [];
  const optional = [];
  for (const item of rest) {
    if (item.isPass) mandatory.push(item.move);
    else optional.push(item);
  }
  optional.sort((a, b) => (
    (a.len >= 5 ? 0 : a.len >= 2 ? 1 : 2) - (b.len >= 5 ? 0 : b.len >= 2 ? 1 : 2) ||
    strength(a.play) - strength(b.play)
  ));
  const keep = Math.max(0, 20 - 1 - mandatory.length);
  return [hardMove, ...mandatory, ...optional.slice(0, keep).map((x) => x.move)];
}

function nightmareMove(state, playerIndex, worldBots) {
  const hand = state.hands[playerIndex];
  if (!Array.isArray(hand) || hand.length === 0 || hand.some((c) => !c)) return { cards: [] };
  const plays = legalPlays(state, playerIndex);
  if (plays.length === 0) return { cards: [] };

  const hardChoice = pickHardFromPlays(state, playerIndex, plays);
  const moves = buildCandidates(state, playerIndex, plays, hardChoice);
  if (moves.length <= 1) return moves[0] || hardChoice;

  const deal = buildWorldFactory(state, playerIndex);
  if (!deal) return hardChoice;

  const done = (w) => (w.winner !== null && w.winner !== undefined);
  const reward = (w) => ((w.scores && typeof w.scores[playerIndex] === 'number') ? w.scores[playerIndex] : 0) / 60;

  const res = sampleSearch({
    game,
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

exports.createBot = function(playerIndex, isWorldBot) {
  let worldBots = null;
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex: playerIndex,
    getMove: function(state) {
      if (isWorldBot) return lightPlay(state, playerIndex);

      const hand = state.hands[playerIndex];
      if (!hand || hand.length === 0) return { cards: [] };

      if (isNightmare(state)) {
        const n = state.hands.length;
        if (!worldBots || worldBots.length !== n) {
          worldBots = Array.from({ length: n }, (_, i) => exports.createBot(i, true));
        }
        return nightmareMove(state, playerIndex, worldBots);
      }

      const plays = legalPlays(state, playerIndex);
      if (plays.length === 0) return { cards: [] };

      const isFreePlay = !state.lastPlay || state.lastPlayPlayer === playerIndex;
      const diff = getDifficulty(state);
      if (diff === 'easy') {
        // easy: no plan, a random legal play, and it often passes when it could beat
        if (!isFreePlay && Math.random() < 0.3) return { cards: [] };
        return { cards: plays[Math.floor(Math.random() * plays.length)].cards.map(c => c.id) };
      }
      let pick;
      if (isFreePlay) {
        // Lead with the biggest group that sheds the lowest card; otherwise the weakest legal play.
        const lowest = hand.reduce((a, b) => (game.cardVal(b) < game.cardVal(a) ? b : a));
        const withLowest = plays.filter(p => p.cards.indexOf(lowest) >= 0);
        const pool = withLowest.length ? withLowest : plays;
        pool.sort((a, b) => (b.cards.length - a.cards.length) || (strength(a.play) - strength(b.play)));
        pick = pool[0];
      } else {
        // Beat with the weakest play that does the job
        plays.sort((a, b) => strength(a.play) - strength(b.play));
        pick = plays[0];
        if (diff === 'hard') {
          // someone is nearly out: do not let a small play through, answer with the strongest
          const minOpp = Math.min(...state.hands.map((h, i) => (i === playerIndex ? 99 : h.length)));
          if (minOpp <= 2) pick = plays[plays.length - 1];
        }
      }
      return { cards: pick.cards.map(c => c.id) };
    }
  };
};
