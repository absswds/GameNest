// games/uno.js
// UNO - 2-4 player card game with color/number matching and action cards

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

function drawValue(card) {
  if (!card) return 0;
  if (card.value === '+2') return 2;
  if (card.value === '+4') return 4;
  if (card.value === '+6') return 6;
  if (card.value === '+10') return 10;
  return 0;
}

const MERCY_LIMIT = 25;

exports.name = 'uno';
exports.maxPlayers = 6;
exports.isMercyOn = isMercyOn;
exports.drawValue = drawValue;

function createDeck(mercy, prefix) {
  const p = prefix || '';
  const deck = [];
  for (const c of COLORS) {
    deck.push({ color: c, value: '0', id: p + c + '-0' });
    for (let i = 1; i <= 9; i++) {
      deck.push({ color: c, value: String(i), id: p + c + '-' + i + '-a' });
      deck.push({ color: c, value: String(i), id: p + c + '-' + i + '-b' });
    }
    deck.push({ color: c, value: 'skip', id: p + c + '-skip-a' });
    deck.push({ color: c, value: 'skip', id: p + c + '-skip-b' });
    deck.push({ color: c, value: 'reverse', id: p + c + '-reverse-a' });
    deck.push({ color: c, value: 'reverse', id: p + c + '-reverse-b' });
    deck.push({ color: c, value: '+2', id: p + c + '-+2-a' });
    deck.push({ color: c, value: '+2', id: p + c + '-+2-b' });
    if (mercy) {
      deck.push({ color: c, value: '+4', id: p + c + '-+4-a' });
      deck.push({ color: c, value: '+4', id: p + c + '-+4-b' });
      deck.push({ color: c, value: 'skipall', id: p + c + '-skipall-a' });
      deck.push({ color: c, value: 'skipall', id: p + c + '-skipall-b' });
      deck.push({ color: c, value: 'discardall', id: p + c + '-discardall-a' });
      deck.push({ color: c, value: 'discardall', id: p + c + '-discardall-b' });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ color: 'wild', value: 'wild', id: p + 'wild-' + i });
    deck.push({ color: 'wild', value: '+4', id: p + '+4-' + i });
    if (mercy) {
      deck.push({ color: 'wild', value: '+6', id: p + '+6-' + i });
      deck.push({ color: 'wild', value: '+10', id: p + '+10-' + i });
      deck.push({ color: 'wild', value: 'roulette', id: p + 'roulette-' + i });
    }
  }
  return deck;
}

exports.createState = () => ({
  deck: [],
  discard: [],
  hands: [],
  currentColor: null,
  currentPlayer: 0,
  direction: 1,
  winner: null,
  drawStack: 0,
  drawStackMin: 0,
  unoCalled: [],     // per-player: has called UNO when at 1 card
  pendingChallenge: null,  // { by, target, handSnapshot, priorColor, chosenColor } | null
  pendingRoulette: null,   // { by, target } | null
  eliminated: [],
  eliminatedOrder: [],
  lastSwap: null,
  lastRoulette: null,
  lastDiscardAll: null,
  lastEliminated: null,
  endReason: null,
});

function initGame(state, playerCount) {
  const mercy = isMercyOn(state);
  let deck = createDeck(mercy, '');
  let extraDecks = 1;
  if (mercy && playerCount >= 7) {
    deck = deck.concat(createDeck(true, 'd2-'));
    extraDecks = 2;
  }
  shuffle(deck);
  state.hands = [];
  for (let i = 0; i < playerCount; i++) {
    state.hands[i] = deck.splice(0, 7);
  }
  // First discard must not be wild
  let firstIdx = deck.findIndex(c => c.color !== 'wild');
  if (firstIdx === -1) firstIdx = 0;
  state.discard = [deck.splice(firstIdx, 1)[0]];
  state.deck = deck;
  state.currentColor = state.discard[0].color;
  state.currentPlayer = 0;
  state.direction = 1;
  state.winner = null;
  state.drawStack = 0;
  state.drawStackMin = 0;
  state.unoCalled = Array(playerCount).fill(true); // start true (no need at game start)
  state.pendingChallenge = null;
  state.pendingRoulette = null;
  state.eliminated = mercy ? Array(playerCount).fill(false) : [];
  state.eliminatedOrder = [];
  state.lastChallenge = null;
  state.lastSwap = null;
  state.lastRoulette = null;
  state.lastDiscardAll = null;
  state.lastEliminated = null;
  state.endReason = null;
  state._extraDecks = extraDecks;
  state._eventSeq = 0;
}
exports.initGame = initGame;

