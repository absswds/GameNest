// bots/exploding-kittens.js — Exploding Kittens AI with varied strategy
const { botName } = require('./lib/bot-name');
const { getDifficulty, isNightmare } = require('./lib/difficulty');
const { sampleSearch, dealInto } = require('./lib/sample-search');

exports.name = 'exploding-kittens';
exports.nightmare = true;

// ---- Nightmare: count the cards, guess who holds what and how the deck lies, play it out ----

// Cards this seat has not seen, kittens apart (they are all in the deck). null = the counts do not add up.
function unseenCards(state, me) {
  const n = state.hands.length, scale = Math.max(1, Math.ceil(n / 2));
  const left = { explode: n - 1, defuse: 4, attack: 4 * scale, skip: 4 * scale, future: 5 * scale, shuffle: 4 * scale, favor: 4 * scale, steal: 4 * scale };
  const gone = state.hands[me].concat(state.discard, state.phase === 'place' ? [{ type: 'explode' }] : []);
  for (const c of gone) left[c.type]--;
  const hidden = state.deck.length + state.hands.reduce((t, h, i) => t + (i === me ? 0 : h.length), 0);
  const counts = Object.values(left);
  if (counts.some((v) => v < 0) || counts.reduce((a, b) => a + b, 0) !== hidden) return null;
  let id = 0;
  const make = (type) => Array.from({ length: left[type] }, () => ({ type, id: 'w' + type + id++ }));
  return { kittens: make('explode'), defuses: make('defuse'), rest: Object.keys(left).filter((t) => t !== 'explode' && t !== 'defuse').flatMap(make) };
}

function guessWorld(state, me) {
  const pool = unseenCards(state, me);
  const n = state.hands.length;
  const hands = state.hands.map((h, i) => (i === me ? h.slice() : []));
  const room = (i) => state.hands[i].length - hands[i].length;
  // Everybody starts with a defuse, so a rival who still has cards probably holds one
  const rest = pool.rest.concat(pool.defuses.filter((c) => {
    const open = hands.map((_, i) => i).filter((i) => i !== me && state.alive[i] && room(i) > 0 && !hands[i].length);
    if (!open.length || Math.random() > 0.7) return true;
    hands[open[Math.floor(Math.random() * open.length)]].push(c);
    return false;
  }));
  dealInto(rest, hands.map((_, i) => (i === me ? 0 : room(i)))).forEach((cards, i) => hands[i].push(...cards));
  const inHands = new Set(hands.flat());
  const deck = rest.filter((c) => !inHands.has(c)).concat(pool.kittens);
  dealInto(deck, []);
  // See the Future: the top of the deck is known (the deck is drawn from its end)
  const top = (state.peekedCards || []).filter(Boolean);
  top.forEach((c, k) => {
    const want = deck.length - 1 - k;
    let at = -1;
    for (let i = want; i >= 0 && at < 0; i--) if (deck[i].type === c.type) at = i;
    if (at >= 0) { const t = deck[want]; deck[want] = deck[at]; deck[at] = t; }
    else if (want >= 0) deck[want] = { type: c.type, id: 'wtop' + k };
  });
  const { hands: _h, deck: _d, peekedCards, futureCards, pendingBomb, lastSteal, ...open } = state;
  return Object.assign(structuredClone(open), {
    hands, deck, futureCards: null, lastSteal: null,
    peekedCards: top.length ? deck.slice(-top.length).reverse() : null,
    pendingBomb: state.phase === 'place' ? { type: 'explode', id: 'wbomb' } : null,
    _options: Object.assign({}, state._options, { difficulty: 'hard' }),
  });
}

// The play-outs use hard, plus the one thing hard ignores: what See the Future showed
function worldBot(seat) {
  const hard = exports.createBot(seat);
  return {
    getMove(s) {
      if (s.phase === 'play' && s.peekedCards && s.peekedCards.length) {
        if (s.peekedCards[0].type !== 'explode') return { draw: true };
        const out = ['skip', 'attack', 'shuffle'].map((t) => s.hands[seat].find((c) => c.type === t)).find(Boolean);
        return out ? { cardId: out.id } : { draw: true };
      }
      return hard.getMove(s);
    },
  };
}

