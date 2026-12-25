const { botName } = require('./lib/bot-name');
const { isNightmare, pickFor } = require('./lib/difficulty');
const { sampleSearch, dealInto } = require('./lib/sample-search');
const unoGame = require('../games/uno');

exports.name = 'uno';
exports.nightmare = true;

const COLORS = ['red', 'blue', 'green', 'yellow'];

function isMercyOn(state) {
  const v = state && state._options && state._options.unoMercy;
  return v === true || v === 'true';
}

function isStackOn(state) {
  if (isMercyOn(state)) return true;
  const v = state && state._options && state._options.unoStack;
  return v !== false && v !== 'false';
}

function isSevenZeroOn(state) {
  if (isMercyOn(state)) return true;
  const v = state && state._options && state._options.unoSevenZero;
  return v === true || v === 'true';
}

function isEliminated(state, idx) {
  return !!(state && state.eliminated && state.eliminated[idx]);
}

function drawValue(card) {
  if (!card) return 0;
  if (card.value === '+2') return 2;
  if (card.value === '+4') return 4;
  if (card.value === '+6') return 6;
  if (card.value === '+10') return 10;
  return 0;
}

function canStackCard(card, state) {
  if (!card || !isStackOn(state)) return false;
  if (isMercyOn(state)) {
    const dv = drawValue(card);
    return dv > 0 && dv >= (state.drawStackMin || 0);
  }
  return card.value === '+2' || card.value === '+4';
}

function bestSwapTarget(state, selfIndex) {
  const hands = state.hands || [];
  let bestIdx = -1;
  let bestCount = Infinity;
  for (let i = 0; i < hands.length; i++) {
    if (i === selfIndex || isEliminated(state, i)) continue;
    const len = hands[i] ? hands[i].length : 0;
    if (len < bestCount) {
      bestCount = len;
      bestIdx = i;
    }
  }
  return bestIdx === -1 ? selfIndex : bestIdx;
}

function buildCardMove(card, state, playerIndex, chosenColor) {
  const move = { cardId: card.id };
  if (chosenColor && card.value !== 'roulette') move.chosenColor = chosenColor;
  if (isSevenZeroOn(state) && card.value === '7' && (state.hands || []).length > 1) {
    const target = bestSwapTarget(state, playerIndex);
    if (target !== playerIndex) move.swapWith = target;
  }
  return move;
}

// Calibrated 2026-11-06 (bot-tier-eval uno --dup --n=2000, 4 seats): UNO is luck-driven (hard vs random only 66.7%), so the
// three tiers span ~65%: hard>easy 65.3%, hard>normal 57.9%, normal>easy 57.6%. easy is effectively random play.
// The old values (easy T=40) played almost as well as hard (52%), and an earlier n=60 run showing hard 31.7% vs normal was noise (n=600: 50.3%).
const PICK = { temp: { easy: 1000, normal: 100 }, maxLoss: { easy: 100000, normal: 400 } };

// Remember which colours each opponent could not match (they had to draw) -- public info only.
function createMemory() {
  return { prevHands: null, prevColor: null, prevTop: null, prevDiscard: 0, lacks: {} };
}

function observe(mem, state) {
  const hands = (state.hands || []).map((h) => (h ? h.length : 0));
  const dl = (state.discard || []).length;
  const top = state.discard && state.discard[0];
  const total = hands.reduce((a, b) => a + b, 0);
  const prevTotal = mem.prevHands ? mem.prevHands.reduce((a, b) => a + b, 0) : -1;
  if (!mem.prevHands || mem.prevHands.length !== hands.length || dl < mem.prevDiscard - 1 && total > prevTotal + 3) {
    mem.lacks = {};
  } else {
    for (let p = 0; p < hands.length; p++) {
      if (hands[p] === mem.prevHands[p] + 1 && !(state.drawStack > 0) && mem.prevColor) {
        // drew exactly one card on a normal turn: had no card of the live colour
        (mem.lacks[p] = mem.lacks[p] || new Set()).add(mem.prevColor);
      }
      if (hands[p] < mem.prevHands[p] && top && top.color !== 'wild' && mem.lacks[p]) {
        mem.lacks[p].delete(top.color);
      }
      if (hands[p] < mem.prevHands[p] && top && top.color === 'wild' && mem.lacks[p]) {
        mem.lacks[p].clear();
      }
    }
  }
  mem.prevHands = hands;
  mem.prevColor = state.currentColor;
  mem.prevTop = top;
  mem.prevDiscard = dl;
}

