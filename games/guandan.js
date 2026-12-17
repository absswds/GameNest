// games/guandan.js
// 掼蛋 (Guandan) — 4-player 2v2 climbing card game (seats 0&2 vs 1&3).
// Two decks + 4 jokers (108 cards, 27 each), level climbing 2..A, wild heart level cards (逢人配),
// 接风 (partner inherits lead when finisher goes out and everyone passes), and tribute / resist / return tribute.

const P = require('../public/js/guandan-patterns');
const { maskView } = require('./lib/hidden');

exports.name = 'guandan';
exports.minPlayers = 4;
exports.maxPlayers = 4;

const HAND_SIZE = 27;
const TIME_CHOICES = [0, 20, 30];
const DEFAULT_TIME = 30;
const ROUND_END_MS = 8000;

function teamOf(seat) {
  return seat % 2;
}

function partnerOf(seat) {
  return (seat + 2) % 4;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

function copyCard(c) {
  return c ? { rank: c.rank, suit: c.suit, id: c.id } : null;
}

function readOptions(state) {
  const o = state._options || {};
  const numLen = Number(o.gdLength);
  state.gdLength = (numLen === 4 || numLen === 8) ? numLen : 'A';
  const rawTime = o.gdTurnTime;
  const numTime = (rawTime === undefined || rawTime === null || rawTime === '') ? DEFAULT_TIME : Number(rawTime);
  state.turnTime = TIME_CHOICES.indexOf(numTime) >= 0 ? numTime : DEFAULT_TIME;
}

function setTurnTimer(state) {
  if (state.turnTime > 0 && (state.phase === 'playing' || state.phase === 'returnTribute')) {
    let next = Date.now() + state.turnTime * 1000;
    if (next === state.currentTurnDeadline) next += 1;
    state.currentTurnDeadline = next;
  } else {
    state.currentTurnDeadline = null;
  }
}

function clearTrick(state) {
  state.lastPlay = null;
  state.lastPlayPlayer = -1;
  state.passed = [false, false, false, false];
  state.seatPlays = [null, null, null, null];
}

function nextActivePlayer(state, fromSeat) {
  for (let step = 1; step <= 4; step++) {
    const s = (fromSeat + step) % 4;
    if (state.hands[s] && state.hands[s].length > 0) return s;
  }
  return -1;
}

function highestNonWild(hand, levelRank) {
  let best = null;
  let bestRv = -1;
  let bestKey = -1;
  for (let i = 0; i < hand.length; i++) {
    const c = hand[i];
    if (P.isWild(c, levelRank)) continue;
    const rv = P.rankVal(c.rank, levelRank);
    const ck = P.cardKey(c, levelRank, false);
    if (!best || rv > bestRv || (rv === bestRv && ck > bestKey)) {
      best = c;
      bestRv = rv;
      bestKey = ck;
    }
  }
  return best || hand[0];
}

function lowestReturnCard(hand, levelRank) {
  const allowed = hand.filter(function (c) { return P.isNaturalReturnAllowed(c); });
  const pool = allowed.length > 0 ? allowed : hand;
  let best = pool[0];
  let bestKey = P.cardKey(best, levelRank, false);
  for (let i = 1; i < pool.length; i++) {
    const k = P.cardKey(pool[i], levelRank, false);
    if (k < bestKey) {
      best = pool[i];
      bestKey = k;
    }
  }
  return best;
}

function removeCardById(hand, id) {
  const idx = hand.findIndex(function (c) { return c && c.id === id; });
  if (idx < 0) return null;
  return hand.splice(idx, 1)[0];
}

function startRound(state, isFirst) {
  if (isFirst) {
    state.teamLevels = [0, 0];
    state.activeTeam = 0;
  }
  const lv = P.LEVELS[state.teamLevels[state.activeTeam] || 0] || '2';
  state.levelRank = lv;
  state.teamLevelRanks = [P.LEVELS[state.teamLevels[0] || 0], P.LEVELS[state.teamLevels[1] || 0]];
  state.wild = { rank: lv, suit: 'h' };

  const deck = P.createDeck();
  shuffle(deck);
  const hands = [];
  for (let i = 0; i < 4; i++) {
    hands.push(P.sortCards(deck.splice(0, HAND_SIZE), lv, false));
  }
  state.hands = hands;

  clearTrick(state);
  state.seenCards = [];
  state.finishedOrder = [];
  state.roundResult = null;
  state.lastTribute = null;
  state.tributeResisted = false;
  state.pendingTribute = null;
  state.tributeLeader = -1;
  state.roundEndDeadline = null;
  state.currentTurnDeadline = null;
  state.continueReady = [];

  if (isFirst || !Array.isArray(state.lastFinishOrder) || state.lastFinishOrder.length !== 4) {
    state.phase = 'playing';
    state.currentPlayer = 0;
    setTurnTimer(state);
    return;
  }

  const order = state.lastFinishOrder;
  const first = order[0];
  const second = order[1];
  const third = order[2];
  const fourth = order[3];
  const winTeam = teamOf(first);
  const isDoubleDown = teamOf(second) === winTeam;
  const isSingleDown = !isDoubleDown && teamOf(fourth) !== winTeam;

  if (!isDoubleDown && !isSingleDown) {
    // Partner finished 末游 (+1): no tribute, 头游 leads.
    state.phase = 'playing';
    state.currentPlayer = first;
    setTurnTimer(state);
    return;
  }

  const payers = isDoubleDown ? [third, fourth] : [fourth];
  let bjCount = 0;
  for (let p = 0; p < payers.length; p++) {
    const h = state.hands[payers[p]];
    for (let j = 0; j < h.length; j++) {
      if (h[j].rank === 'BJ') bjCount++;
    }
  }

  if (bjCount >= 2) {
    // 抗贡 (Resist): paying side holds both big jokers; no tribute, 头游 leads.
    state.tributeResisted = true;
    state.lastTribute = [];
    state.phase = 'playing';
    state.currentPlayer = first;
    setTurnTimer(state);
    return;
  }

  // Automatic tribute card selection (highest non-wild card from each payer)
  const pending = [];
  if (isSingleDown) {
    const c4 = highestNonWild(state.hands[fourth], lv);
    removeCardById(state.hands[fourth], c4.id);
    state.hands[first].push(copyCard(c4));
    P.sortCards(state.hands[first], lv, false);
    pending.push({ from: fourth, to: first, card: copyCard(c4), back: null });
    state.tributeLeader = fourth;
  } else {
    const c3 = highestNonWild(state.hands[third], lv);
    const c4 = highestNonWild(state.hands[fourth], lv);
    const rv3 = P.rankVal(c3.rank, lv);
    const rv4 = P.rankVal(c4.rank, lv);
    removeCardById(state.hands[third], c3.id);
    removeCardById(state.hands[fourth], c4.id);
    if (rv3 >= rv4) {
      // Ties go to 三游 -> 头游
      state.hands[first].push(copyCard(c3));
      state.hands[second].push(copyCard(c4));
      pending.push({ from: third, to: first, card: copyCard(c3), back: null });
      pending.push({ from: fourth, to: second, card: copyCard(c4), back: null });
      state.tributeLeader = third;
    } else {
      state.hands[first].push(copyCard(c4));
      state.hands[second].push(copyCard(c3));
      pending.push({ from: fourth, to: first, card: copyCard(c4), back: null });
      pending.push({ from: third, to: second, card: copyCard(c3), back: null });
      state.tributeLeader = fourth;
    }
    P.sortCards(state.hands[first], lv, false);
    P.sortCards(state.hands[second], lv, false);
  }

  state.pendingTribute = pending;
  state.phase = 'returnTribute';
  state.currentPlayer = pending[0].to;
  setTurnTimer(state);
}

exports.createState = function () {
  return {
    phase: 'waiting', // waiting | returnTribute | playing | roundEnd | matchEnd
    hands: [[], [], [], []],
    currentPlayer: 0,
    lastPlay: null,
    lastPlayPlayer: -1,
    passed: [false, false, false, false],
    seatPlays: [null, null, null, null],
    seenCards: [],
    finishedOrder: [],
    lastFinishOrder: null,
    teamLevels: [0, 0],
    teamLevelRanks: ['2', '2'],
    activeTeam: 0,
    levelRank: '2',
    wild: { rank: '2', suit: 'h' },
    gdLength: 'A',
    turnTime: DEFAULT_TIME,
    currentTurnDeadline: null,
    roundEndDeadline: null,
    continueReady: [],
    currentRound: 1,
    pendingTribute: null,
    tributeLeader: -1,
    lastTribute: null,
    tributeResisted: false,
    roundResult: null,
    roundHistory: [],
    winner: null,
    winners: null,
  };
};

exports.initGame = function (state) {
  readOptions(state);
  state.currentRound = 1;
  state.roundHistory = [];
  state.winner = null;
  state.winners = null;
  state.lastFinishOrder = null;
  startRound(state, true);
};

function isBotSeat(state, idx) {
  if (!state || !state._botSeats) return false;
  if (Array.isArray(state._botSeats)) return state._botSeats.includes(idx);
  if (typeof state._botSeats.has === 'function') return state._botSeats.has(idx);
  return !!state._botSeats[idx];
}

function allContinueReady(state) {
  for (let i = 0; i < 4; i++) {
    if (!(state.continueReady && state.continueReady[i]) && !isBotSeat(state, i)) {
      return false;
    }
  }
  return true;
}

function isLeading(state, idx) {
  return !state.lastPlay || state.lastPlay.player === idx;
}

function endRound(state, lastFinisher) {
  // Complete finishedOrder with remaining active seats in clockwise order from lastFinisher
  for (let step = 1; step <= 4; step++) {
    const s = (lastFinisher + step) % 4;
    if (state.finishedOrder.indexOf(s) < 0) {
      state.finishedOrder.push(s);
    }
  }

  const order = state.finishedOrder.slice();
  const first = order[0];
  const winTeam = teamOf(first);
  const partnerPos = order.indexOf(partnerOf(first));
  const delta = partnerPos === 1 ? 3 : (partnerPos === 2 ? 2 : 1);

  const prevLevel = state.teamLevels[winTeam];
  let matchOver = false;
  let matchWinTeam = -1;

  if (state.gdLength === 'A') {
    if (prevLevel === 12) {
      if (delta >= 2) {
        // Passed A!
        matchOver = true;
        matchWinTeam = winTeam;
      } else {
        // +1 at A stays at A
        state.teamLevels[winTeam] = 12;
      }
    } else {
      state.teamLevels[winTeam] = Math.min(12, prevLevel + delta);
    }
  } else {
    state.teamLevels[winTeam] = Math.min(12, prevLevel + delta);
    if (state.currentRound >= state.gdLength) {
      matchOver = true;
      if (state.teamLevels[0] > state.teamLevels[1]) matchWinTeam = 0;
      else if (state.teamLevels[1] > state.teamLevels[0]) matchWinTeam = 1;
      else matchWinTeam = winTeam;
    }
  }

  state.activeTeam = winTeam;
  state.teamLevelRanks = [P.LEVELS[state.teamLevels[0]], P.LEVELS[state.teamLevels[1]]];
  state.lastFinishOrder = order;
  state.currentTurnDeadline = null;

  state.roundResult = {
    round: state.currentRound,
    winningTeam: winTeam,
    delta: delta,
    finishOrder: order,
    prevLevel: prevLevel,
    newLevel: state.teamLevels[winTeam],
    teamLevels: state.teamLevels.slice(),
    teamLevelRanks: state.teamLevelRanks.slice(),
    remaining: state.hands.map(function (h) { return h.map(copyCard); }),
  };

  state.roundHistory.push({
    round: state.currentRound,
    winningTeam: winTeam,
    delta: delta,
    finishOrder: order,
    teamLevels: state.teamLevels.slice(),
    teamLevelRanks: state.teamLevelRanks.slice(),
  });

  if (matchOver) {
    state.phase = 'matchEnd';
    state.roundEndDeadline = null;
    state.continueReady = [];
    state.winner = matchWinTeam === 0 ? -2 : -3;
    state.winners = matchWinTeam === 0 ? [0, 2] : [1, 3];
  } else {
    state.phase = 'roundEnd';
    state.continueReady = [false, false, false, false];
    state.roundEndDeadline = Date.now() + ROUND_END_MS;
  }
}

function finalizeTributeIfReady(state) {
  if (!Array.isArray(state.pendingTribute)) return;
  if (!state.pendingTribute.every(function (t) { return !!t.back; })) return;
  const lv = state.levelRank;
  const completed = [];
  for (let i = 0; i < state.pendingTribute.length; i++) {
    const t = state.pendingTribute[i];
    state.hands[t.from].push(copyCard(t.back));
    P.sortCards(state.hands[t.from], lv, false);
    completed.push({
      from: t.from,
      to: t.to,
      card: copyCard(t.card),
      back: copyCard(t.back),
    });
  }
  state.lastTribute = completed;
  state.pendingTribute = null;
  state.phase = 'playing';
  state.currentPlayer = state.tributeLeader >= 0 ? state.tributeLeader : 0;
  setTurnTimer(state);
}

exports.timeoutMove = function (state, playerIndex) {
  if (!state) return { cards: [] };
  if (state.phase === 'roundEnd') return { action: 'next_round' };
  const idx = playerIndex !== undefined ? playerIndex : state.currentPlayer;
  const hand = (state.hands && state.hands[idx]) || [];
  if (state.phase === 'returnTribute') {
    if (!hand.length) return {};
    const c = lowestReturnCard(hand, state.levelRank);
    return { returnCard: c.id };
  }
  if (state.phase === 'playing') {
    if (isLeading(state, idx)) {
      if (!hand.length) return { cards: [] };
      const sorted = P.sortCards(hand.slice(), state.levelRank, false);
      return { cards: [sorted[0].id] };
    }
    return { cards: [] };
  }
  return { cards: [] };
};

exports.botFallback = function (state, idx) {
  return exports.timeoutMove(state, idx);
};

exports.handleMove = function (data, state, playerIndex) {
  data = data || {};
  if (state.winner !== null && state.winner !== undefined) return 'g_game_over';

  if (state.phase === 'roundEnd') {
    if (data.action === 'next_round') {
      if (!Array.isArray(state.continueReady) || state.continueReady.length !== 4) {
        state.continueReady = [false, false, false, false];
      }
      if (playerIndex >= 0 && playerIndex < 4) {
        state.continueReady[playerIndex] = true;
      }
      if (allContinueReady(state)) {
        state.currentRound += 1;
        startRound(state, false);
      }
      return null;
    }
    return 'gd_click_next_round';
  }

  // Late next_round click after round already advanced
  if (data.action === 'next_round') return null;

  if (state.phase === 'returnTribute') {
    if (!Array.isArray(state.pendingTribute)) return 'g_invalid_action';
    const entry = state.pendingTribute.find(function (t) { return t.to === playerIndex && !t.back; });
    if (!entry) {
      const doneEntry = state.pendingTribute.find(function (t) { return t.to === playerIndex && !!t.back; });
      return doneEntry ? 'gd_already_returned' : 'g_not_your_turn';
    }
    const hand = state.hands[playerIndex] || [];
    const cardId = data.returnCard;
    if (typeof cardId !== 'string' || !cardId) return 'gd_invalid_return';
    const card = hand.find(function (c) { return c && c.id === cardId; });
    if (!card) return 'gd_card_not_in_hand';

    const hasAllowed = hand.some(function (c) { return P.isNaturalReturnAllowed(c); });
    if (hasAllowed && !P.isNaturalReturnAllowed(card)) return 'gd_return_too_high';

    removeCardById(hand, cardId);
    entry.back = copyCard(card);
    finalizeTributeIfReady(state);
    return null;
  }

  if (state.phase !== 'playing') return 'g_invalid_action';
  if (playerIndex !== state.currentPlayer) return 'g_not_your_turn';

  // {pass:true} is a plain pass; any other shape without a cards array is refused
  // ({} must not mean anything: humans and MCP clients can send it).
  const ids = Array.isArray(data.cards) ? data.cards : (data.pass === true ? [] : null);
  if (!ids) return 'gd_invalid_format';

  const hand = state.hands[playerIndex] || [];
  const leading = isLeading(state, playerIndex);

  // ---- Pass ----
  if (ids.length === 0) {
    if (leading) return 'gd_must_lead';
    state.passed[playerIndex] = true;
    state.seatPlays[playerIndex] = { pass: true };

    const lastP = state.lastPlay.player;
    const next = nextActivePlayer(state, playerIndex);
    if (state.hands[lastP] && state.hands[lastP].length > 0) {
      if (next === lastP) {
        clearTrick(state);
        state.currentPlayer = lastP;
      } else {
        state.currentPlayer = next;
      }
    } else {
      // lastP already finished: check if all active players have passed -> 接风 to partner(lastP)
      let allActivePassed = true;
      for (let i = 0; i < 4; i++) {
        if (state.hands[i] && state.hands[i].length > 0 && !state.passed[i]) {
          allActivePassed = false;
          break;
        }
      }
      if (allActivePassed) {
        clearTrick(state);
        state.currentPlayer = partnerOf(lastP);
      } else {
        state.currentPlayer = next;
      }
    }
    setTurnTimer(state);
    return null;
  }

  // ---- Play ----
  if (ids.length > hand.length) return 'gd_card_not_in_hand';
  const cards = [];
  const used = {};
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (typeof id !== 'string' || used[id]) return 'gd_card_not_in_hand';
    const card = hand.find(function (c) { return c && c.id === id; });
    if (!card) return 'gd_card_not_in_hand';
    used[id] = true;
    cards.push(card);
  }

  const tablePlay = leading ? null : state.lastPlay.play;
  const play = P.resolvePlay(cards, state.levelRank, tablePlay, data.as || null);
  if (!play) {
    // Give a specific error if cards form a valid pattern that just doesn't beat the table
    if (!leading && P.detectAll(cards, state.levelRank).length > 0) return 'gd_doesnt_beat';
    return 'gd_invalid_play';
  }

  // Starting a fresh trick clears prior seatPlays from the previous trick
  if (leading) {
    state.seatPlays = [null, null, null, null];
  }

  state.hands[playerIndex] = hand.filter(function (c) { return !used[c.id]; });
  const playedCards = P.sortCards(cards.map(copyCard), state.levelRank, false);
  state.lastPlay = { player: playerIndex, cards: playedCards, play: play };
  state.lastPlayPlayer = playerIndex;
  state.passed = [false, false, false, false];
  state.seatPlays[playerIndex] = { cards: playedCards, play: play };
  if (!Array.isArray(state.seenCards)) state.seenCards = [];
  for (let i = 0; i < playedCards.length; i++) state.seenCards.push(playedCards[i].id);

  if (state.hands[playerIndex].length === 0) {
    state.finishedOrder.push(playerIndex);
    const partner = partnerOf(playerIndex);
    if (state.hands[partner].length === 0) {
      endRound(state, playerIndex);
      return null;
    }
  }

  state.currentPlayer = nextActivePlayer(state, playerIndex);
  setTurnTimer(state);
  return null;
};