function nightmareMove(state, me, hardMove, bots) {
  if (!unseenCards(state, me)) return hardMove;
  let moves;
  if (state.phase === 'place') {
    const len = state.deck.length;
    moves = ['top', 'bottom', 'random'].concat([1, 2, 3, 4].filter((d) => d < len)).map((position) => ({ position }));
  } else {
    moves = [{ draw: true }];
    const rivals = state.hands.map((_, i) => i).filter((i) => i !== me && state.alive[i]);
    const types = new Set();
    for (const c of state.hands[me]) {
      if (types.has(c.type) || c.type === 'defuse') continue;
      types.add(c.type);
      if (c.type === 'attack' || ((c.type === 'favor' || c.type === 'steal'))) {
        for (const targetPlayer of rivals) if (c.type === 'attack' || state.hands[targetPlayer].length) moves.push({ cardId: c.id, targetPlayer });
      } else if (c.type !== 'future' || !(state.peekedCards && state.peekedCards.length)) moves.push({ cardId: c.id });
    }
  }
  return sampleSearch({
    game: require('../games/exploding-kittens'), bots, me, moves,
    deal: () => guessWorld(state, me),
    done: (s) => s.winner !== null || !s.alive[me],
    reward: (s) => (s.winner === me ? 1 : 0),
    budgetMs: (state._options && state._options.botMs) || 300,
    maxWorlds: 4000,
  }).move;
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  getMove(state) {
    if (isNightmare(state) && (state.phase === 'play' || state.phase === 'place') && state.hands[playerIndex] && state.hands[playerIndex].length + (state.phase === 'place' ? 1 : 0)) {
      if (!this._world) this._world = state.hands.map((_, i) => worldBot(i));
      return nightmareMove(state, playerIndex, {}, this._world);
    }
    // Put the defused kitten back: hard plants it on top for the next player, others hide it at random
    if (state.phase === 'place') return { position: getDifficulty(state) === 'hard' ? 'top' : 'random' };
    const hand = state.hands[playerIndex];
    if (!hand || hand.length === 0) return {};

    if (state.phase === 'draw') return {};

    if (state.phase === 'play') {
      // Under attack: 甩锅 passes on every owed turn (plus 2), skip only uses up one
      if (state.extraTurns[playerIndex] > 0) {
        const attack = hand.find(c => c.type === 'attack');
        if (attack) {
          const targets = state.hands
            .map((h, i) => i)
            .filter(i => i !== playerIndex && state.alive[i]);
          if (targets.length > 0) {
            const target = targets[Math.floor(Math.random() * targets.length)];
            return { cardId: attack.id, targetPlayer: target };
          }
        }
        const skip = hand.find(c => c.type === 'skip');
        if (skip) return { cardId: skip.id };
      }

      const diff = getDifficulty(state);

      // In easy mode: 50% chance to just draw; in hard: 10% (plays aggressively)
      const passProb = diff === 'easy' ? 0.5 : diff === 'hard' ? 0.1 : 0.3;
      if (Math.random() < passProb) return {};

      // In hard mode: if deck is dangerously small (<= 5 cards), play skip/attack to pass the turn
      if (diff === 'hard' && state.deck && state.deck.length <= 5) {
        const skip = hand.find(c => c.type === 'skip');
        if (skip) return { cardId: skip.id };
        const attack = hand.find(c => c.type === 'attack');
        if (attack) {
          const targets = state.hands.map((h, i) => i).filter(i => i !== playerIndex && state.alive[i]);
          if (targets.length > 0) return { cardId: attack.id, targetPlayer: targets[0] };
        }
      }

      // Use future if deck is large and we haven't recently peeked
      const future = hand.find(c => c.type === 'future');
      if (future && state.deck.length >= 5 && !state.peekedCards) {
        return { cardId: future.id };
      }

      // Steal only if target has significantly more cards (3+)
      const stealCard = hand.find(c => c.type === 'favor' || c.type === 'steal');
      if (stealCard) {
        let bestTarget = -1, mostCards = hand.length + 3;
        state.hands.forEach((h, i) => {
          if (i !== playerIndex && state.alive[i] && h.length > mostCards) {
            mostCards = h.length; bestTarget = i;
          }
        });
        if (bestTarget >= 0) return { cardId: stealCard.id, targetPlayer: bestTarget };
      }

      return {};
    }

    return {};
  },
});
