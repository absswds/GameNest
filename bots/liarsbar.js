const { botName } = require('./lib/bot-name');
const { getDifficulty, isNightmare } = require('./lib/difficulty');
const { sampleSearch, dealInto } = require('./lib/sample-search');

exports.name = 'liarsbar';
exports.nightmare = true;

// Deck: 3 ranks x 8 copies, 4 wild, 1 ghost = 29 cards. Valid = theme rank or wild.
const DECK_SIZE = 29;
const TOTAL_VALID_BASE = 8 + 4;

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}
// P(exactly j valid in a hand of h drawn from pop with V valid)
function hyper(pop, V, h, j) {
  if (h > pop) h = pop;
  const d = choose(pop, h);
  return d === 0 ? 0 : (choose(V, j) * choose(pop - V, h - j)) / d;
}

// Probability that the last claim was a lie, from the bot's point of view.
// Opponents are modelled as honest-first: they claim exactly the valid cards they hold (up to 3) and
// bluff with a single card only when they hold none.
function lieProbability(state, me, myValid) {
  const claim = state.lastPlayedCards || [];
  const k = Math.max(1, claim.length);
  const claimantLeft = ((state.hands || [])[state.lastClaimant] || []).length;
  const earlier = Math.max(0, (state.pileCards || []).length - k);
  const myHand = (state.hands[me] || []).length;
  const pop = Math.max(1, DECK_SIZE - myHand - earlier);
  // earlier pile cards were mostly honest plays: they used up valid cards
  const V = Math.max(0, Math.min(pop, TOTAL_VALID_BASE - myValid - Math.round(earlier * 0.75)));
  const h0 = claimantLeft + k;
  if (k === 1) {
    const p0 = hyper(pop, V, h0, 0), p1 = hyper(pop, V, h0, 1);
    return p0 + p1 === 0 ? 0.3 : p0 / (p0 + p1);
  }
  if (k === 2) return 0.12 + 0.5 * hyper(pop, V, h0, 0);
  return 0.18;
}

// Chance that the next trigger pull kills: bullet is uniform over the 6 chambers not yet fired.
function deathRisk(state, i) {
  const fired = (state.firedShots || [])[i] || 0;
  return fired >= 5 ? 1 : 1 / (6 - fired);
}

function shouldSuspect(state, me, hand, myValid, diff) {
  if (state.lastClaimant < 0 || state.lastClaimant === me || state.phase !== 'playing') return false;
  const claimant = state.lastClaimant;
  const k = (state.lastPlayedCards || []).length;
  if (diff === 'easy') return Math.random() < 0.35; // paranoid beginner: calls a lot, whatever the odds

  // Holding more than the number of valid cards that can possibly be left makes the claim impossible.
  const validLeft = TOTAL_VALID_BASE - myValid;
  if (k > validLeft) return true;

  let p = lieProbability(state, me, myValid);
  const riskMe = deathRisk(state, me);
  const riskC = deathRisk(state, claimant);
  if (diff === 'normal') {
    p = Math.min(1, Math.max(0, p + (Math.random() - 0.5) * 0.35));
    return p * riskC * 4 > (1 - p) * riskMe;
  }
  // hard: expected-value comparison with the real shot risks (bullet uniform over unfired chambers).
  // Calling is rewarded 3x: killing a rival is worth more than the shot it costs to be wrong.
  const gain = p * riskC * 3;
  const loss = (1 - p) * riskMe;
  // a hand with no valid cards will have to bluff next turn: slight pull towards calling now
  const forced = myValid === 0 ? 0.03 : 0;
  return gain + forced > loss;
}

// ---- Nightmare: guess every hand and every face-down claim so that they explain the claims made ----
const WORLD_DECK = [];
for (const rank of ['J', 'Q', 'K']) for (const suit of ['s', 'h', 'd', 'c']) for (const k of [0, 1]) WORLD_DECK.push({ rank, suit, id: rank + suit + '-' + k });
for (let i = 0; i < 4; i++) WORLD_DECK.push({ rank: '★', suit: 'wild', id: 'wild-' + i });
WORLD_DECK.push({ rank: '👻', suit: 'ghost', id: 'ghost' });

// What a sensible player lays down: matching cards first, then wilds, the ghost, and junk last
function layOrder(card, theme) {
  return card.rank === theme ? 0 : card.suit === 'wild' ? 1 : card.suit === 'ghost' ? 2 : 3;
}

// One guess plus how well it explains the claims (1 = everybody played sensibly)
function guessTable(state, me) {
  const mine = new Set(state.hands[me].map((c) => c.id));
  const claims = (state.pileClaims || []).map((c) => ({ seat: c.playerIndex, k: c.count || c.cardIds.length }));
  const held = state.hands.map((h, i) => (i === me ? 0 : h.length));
  claims.forEach((c) => { held[c.seat] += c.k; });
  const dealt = dealInto(WORLD_DECK.filter((c) => !mine.has(c.id)), held);
  const pile = [];
  let last = [], fit = 1;
  for (const { seat, k } of claims) {
    const from = dealt[seat].sort((a, b) => layOrder(a, state.themeRank) - layOrder(b, state.themeRank));
    last = from.splice(0, k);
    const good = last.filter((c) => layOrder(c, state.themeRank) <= 1).length;
    if (good < k) fit *= k === 1 ? 0.8 : 0.12; // a lone bluff is common, a big one is not
    else if (k < 3 && from.length && layOrder(from[0], state.themeRank) === 0) fit *= 0.35; // would have laid that one too
    pile.push(...last);
  }
  return { hands: dealt.map((h, i) => (i === me ? state.hands[me].slice() : h)), pile, last, fit };
}