exports.getPendingActors = function (state) {
  if (!state || (state.winner !== null && state.winner !== undefined)) return [];
  if (state.phase === 'playing' && state.currentPlayer >= 0) return [state.currentPlayer];
  if (state.phase === 'returnTribute' && Array.isArray(state.pendingTribute)) {
    const actors = [];
    for (let i = 0; i < state.pendingTribute.length; i++) {
      const t = state.pendingTribute[i];
      if (!t.back) actors.push(t.to);
    }
    return actors;
  }
  if (state.phase === 'roundEnd') {
    const actors = [];
    for (let i = 0; i < 4; i++) {
      if (!(state.continueReady && state.continueReady[i]) && !isBotSeat(state, i)) {
        actors.push(i);
      }
    }
    return actors;
  }
  return [];
};

exports.getCurrentActor = function (state) {
  if (!state || (state.winner !== null && state.winner !== undefined)) return -1;
  if (state.phase === 'playing') return state.currentPlayer;
  if (state.phase === 'returnTribute' && Array.isArray(state.pendingTribute)) {
    const first = state.pendingTribute.find(function (t) { return !t.back; });
    return first ? first.to : -1;
  }
  return -1;
};

exports.setCurrentActor = function (state, idx) {
  state.currentPlayer = idx;
};