function isEliminated(state, idx) {
  return !!(state.eliminated && state.eliminated[idx]);
}

function aliveSeats(state) {
  const out = [];
  const n = (state.hands && state.hands.length) || 0;
  for (let i = 0; i < n; i++) {
    if (!isEliminated(state, i)) out.push(i);
  }
  return out;
}

// Next alive player after an explicit `from` index.
function nextPlayerFrom(state, fromIndex) {
  const n = state.hands.length;
  if (n === 0) return 0;
  for (let step = 1; step <= n; step++) {
    const idx = ((fromIndex + state.direction * step) % n + n) % n;
    if (!isEliminated(state, idx)) return idx;
  }
  return ((fromIndex + state.direction) % n + n) % n;
}

function nextPlayer(state) {
  return nextPlayerFrom(state, state.currentPlayer);
}

function canPlay(card, state) {
  const top = state.discard[0];
  if (card.color === 'wild') return true;
  if (card.value === top.value) return true;
  if (card.color === state.currentColor) return true;
  return false;
}

function canStack(card, state) {
  if (!isStackOn(state)) return false;
  if (isMercyOn(state)) {
    const dv = drawValue(card);
    return dv > 0 && dv >= (state.drawStackMin || 0);
  }
  return card.value === '+2' || card.value === '+4';
}

function ensureDeck(state) {
  if (state.deck.length > 0) return true;
  if (state.discard.length > 1) {
    const top = state.discard.shift();
    state.deck = state.discard;
    shuffle(state.deck);
    state.discard = [top];
    return true;
  }
  if (isMercyOn(state)) {
    state._extraDecks = (state._extraDecks || 1) + 1;
    const extra = createDeck(true, 'd' + state._extraDecks + '-');
    shuffle(extra);
    state.deck.push(...extra);
    return true;
  }
  return false;
}

function drawOne(hand, state) {
  if (!ensureDeck(state)) return null;
  const card = state.deck.pop();
  if (card) hand.push(card);
  return card || null;
}

function drawCards(hand, count, state) {
  for (let i = 0; i < count; i++) {
    if (!drawOne(hand, state)) break;
  }
}

function pickMostCommonColor(hand) {
  const counts = { red: 0, blue: 0, green: 0, yellow: 0 };
  if (Array.isArray(hand)) {
    for (const c of hand) {
      if (c && counts[c.color] !== undefined) counts[c.color]++;
    }
  }
  let best = 'red';
  let bestVal = -1;
  for (const col of COLORS) {
    if (counts[col] > bestVal) { bestVal = counts[col]; best = col; }
  }
  return best;
}

function nextSeq(state) {
  state._eventSeq = (state._eventSeq || 0) + 1;
  return state._eventSeq;
}

function eliminatePlayer(state, idx) {
  if (!isMercyOn(state) || isEliminated(state, idx)) return false;
  if (!Array.isArray(state.eliminated) || state.eliminated.length !== state.hands.length) {
    state.eliminated = Array(state.hands.length).fill(false);
  }
  state.eliminated[idx] = true;
  const returned = state.hands[idx] ? state.hands[idx].splice(0) : [];
  shuffle(returned);
  // Put eliminated player's cards back under the draw pile (bottom = index 0, since pop() draws from top).
  state.deck.unshift(...returned);
  state.unoCalled[idx] = true;
  if (!Array.isArray(state.eliminatedOrder)) state.eliminatedOrder = [];
  state.eliminatedOrder.push(idx);
  state.lastEliminated = { seat: idx, count: returned.length, seq: nextSeq(state) };
  const alive = aliveSeats(state);
  if (alive.length === 1) {
    state.winner = alive[0];
    state.phase = 'over';
    state.endReason = 'elimination';
  }
  return true;
}