function heuristicMove(state, playerIndex, mem) {
  // Answer a pending +4 using public info only (the +4 player's hand is hidden).
  if (state.pendingChallenge) {
    const ch = state.pendingChallenge;
    const byHandSize = (state.hands && state.hands[ch.by] && state.hands[ch.by].length) || 0;
    const byLacks = mem.lacks[ch.by] && mem.lacks[ch.by].has(ch.priorColor);
    const seen = countSeen(state, (state.hands && state.hands[playerIndex]) || []);
    const unseenPrior = 25 - (seen[ch.priorColor] || 0);
    const challengeScore = byLacks ? -40 : (byHandSize * 4 + unseenPrior - 22);
    return pickFor(state, [
      { move: { challengeResponse: 'accept' }, score: 0 },
      { move: { challengeResponse: 'challenge' }, score: challengeScore },
    ], PICK);
  }

  // Answer a colour roulette by picking the colour most common in own hand (fewest draws).
  if (state.pendingRoulette) {
    const own = (state.hands && state.hands[playerIndex]) || [];
    const counts = countColors(own);
    const [col] = bestColor(counts, null);
    return { rouletteColor: col };
  }

  if (isEliminated(state, playerIndex)) return {};

  const hand = state.hands[playerIndex];
  if (!hand || hand.length === 0) return {};

  if (hand.length === 1 && (!state.unoCalled || !state.unoCalled[playerIndex])) {
    return { uno: true };
  }

  const nextIndex = getNextPlayerIndex(state);
  const nextHand = (state.hands && state.hands[nextIndex]) || [];
  const nextHandSize = nextHand.length;
  const nextLacks = mem.lacks[nextIndex];
  const mercy = isMercyOn(state);

  if (state.drawStack > 0) {
    if (!isStackOn(state)) return {};
    const stackable = hand.filter((card) => canStackCard(card, state));
    if (stackable.length === 0) return {};
    const cands = [{ move: {}, score: mercy ? -200 - state.drawStack * 10 : -120 }];
    const hasLowerColored = stackable.some((c) => c.color !== 'wild');
    for (const card of stackable) {
      const remaining = countColors(hand, card);
      const dv = drawValue(card);
      // In mercy mode save higher-value draw cards (+6/+10) unless next player is almost out.
      const saveBig = mercy && nextHandSize > 2 ? (dv * 6) : 0;
      if (card.color === 'wild') {
        const [color, cVal] = bestColor(remaining, nextLacks);
        const spare = hasLowerColored ? 70 : 0;
        cands.push({
          move: { cardId: card.id, chosenColor: color },
          score: 20 + cVal * 18 - spare - saveBig,
        });
      } else {
        cands.push({
          move: { cardId: card.id },
          score: 40 + (remaining[card.color] || 0) * 18 - saveBig,
        });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    return pickFor(state, cands, PICK);
  }

  const playable = hand.filter((card) => canPlay(card, state));
  if (playable.length === 0) return {};
  if (playable.length === 1 && (playable[0].color !== 'wild' || playable[0].value === 'roulette')) {
    return buildCardMove(playable[0], state, playerIndex);
  }

  const top = state.discard && state.discard[0];
  const seenColors = countSeen(state, hand);
  const cands = [];
  const inDanger = mercy && hand.length >= 18;

  for (const card of playable) {
    let score = scoreCard(card, hand, top, nextHandSize, state);
    if (mercy) {
      if (card.value === 'discardall') {
        const sameCount = countColors(hand, card)[card.color] || 0;
        score += 35 + sameCount * 45 + (inDanger ? 80 : 0);
      } else if (card.value === 'skipall') {
        score += 42 + (inDanger ? 25 : 0);
      } else if (card.value === 'roulette') {
        score += nextHandSize <= 2 ? 95 : 15;
      } else if (card.value === '+6' || card.value === '+10') {
        score += nextHandSize <= 2 ? 110 : -15;
      } else if (card.value === '+4' && card.color !== 'wild') {
        score += nextHandSize <= 2 ? 85 : 30;
      }
    }
    if (nextHandSize <= 2) {
      // High urgency to stop next player
      if (card.value === 'skip' || card.value === 'reverse' || card.value === 'skipall') score += 50;
      if (drawValue(card) > 0 || card.color === 'wild') score += 80;
    }
    // colour the next player already failed to match: they will probably have to draw
    if (card.color !== 'wild' && nextLacks && nextLacks.has(card.color)) score += 22;
    // dump colours that are nearly exhausted elsewhere (hard to get back into), keep long ones
    if (card.color !== 'wild' && seenColors) score += (seenColors[card.color] || 0) * 0.6;
    if (hand.length > 4 && card.color === 'wild') score -= 20;

    if (card.value === 'roulette') {
      const spare = nextHandSize > 1 && playable.some((c) => c.color !== 'wild') ? 60 : 0;
      cands.push({
        move: buildCardMove(card, state, playerIndex),
        score: score - spare,
      });
    } else if (card.color === 'wild') {
      const [color, cVal] = bestColor(countColors(hand, card), nextLacks);
      // a wild is not spent while an ordinary card works (unless the next player has one card left)
      const spare = nextHandSize > 1 && playable.some((c) => c.color !== 'wild') ? 120 : 0;
      cands.push({
        move: { cardId: card.id, chosenColor: color },
        score: score + cVal * 18 - spare,
      });
    } else {
      cands.push({ move: buildCardMove(card, state, playerIndex), score });
    }
  }

  cands.sort((a, b) => b.score - a.score);
  return pickFor(state, cands, PICK);
}

function createFullDeck() {
  const deck = [];
  for (const c of COLORS) {
    deck.push({ color: c, value: '0', id: c + '-0' });
    for (let i = 1; i <= 9; i++) {
      deck.push({ color: c, value: String(i), id: c + '-' + i + '-a' });
      deck.push({ color: c, value: String(i), id: c + '-' + i + '-b' });
    }
    deck.push({ color: c, value: 'skip', id: c + '-skip-a' });
    deck.push({ color: c, value: 'skip', id: c + '-skip-b' });
    deck.push({ color: c, value: 'reverse', id: c + '-reverse-a' });
    deck.push({ color: c, value: 'reverse', id: c + '-reverse-b' });
    deck.push({ color: c, value: '+2', id: c + '-+2-a' });
    deck.push({ color: c, value: '+2', id: c + '-+2-b' });
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ color: 'wild', value: 'wild', id: 'wild-' + i });
    deck.push({ color: 'wild', value: '+4', id: '+4-' + i });
  }
  return deck;
}