exports.getPhaseDeadline = function (state) {
  if (!state || (state.winner !== null && state.winner !== undefined)) return 0;
  if (state.phase === 'roundEnd') return state.roundEndDeadline || 0;
  if (state.phase === 'playing' || state.phase === 'returnTribute') {
    if (!state.turnTime || state.turnTime <= 0) return 0;
    return state.currentTurnDeadline || 0;
  }
  return 0;
};

exports.onTimeout = function (state) {
  if (!state || (state.winner !== null && state.winner !== undefined)) return null;
  if (state.phase === 'roundEnd') {
    state.currentRound += 1;
    startRound(state, false);
    return null;
  }
  if (state.phase === 'returnTribute' && Array.isArray(state.pendingTribute)) {
    const pending = exports.getPendingActors(state);
    for (let i = 0; i < pending.length; i++) {
      const seat = pending[i];
      exports.handleMove(exports.timeoutMove(state, seat), state, seat);
    }
    return null;
  }
  if (state.phase === 'playing') {
    return exports.handleMove(exports.timeoutMove(state, state.currentPlayer), state, state.currentPlayer);
  }
  return null;
};

exports.playerView = function (state, playerIndex) {
  if (!state) return state;
  const view = Object.assign({}, maskView(state, playerIndex));
  if (view !== state && Array.isArray(state.pendingTribute)) {
    view.pendingTribute = state.pendingTribute.map(function (t) {
      return {
        from: t.from,
        to: t.to,
        card: (playerIndex === t.from || playerIndex === t.to) ? copyCard(t.card) : null,
        back: playerIndex === t.to ? copyCard(t.back) : null,
      };
    });
  }
  if (state.currentTurnDeadline && (state.phase === 'playing' || state.phase === 'returnTribute')) {
    view.turnMsLeft = Math.max(0, state.currentTurnDeadline - Date.now());
  }
  if (state.roundEndDeadline && state.phase === 'roundEnd') {
    view.roundEndMsLeft = Math.max(0, state.roundEndDeadline - Date.now());
  }
  view.continueReady = Array.isArray(state.continueReady) ? state.continueReady.slice() : [];
  return view;
};

exports.LEVELS = P.LEVELS;
exports.teamOf = teamOf;
exports.partnerOf = partnerOf;
exports.detect = P.detect;
exports.canBeat = P.canBeat;
exports.HAND_SIZE = HAND_SIZE;