function checkMercyElimination(state, idx) {
  if (isMercyOn(state) && !isEliminated(state, idx) && state.hands[idx] && state.hands[idx].length >= MERCY_LIMIT) {
    return eliminatePlayer(state, idx);
  }
  return false;
}

function resolveRoulette(state, color) {
  const r = state.pendingRoulette;
  const target = r.target;
  const hand = state.hands[target];
  let drawn = 0;
  for (let i = 0; i < 200; i++) {
    const c = drawOne(hand, state);
    if (!c) break;
    drawn++;
    if (c.color === color) break;
  }
  if (hand.length > 1) state.unoCalled[target] = true;
  state.currentColor = color;
  state.pendingRoulette = null;
  const elim = checkMercyElimination(state, target);
  state.lastRoulette = { by: r.by, target, color, drawn, eliminated: elim, seq: nextSeq(state) };
  state.lastSwap = null;
  state.lastDiscardAll = null;
  if (state.winner === null) {
    state.currentPlayer = nextPlayerFrom(state, target);
  }
}

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null) return 'g_game_over';

  const mercy = isMercyOn(state);
  const { cardId, chosenColor, uno, challengeResponse, rouletteColor, swapWith } = data || {};

  // ---- +4 Challenge response (classic mode only) ----
  if (challengeResponse !== undefined) {
    const ch = state.pendingChallenge;
    if (!ch) return 'uno_no_challenge_pending';
    if (playerIndex !== ch.target) return 'g_not_your_turn';
    if (challengeResponse !== 'accept' && challengeResponse !== 'challenge') return 'g_unknown_action';
    resolveChallenge(state, challengeResponse === 'challenge');
    return null;
  }

  // ---- Colour Roulette response (no mercy mode) ----
  if (rouletteColor !== undefined) {
    const r = state.pendingRoulette;
    if (!r) return 'uno_no_roulette_pending';
    if (playerIndex !== r.target) return 'g_not_your_turn';
    if (!COLORS.includes(rouletteColor)) return 'uno_invalid_color';
    resolveRoulette(state, rouletteColor);
    return null;
  }

  if (state.pendingChallenge || state.pendingRoulette) return 'g_not_your_turn';
  if (isEliminated(state, playerIndex)) return 'uno_eliminated_err';
  if (playerIndex !== state.currentPlayer) return 'g_not_your_turn';

  const hand = state.hands[playerIndex];

  // ---- UNO call ----
  if (uno) {
    state.unoCalled[playerIndex] = true;
    return null;
  }

  if (!cardId) {
    // Draw a card
    if (state.drawStack > 0) {
      // Must draw accumulated penalty
      state.lastSwap = null;
      state.lastDiscardAll = null;
      const count = state.drawStack;
      state.drawStack = 0;
      state.drawStackMin = 0;
      drawCards(hand, count, state);
      if (hand.length > 1) state.unoCalled[playerIndex] = true;
      checkMercyElimination(state, playerIndex);
      if (state.winner === null) state.currentPlayer = nextPlayer(state);
      return null;
    }
    // Official rule: may only draw when holding no playable card.
    const hasPlayable = hand.some(c => canPlay(c, state));
    if (hasPlayable) return 'uno_have_playable_card';
    state.lastSwap = null;
    state.lastDiscardAll = null;
    if (!mercy) {
      drawCards(hand, 1, state);
      state.currentPlayer = nextPlayer(state);
      return null;
    }
    // No mercy: keep drawing until drawing a playable card (or hitting 25 cards -> eliminated).
    for (let i = 0; i < 200; i++) {
      const drawn = drawOne(hand, state);
      if (!drawn) break;
      if (hand.length > 1) state.unoCalled[playerIndex] = true;
      if (checkMercyElimination(state, playerIndex)) {
        if (state.winner === null) state.currentPlayer = nextPlayer(state);
        return null;
      }
      if (canPlay(drawn, state)) {
        return null;
      }
    }
    state.currentPlayer = nextPlayer(state);
    return null;
  }

  const cardIdx = hand.findIndex(c => c.id === cardId);
  if (cardIdx === -1) return 'uno_card_not_in_hand';
  const card = hand[cardIdx];

  if (state.drawStack > 0) {
    if (!canStack(card, state)) return mercy ? 'uno_must_draw_or_stack_higher' : 'uno_must_draw_or_play';
  }
  if (!canPlay(card, state) && state.drawStack === 0) return 'uno_cannot_play_card';
  if (card.color === 'wild' && chosenColor !== undefined && !COLORS.includes(chosenColor)) return 'uno_invalid_color';

  const sevenZero = isSevenZeroOn(state);
  if (sevenZero && card.value === '7' && hand.length > 1) {
    if (!Number.isInteger(swapWith) || swapWith < 0 || swapWith >= state.hands.length || swapWith === playerIndex) {
      return 'uno_need_swap_target';
    }
    if (isEliminated(state, swapWith)) return 'uno_target_eliminated';
  }

  state.lastSwap = null;
  state.lastDiscardAll = null;

  // UNO penalty: playing last card without calling UNO → instant loss
  if (hand.length === 1 && !state.unoCalled[playerIndex]) {
    hand.splice(cardIdx, 1);
    state.discard.unshift(card);
    state.winner = nextPlayer(state); // opponent wins
    state.phase = 'over';
    return null;
  }

  // Snapshot the hand BEFORE removing the card, so a later +4 challenge can
  // check whether the player actually held a matching-color card.
  var challengeSnapshot = (!mercy && card.value === '+4') ? hand.map(function(c) { return { id: c.id, color: c.color, value: c.value }; }) : null;
  var priorColor = state.currentColor;

  hand.splice(cardIdx, 1);
  state.discard.unshift(card);

  // Discard All: remove every other card of that same colour from hand.
  if (mercy && card.value === 'discardall') {
    const extras = [];
    for (let i = hand.length - 1; i >= 0; i--) {
      if (hand[i].color === card.color) {
        extras.push(hand.splice(i, 1)[0]);
      }
    }
    if (extras.length > 0) {
      state.discard.splice(1, 0, ...extras);
    }
    state.lastDiscardAll = { by: playerIndex, color: card.color, count: extras.length + 1, seq: nextSeq(state) };
  }

  // If player now has 1 card, reset UNO call (must call before next play)
  if (hand.length === 1) {
    state.unoCalled[playerIndex] = false;
  } else if (hand.length === 0 || card.value === 'discardall') {
    state.unoCalled[playerIndex] = true;
  }

  const aliveCount = aliveSeats(state).length;

  // Apply card effect
  switch (card.value) {
    case 'skip':
      state.currentPlayer = nextPlayer(state); // advance
      state.currentPlayer = nextPlayer(state); // skip one
      break;
    case 'skipall':
      // Every other player is skipped: current player plays again.
      break;
    case 'reverse':
      if (aliveCount === 2) {
        state.currentPlayer = playerIndex; // same as skip with 2 active players
      } else {
        state.direction *= -1;
      }
      break;
    case '+2':
      state.drawStack += 2;
      if (mercy) state.drawStackMin = Math.max(state.drawStackMin || 0, 2);
      break;
    case '+4':
      if (mercy) {
        state.drawStack += 4;
        state.drawStackMin = Math.max(state.drawStackMin || 0, 4);
      }
      // In classic mode, penalty waits for the challenge window below.
      break;
    case '+6':
      state.drawStack += 6;
      state.drawStackMin = Math.max(state.drawStackMin || 0, 6);
      break;
    case '+10':
      state.drawStack += 10;
      state.drawStackMin = Math.max(state.drawStackMin || 0, 10);
      break;
    case 'roulette':
      break;
    case 'wild':
      break;
    default:
      break;
  }

  if (card.value !== 'roulette') {
    state.currentColor = card.color === 'wild' ? (chosenColor || 'red') : card.color;
  }

  if (hand.length === 0) {
    state.winner = playerIndex;
    state.phase = 'over';
    state.endReason = 'empty';
    return null;
  }

  if (sevenZero && card.value === '7') {
    const tmp = state.hands[playerIndex];
    state.hands[playerIndex] = state.hands[swapWith];
    state.hands[swapWith] = tmp;
    state.unoCalled[playerIndex] = true;
    state.unoCalled[swapWith] = true;
    state.lastSwap = { type: 'seven', by: playerIndex, with: swapWith };
  } else if (sevenZero && card.value === '0') {
    const alive = aliveSeats(state);
    const prevHands = alive.map(i => state.hands[i]);
    for (let k = 0; k < alive.length; k++) {
      const from = alive[k];
      const to = nextPlayerFrom(state, from);
      state.hands[to] = prevHands[k];
      state.unoCalled[to] = true;
    }
    state.lastSwap = { type: 'zero', by: playerIndex };
  }

  if (!mercy && card.value === '+4') {
    // Hold the turn: the next player must accept the draw or challenge.
    state.pendingChallenge = {
      by: playerIndex,
      target: nextPlayer(state),
      handSnapshot: challengeSnapshot,
      priorColor: priorColor,
      chosenColor: chosenColor,
    };
    return null;
  }

  if (mercy && card.value === 'roulette') {
    // Hold the turn: the next alive player picks a colour and draws until hitting it.
    state.pendingRoulette = {
      by: playerIndex,
      target: nextPlayer(state),
    };
    return null;
  }

  if (card.value !== 'skip' && card.value !== 'skipall' && !(card.value === 'reverse' && aliveCount === 2)) {
    state.currentPlayer = nextPlayer(state);
  }

  return null;
};