function guessWorld(state, me) {
  const tries = Array.from({ length: 10 }, () => guessTable(state, me));
  let r = Math.random() * tries.reduce((t, x) => t + x.fit, 0), at = 0;
  while (at < tries.length - 1 && (r -= tries[at].fit) > 0) at++;
  const g = tries[at];
  const { hands, pileCards, lastPlayedCards, pileClaims, _bulletChamber, revealedPile, ...open } = state;
  return Object.assign(structuredClone(open), {
    hands: g.hands, pileCards: g.pile, lastPlayedCards: g.last.slice(), revealedPile: null,
    pileClaims: pileClaims.map((c) => ({ playerIndex: c.playerIndex, cardIds: [], claimedRank: c.claimedRank })),
    _bulletChamber: state.firedShots.map((f) => Math.min(6, f + 1 + Math.floor(Math.random() * (6 - f)))),
    _options: Object.assign({}, state._options, { difficulty: 'hard' }),
  });
}

// Every way to lay 1-3 cards, told apart by what the cards are worth this round
function layings(hand, theme) {
  const groups = [[], [], [], []];
  for (const c of hand) groups[layOrder(c, theme)].push(c.id);
  const out = [];
  for (let a = 0; a <= Math.min(3, groups[0].length); a++)
    for (let b = 0; a + b <= 3 && b <= groups[1].length; b++)
      for (let g = 0; a + b + g <= 3 && g <= groups[2].length; g++)
        for (let j = 0; a + b + g + j <= 3 && j <= groups[3].length; j++)
          if (a + b + g + j) out.push({ action: 'play', cardIds: [].concat(groups[0].slice(0, a), groups[1].slice(0, b), groups[2].slice(0, g), groups[3].slice(0, j)) });
  return out;
}

function nightmareMove(state, me, bots) {
  const moves = layings(state.hands[me], state.themeRank);
  if (state.lastClaimant >= 0 && state.lastClaimant !== me) moves.unshift({ action: 'suspect' });
  return sampleSearch({
    game: require('../games/liarsbar'), bots, me, moves,
    deal: () => guessWorld(state, me),
    done: (s) => s.winner !== null || !s.alive[me],
    reward: (s) => (s.winner === me ? 1 : 0),
    budgetMs: (state._options && state._options.botMs) || 300,
    maxWorlds: 4000,
  }).move;
}

exports.createBot = function (playerIndex) {
  let world = null;
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex: playerIndex,
    getMove: function (state) {
      const hand = state.hands[playerIndex] || [];
      if (isNightmare(state) && state.phase === 'playing' && hand.length) {
        if (!world) world = state.hands.map((_, i) => exports.createBot(i));
        return nightmareMove(state, playerIndex, world);
      }

      if (state.phase === 'shooting' && state.currentShooter === playerIndex) {
        return { action: 'shoot' };
      }

      // No cards left: the only legal move is to call the bluff
      if (hand.length === 0) return { action: 'suspect' };

      const diff = getDifficulty(state);
      const themeRank = state.themeRank;
      const exactThemeCards = hand.filter((card) => card.rank === themeRank);
      const wildCards = hand.filter((card) => card.suit === 'wild');
      const ghostCard = hand.find((card) => card.suit === 'ghost');
      const myValid = exactThemeCards.length + wildCards.length;

      if (shouldSuspect(state, playerIndex, hand, myValid, diff)) {
        return { action: 'suspect' };
      }

      if (diff === 'easy') {
        // naive: random 1-2 cards, whatever they are
        const n = Math.min(hand.length, Math.random() < 0.3 ? 2 : 1);
        const pool = hand.slice().sort(() => Math.random() - 0.5);
        return { action: 'play', cardIds: pool.slice(0, n).map((c) => c.id) };
      }

      const honest = exactThemeCards.length > 0 ? exactThemeCards : wildCards; // keep wilds for later
      if (honest.length > 0) {
        const count = Math.min(honest.length, 3);
        return { action: 'play', cardIds: honest.slice(0, count).map((c) => c.id) };
      }

      // Must bluff. The ghost is the safest bluff: if called, everybody else shoots.
      if (ghostCard && (diff === 'hard' || hand.length <= 2)) {
        return { action: 'play', cardIds: [ghostCard.id] };
      }

      const lieCards = hand.filter((card) => card.suit !== 'ghost');
      if (lieCards.length > 0) {
        return { action: 'play', cardIds: [chooseLeastCriticalCard(lieCards, hand).id] };
      }
      return { action: 'play', cardIds: [hand[0].id] };
    }
  };
};

function chooseLeastCriticalCard(candidates, fullHand) {
  let best = candidates[0];
  let bestScore = Infinity;
  for (const card of candidates) {
    const score = futureValue(card, fullHand);
    if (score < bestScore) { bestScore = score; best = card; }
  }
  return best;
}

function futureValue(card, hand) {
  let value = 0;
  for (const other of hand) {
    if (other.id === card.id) continue;
    if (other.suit === card.suit && other.rank === card.rank) value += 2;
    if (other.rank === card.rank) value += 3;
    if (other.suit === 'wild') value += 1;
  }
  return value;
}