function copyCard(c) {
  return { color: c.color, value: c.value, id: c.id };
}

function cardPoints(c) {
  if (!c) return 0;
  if (c.value === '+10') return 80;
  if (c.value === '+6') return 60;
  if (c.color === 'wild') return 50;
  if (c.value === '+4') return 40;
  if (c.value === 'skipall' || c.value === 'discardall') return 30;
  if (c.value === 'skip' || c.value === 'reverse' || c.value === '+2') return 20;
  const n = parseInt(c.value, 10);
  return Number.isNaN(n) ? 0 : n;
}

function topWildColors(hand, excludeCard, nextLacks) {
  const counts = countColors(hand, excludeCard);
  const held = COLORS.filter((c) => counts[c] > 0).sort((a, b) => (
    (counts[b] + (nextLacks && nextLacks.has(b) ? 1.5 : 0)) -
    (counts[a] + (nextLacks && nextLacks.has(a) ? 1.5 : 0))
  ));
  if (held.length >= 2) return held.slice(0, 2);
  if (held.length === 1) return held;
  return [bestColor(counts, nextLacks)[0]];
}

function buildWorldFactory(state, me) {
  // No mercy mode uses an expanded / expandable deck; fall back to heuristic play for nightmare bots.
  if (isMercyOn(state) || state.pendingRoulette) return null;
  if (!Array.isArray(state.hands) || state.hands.length < 2) return null;
  if (!Array.isArray(state.discard) || !Array.isArray(state.deck)) return null;
  const n = state.hands.length;
  const myHand = state.hands[me];
  if (!Array.isArray(myHand) || myHand.some((c) => !c)) return null;

  const fullDeck = createFullDeck();
  const deckMap = new Map(fullDeck.map((c) => [c.id, c]));

  const seenSet = new Set();
  for (const c of state.discard) {
    if (!c || !deckMap.has(c.id) || seenSet.has(c.id)) return null;
    seenSet.add(c.id);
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
  const unknown = fullDeck.filter((c) => !seenSet.has(c.id) && !mySet.has(c.id));
  if (unknown.length !== otherLenSum + state.deck.length) return null;

  const template = {};
  for (const k of Object.keys(state)) {
    if (k === 'hands' || k === 'deck' || k === 'pendingChallenge') continue;
    template[k] = state[k];
  }
  const pendingBase = state.pendingChallenge
    ? {
        by: state.pendingChallenge.by,
        target: state.pendingChallenge.target,
        priorColor: state.pendingChallenge.priorColor,
        chosenColor: state.pendingChallenge.chosenColor,
      }
    : null;
  const hardOpts = { ...(state._options || {}), difficulty: 'hard' };
  delete hardOpts.botMs;
  const sizes = [...others.map((i) => state.hands[i].length), state.deck.length];

  return function deal() {
    const dealt = dealInto(unknown, sizes);
    const world = structuredClone(template);
    world._options = { ...hardOpts };
    if ('botMs' in world) delete world.botMs;
    world.hands = new Array(n);
    world.hands[me] = myHand.map(copyCard);
    for (let idx = 0; idx < others.length; idx++) {
      world.hands[others[idx]] = dealt[idx].map(copyCard);
    }
    world.deck = dealt[others.length].map(copyCard);
    if (pendingBase) {
      const byHand = world.hands[pendingBase.by] || [];
      world.pendingChallenge = {
        ...pendingBase,
        handSnapshot: byHand.map(copyCard),
      };
    } else {
      world.pendingChallenge = null;
    }
    return world;
  };
}

function buildNightmareCandidates(state, playerIndex, mem, hardChoice) {
  if (state.pendingChallenge) {
    const other = hardChoice.challengeResponse === 'challenge'
      ? { challengeResponse: 'accept' }
      : { challengeResponse: 'challenge' };
    return [hardChoice, other];
  }

  const hand = state.hands[playerIndex];
  const byId = new Map(hand.map((c) => [c.id, c]));
  const nextIndex = getNextPlayerIndex(state);
  const nextLacks = mem.lacks[nextIndex];
  const sevenZero = isSevenZeroOn(state);
  const n = state.hands.length;

  const moveSig = (m) => {
    if (!m || !m.cardId) return 'DRAW';
    const c = byId.get(m.cardId);
    const cv = c ? (c.color + ':' + c.value) : m.cardId;
    return cv + '|' + (m.chosenColor || '') + '|' + (m.swapWith !== undefined ? m.swapWith : '');
  };

  const out = [hardChoice];
  const seen = new Set([moveSig(hardChoice)]);
  const push = (m) => {
    if (out.length >= 20) return;
    const sig = moveSig(m);
    if (seen.has(sig)) return;
    seen.add(sig);
    out.push(m);
  };

  if (state.drawStack > 0) {
    if (!isStackOn(state)) return [{}];
    const stackable = hand.filter((c) => canStackCard(c, state));
    if (stackable.length === 0) return [{}];
    for (const card of stackable) {
      if (card.color === 'wild') {
        for (const col of topWildColors(hand, card, nextLacks)) {
          push({ cardId: card.id, chosenColor: col });
        }
      } else {
        push({ cardId: card.id });
      }
    }
    push({});
    return out;
  }

  const playable = hand.filter((c) => canPlay(c, state));
  if (playable.length === 0) return [{}];
  if (hand.length === 1) return [hardChoice];

  for (const card of playable) {
    if (card.value === 'roulette') {
      push({ cardId: card.id });
    } else if (card.color === 'wild') {
      for (const col of topWildColors(hand, card, nextLacks)) {
        push({ cardId: card.id, chosenColor: col });
      }
    } else if (sevenZero && card.value === '7' && hand.length > 1) {
      for (let t = 0; t < n; t++) {
        if (t !== playerIndex && !isEliminated(state, t)) push({ cardId: card.id, swapWith: t });
      }
    } else {
      push({ cardId: card.id });
    }
  }
  return out;
}

function nightmareMove(state, playerIndex, mem, worldBots) {
  if (state.pendingRoulette || isEliminated(state, playerIndex)) {
    return heuristicMove(state, playerIndex, mem);
  }
  const hand = state.hands && state.hands[playerIndex];
  if (!state.pendingChallenge && (!Array.isArray(hand) || hand.length === 0 || hand.some((c) => !c))) return {};
  if (!state.pendingChallenge && hand.length === 1 && (!state.unoCalled || !state.unoCalled[playerIndex])) {
    return { uno: true };
  }

  const hardChoice = heuristicMove(state, playerIndex, mem);
  const moves = buildNightmareCandidates(state, playerIndex, mem, hardChoice);
  if (moves.length <= 1) return moves[0] || hardChoice;

  const deal = buildWorldFactory(state, playerIndex);
  if (!deal) return hardChoice;

  const done = (w) => (w.winner !== null && w.winner !== undefined) || w.phase === 'over';
  const reward = (w) => {
    if (w.winner === playerIndex) return 1;
    const rem = (w.hands && w.hands[playerIndex]) || [];
    let pts = 0;
    for (const c of rem) pts += cardPoints(c);
    return -Math.min(1, pts / 200);
  };

  const res = sampleSearch({
    game: unoGame,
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

exports.createBot = (playerIndex, isWorldBot) => {
  let mem = createMemory();
  let worldBots = null;
  return {
    name: botName(playerIndex, 'zh'),
    getMove(state) {
      if (isWorldBot && mem.lastWorld !== state) {
        mem = createMemory();
        mem.lastWorld = state;
      }
      observe(mem, state);

      if (isNightmare(state)) {
        const n = Array.isArray(state.hands) ? state.hands.length : 0;
        if (n < 2) return {};
        if (!worldBots || worldBots.length !== n) {
          worldBots = Array.from({ length: n }, (_, i) => exports.createBot(i, true));
        }
        return nightmareMove(state, playerIndex, mem, worldBots);
      }

      return heuristicMove(state, playerIndex, mem);
    },
  };
};

// Wild colour is not a difficulty knob: most held colour, nextLacks bonus as tiebreak.
function bestColor(remaining, nextLacks) {
  let best = COLORS[0];
  let bestVal = -Infinity;
  for (const color of COLORS) {
    const v = (remaining[color] || 0) + (nextLacks && nextLacks.has(color) ? 1.5 : 0);
    if (v > bestVal) { best = color; bestVal = v; }
  }
  return [best, bestVal];
}

// number of cards of each colour already visible in the discard pile and own hand
function countSeen(state, hand) {
  const seen = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const c of state.discard || []) if (seen[c.color] !== undefined) seen[c.color] += 1;
  for (const c of hand) if (seen[c.color] !== undefined) seen[c.color] += 1;
  return seen;
}

function canPlay(card, state) {
  const top = state.discard && state.discard[0];
  if (!card) return false;
  if (card.color === 'wild') return true;
  if (!top) return true;
  return card.value === top.value || card.color === state.currentColor;
}

function getNextPlayerIndex(state) {
  const hands = state.hands || [];
  if (!hands.length) return 0;
  const direction = state.direction || 1;
  for (let step = 1; step <= hands.length; step++) {
    const idx = ((state.currentPlayer + direction * step) % hands.length + hands.length) % hands.length;
    if (!isEliminated(state, idx)) return idx;
  }
  return ((state.currentPlayer + direction) % hands.length + hands.length) % hands.length;
}

function countColors(hand, excludeCard) {
  const counts = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const card of hand) {
    if (excludeCard && card.id === excludeCard.id) continue;
    if (counts[card.color] !== undefined) counts[card.color] += 1;
  }
  return counts;
}

function scoreCard(card, hand, top, nextHandSize, state) {
  const remainingColors = countColors(hand, card);
  const dominantColorCount = card.color === 'wild'
    ? 0
    : (remainingColors[card.color] || 0);

  let score = 0;

  if (hand.length === 1) score += 1000;
  if (hand.length === 2) score += 160;

  score += dominantColorCount * 18;

  if (card.color !== 'wild' && top && card.value === top.value) score += 8;
  if (card.color !== 'wild' && top && card.color === top.color) score += 10;

  if (card.value === 'skip' || card.value === 'reverse') score += 18;
  if (card.value === '+2') score += 24;
  if (card.value === '+4') score += 10;

  if (nextHandSize <= 2) {
    if (card.value === 'skip' || card.value === 'reverse') score += 55;
    if (card.value === '+2') score += 50;
    if (card.value === '+4') score += 35;
  }

  if (card.color === 'wild') score -= 36;
  if (card.value === '+4' && hand.some((candidate) => candidate.id !== card.id && candidate.color !== 'wild' && canPlay(candidate, { discard: [top], currentColor: state.currentColor }))) {
    score -= 28;
  }

  return score;
}