// Settle a pending +4. Any +2s stacked under it still land on whoever ends up drawing.
function resolveChallenge(state, challenged) {
  const ch = state.pendingChallenge;
  const stack = state.drawStack;
  let hadMatch = null;
  if (!challenged) {
    // Target draws 4 (plus the stack) and is skipped (normal +4 effect).
    drawCards(state.hands[ch.target], stack + 4, state);
    state.currentPlayer = nextPlayerFrom(state, ch.target);
  } else {
    // Reveal: did the +4 player hold any card matching the prior color?
    hadMatch = ch.handSnapshot.some(function(c) { return c.color === ch.priorColor; });
    if (hadMatch) {
      // Challenge succeeds -> the +4 player drew illegally, they draw 4; the target still owes the stack.
      drawCards(state.hands[ch.by], 4, state);
      drawCards(state.hands[ch.target], stack, state);
      state.currentPlayer = ch.target; // turn passes to the challenger
    } else {
      // Challenge fails -> challenger draws 6 (4 + 2 penalty) plus the stack.
      drawCards(state.hands[ch.target], stack + 6, state);
      state.currentPlayer = nextPlayerFrom(state, ch.target); // skip the challenger
    }
  }
  state.lastChallenge = { by: ch.by, challenged: challenged, hadMatch: hadMatch };
  state.pendingChallenge = null;
  state.drawStack = 0;
  state.drawStackMin = 0;
  state.lastSwap = null;
}

// While a +4 challenge or colour roulette is pending, its target is the one who must act.
exports.getCurrentActor = function (state) {
  if (state.pendingChallenge) return state.pendingChallenge.target;
  if (state.pendingRoulette) return state.pendingRoulette.target;
  return state.currentPlayer;
};
exports.setCurrentActor = function (state, idx) {
  // A disconnected target accepts the +4 or picks a default roulette colour so the game keeps moving.
  if (state.pendingChallenge) resolveChallenge(state, false);
  else if (state.pendingRoulette) resolveRoulette(state, pickMostCommonColor(state.hands[state.pendingRoulette.target]));
  else if (isEliminated(state, idx)) state.currentPlayer = nextPlayerFrom(state, idx);
  else state.currentPlayer = idx;
};
exports.botFallback = function (state, idx) {
  if (state.pendingRoulette && state.pendingRoulette.target === idx) {
    return { rouletteColor: pickMostCommonColor(state.hands[idx]) };
  }
  if (state.pendingChallenge && state.pendingChallenge.target === idx) {
    return { challengeResponse: 'accept' };
  }
  return {};
};

// Hide other players' cards (and draw piles) from each client.
const shuffle = require('./lib/shuffle');
const { maskView } = require('./lib/hidden');
exports.playerView = function (state, playerIndex) {
  const view = maskView(state, playerIndex, { piles: ['deck'] });
  if (view !== state && state.pendingChallenge) {
    // The +4 player's hand is only used server-side to settle a challenge.
    view.pendingChallenge = Object.assign({}, state.pendingChallenge, { handSnapshot: undefined });
  }
  return view;
};
