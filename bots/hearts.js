// bots/hearts.js — AI for Hearts (红心大战)
// Easy: random legal play; Normal: avoid winning tricks with hearts, dump QS; Hard: track QoS position, shoot-the-moon detection

const { botName } = require('./lib/bot-name');
const { getDifficulty, isNightmare } = require('./lib/difficulty');
const { sampleSearch, dealInto } = require('./lib/sample-search');

exports.name = 'hearts';
exports.nightmare = true;

var SUITS = ['s', 'h', 'c', 'd'];
var RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

function rankVal(rank) { return RANKS.indexOf(rank); }

const hearts = require('../games/hearts');
const cardPoints = hearts.cardPoints;

function canPlayCard(card, state, playerIndex) {
  return hearts.canPlayCard(card, state, playerIndex, state.trickCount === 0);
}

function getLegalMoves(state, playerIndex) {
  var hand = state.hands[playerIndex];
  if (!hand) return [];
  return hand.filter(function(c) {
    return canPlayCard(c, state, playerIndex);
  });
}

function choosePassCards(hand) {
  // Pass 3 highest cards (simple strategy)
  var sorted = hand.slice().sort(function(a, b) {
    return rankVal(b.rank) - rankVal(a.rank);
  });
  // Prefer passing QS, high hearts, and high spades
  sorted.sort(function(a, b) {
    var pa = cardPoints(a), pb = cardPoints(b);
    if (pa !== pb) return pb - pa;
    return rankVal(b.rank) - rankVal(a.rank);
  });
  return sorted.slice(0, 3).map(function(c) { return c.id; });
}

function choosePlayEasy(state, playerIndex) {
  var moves = getLegalMoves(state, playerIndex);
  if (moves.length === 0) return { card: state.hands[playerIndex][0].id };
  // Random
  var m = moves[Math.floor(Math.random() * moves.length)];
  return { card: m.id };
}

function choosePlayNormal(state, playerIndex) {
  var moves = getLegalMoves(state, playerIndex);
  if (moves.length === 0) return { card: state.hands[playerIndex][0].id };
  var hand = state.hands[playerIndex];
  var trick = state.currentTrick;

  if (trick.length === 0) {
    // Leading: play lowest non-point card
    var safeMoves = moves.filter(function(c) { return cardPoints(c) === 0; });
    var pool = safeMoves.length > 0 ? safeMoves : moves;
    pool.sort(function(a, b) { return rankVal(a.rank) - rankVal(b.rank); });
    return { card: pool[0].id };
  }

  // Following: try to avoid winning with points
  var leadSuit = trick[0].card.suit;
  var leadCards = moves.filter(function(c) { return c.suit === leadSuit; });
  if (leadCards.length > 0) {
    // If we must follow suit, play lowest possible that won't win
    var leadWinner = trick[0];
    for (var i = 1; i < trick.length; i++) {
      if (trick[i].card.suit === leadSuit && rankVal(trick[i].card.rank) > rankVal(leadWinner.card.rank)) {
        leadWinner = trick[i];
      }
    }
    // Find cards lower than current winner
    var safe = leadCards.filter(function(c) {
      return rankVal(c.rank) < rankVal(leadWinner.card.rank);
    });
    if (safe.length > 0) {
      safe.sort(function(a, b) { return rankVal(b.rank) - rankVal(a.rank); }); // play highest safe
      return { card: safe[0].id };
    }
    // All following cards would win — play lowest
    leadCards.sort(function(a, b) { return rankVal(a.rank) - rankVal(b.rank); });
    return { card: leadCards[0].id };
  }

  // Can't follow suit: dump high-point cards
  var pointCards = moves.filter(function(c) { return cardPoints(c) > 0; });
  if (pointCards.length > 0) {
    pointCards.sort(function(a, b) { return cardPoints(b) - cardPoints(a); });
    return { card: pointCards[0].id };
  }
  // No point cards: dump highest
  moves.sort(function(a, b) { return rankVal(b.rank) - rankVal(a.rank); });
  return { card: moves[0].id };
}

// hard tier: card counting. `played` holds every card seen in completed or running tricks this round.
// state.lastTrick outlives the deal (the table still shows how the last hand ended): only a trick of this hand counts.
function lastTrickOf(state) {
  return state.phase === 'playing' && state.trickCount > 0 && Array.isArray(state.lastTrick) ? state.lastTrick : [];
}

function observeTricks(mem, state, syncSeen) {
  if (syncSeen && Array.isArray(state.seenCards)) {
    mem.played = new Set(state.seenCards);
    mem.trickCount = state.trickCount || 0;
    lastTrickOf(state).forEach(function(e) { if (e && e.card) mem.played.add(e.card.id); });
    (state.currentTrick || []).forEach(function(e) { if (e && e.card) mem.played.add(e.card.id); });
    return;
  }
  if (state.phase === 'passing' || (mem.trickCount > state.trickCount)) mem.played = new Set();
  mem.trickCount = state.trickCount;
  lastTrickOf(state).forEach(function(e) { mem.played.add(e.card.id); });
  (state.currentTrick || []).forEach(function(e) { mem.played.add(e.card.id); });
}

function trickWinnerEntry(trick) {
  var lead = trick[0].card.suit;
  var best = trick[0];
  for (var i = 1; i < trick.length; i++) {
    if (trick[i].card.suit === lead && rankVal(trick[i].card.rank) > rankVal(best.card.rank)) best = trick[i];
  }
  return best;
}

// unseen cards of `suit` ranked above/below `rv` (not in my hand, not yet played)
function unseenCount(mem, hand, suit, rv, above) {
  var n = 0;
  for (var r = 0; r < RANKS.length; r++) {
    if (above ? r <= rv : r >= rv) continue;
    var id = RANKS[r] + suit;
    if (mem.played.has(id) || hand.some(function(c) { return c.id === id; })) continue;
    n++;
  }
  return n;
}

function choosePlayHard(state, playerIndex, mem, syncSeen) {
  var moves = getLegalMoves(state, playerIndex);
  var hand = state.hands[playerIndex];
  if (moves.length === 0) return { card: hand[0].id };
  observeTricks(mem, state, syncSeen);
  var trick = state.currentTrick;
  var roundScores = state.roundScores;
  var totalPoints = roundScores.reduce(function(a, b) { return a + b; }, 0);
  var shooting = roundScores[playerIndex] >= 14 && totalPoints === roundScores[playerIndex];
  var qsSeen = mem.played.has('Qs') || hand.some(function(c) { return c.id === 'Qs'; });
  var best = null;
  var bestScore = Infinity;

  var leadSuit = trick.length ? trick[0].card.suit : null;
  var winnerEntry = trick.length ? trickWinnerEntry(trick) : null;
  var trickPts = trick.reduce(function(a, e) { return a + cardPoints(e.card); }, 0);
  var follows = leadSuit && moves.some(function(c) { return c.suit === leadSuit; });

  moves.forEach(function(c) {
    var rv = rankVal(c.rank);
    var score = 0;
    if (!trick.length) {
      // leading: low cards in suits where plenty of higher cards are still out
      var higher = unseenCount(mem, hand, c.suit, rv, true);
      var lower = unseenCount(mem, hand, c.suit, rv, false);
      score = rv * 1.2 - Math.min(higher, 6) * 1.5 + (c.suit === 'h' ? 14 : 0);
      if (c.id === 'Qs') score += 80;
      if (c.suit === 's' && !qsSeen && (c.rank === 'A' || c.rank === 'K')) score += 25;
      if (c.suit === 's' && !qsSeen && rv < 10 && !hand.some(function(h) { return h.id === 'Qs'; })) score -= 6; // draw the queen out
      if (higher === 0 && cardPoints(c) === 0) score += lower > 0 ? 0 : 3; // top card of an exhausted suit: free lead, but wasteful
      if (shooting) score = -rv - (c.suit === 'h' ? 20 : 0);
    } else if (follows) {
      var wins = c.suit === leadSuit && rv > rankVal(winnerEntry.card.rank);
      var lastToPlay = trick.length === 3;
      if (wins) {
        var higherOut = unseenCount(mem, hand, leadSuit, rv, true);
        var pTake = lastToPlay ? 1 : (higherOut === 0 ? 1 : 0.55);
        var future = lastToPlay ? 0 : (leadSuit === 'h' ? 1.5 : 0.6) * (3 - trick.length);
        score = (trickPts + future) * 10 * pTake - rv * 0.3;
        if (c.id === 'Qs') score += 130;
        if (shooting) score = -50 + rv * 0.1;
      } else {
        score = -rv; // duck with the highest card that stays under the winner
        if (c.id === 'Qs') score = -200; // dump the queen on someone else's trick
      }
    } else {
      // void: dump the most dangerous card
      score = -(cardPoints(c) * 12) - rv * 0.8;
      if (c.id === 'Qs') score = -400;
      if (c.suit === 'h' && winnerEntry && winnerEntry.player === playerIndex) score += 20; // never hand myself hearts
      if (shooting) score = rv;
    }
    if (score < bestScore) { bestScore = score; best = c; }
  });
  return { card: best.id };
}

function scorePassCards(hand) {
  var counts = { s: 0, h: 0, c: 0, d: 0 };
  hand.forEach(function(c) { counts[c.suit]++; });
  var lowSpades = hand.filter(function(c) { return c.suit === 's' && rankVal(c.rank) < 10; }).length;
  var guarded = hand.some(function(c) { return c.id === 'Qs'; }) && lowSpades >= 4;
  var scored = hand.map(function(c) {
    var rv = rankVal(c.rank);
    var s = rv;
    if (c.id === 'Qs') s += guarded ? -20 : 100;
    else if (c.suit === 's' && rv >= 11 && !guarded) s += 30;
    else if (c.suit === 'h') s += rv >= 8 ? 35 : 6;
    if ((c.suit === 'c' || c.suit === 'd') && counts[c.suit] <= 3) s += 14 - counts[c.suit] * 3; // aim for a void
    return { c: c, s: s };
  });
  scored.sort(function(a, b) { return b.s - a.s; });
  return scored;
}

// hard: pass the queen of spades (unless well guarded), top spades, high hearts, and thin short side suits
function choosePassHard(hand) {
  return scorePassCards(hand).slice(0, 3).map(function(x) { return x.c.id; });
}

function createFullDeck() {
  var deck = [];
  for (var s = 0; s < SUITS.length; s++) {
    for (var r = 0; r < RANKS.length; r++) {
      deck.push({ rank: RANKS[r], suit: SUITS[s], id: RANKS[r] + SUITS[s] });
    }
  }
  return deck;
}

function copyCard(c) {
  return { rank: c.rank, suit: c.suit, id: c.id };
}

function sortHand(hand) {
  return hand.sort(function(a, b) {
    var sv = SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);
    return sv !== 0 ? sv : rankVal(a.rank) - rankVal(b.rank);
  });
}

function getPassTarget(from, direction) {
  if (direction === 'none') return -1;
  if (direction === 'left') return (from + 1) % 4;
  if (direction === 'right') return (from + 3) % 4;
  if (from === 0) return 2;
  if (from === 2) return 0;
  if (from === 1) return 3;
  return 1;
}

function passCandidates(hand, hardIds) {
  if (!Array.isArray(hand) || hand.length < 3) return [{ cards: hardIds }];
  var scored = scorePassCards(hand);
  var out = [{ cards: hardIds }];
  var seen = new Set([hardIds.slice().sort().join(',')]);
  function addTriple(ids) {
    if (out.length >= 13 || ids.length !== 3) return;
    var key = ids.slice().sort().join(',');
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ cards: ids });
  }

  // Voiding a short suit
  for (var si = 0; si < SUITS.length; si++) {
    var suit = SUITS[si];
    if (suit === 'h') continue;
    var ofSuit = scored.filter(function(x) { return x.c.suit === suit; });
    if (ofSuit.length === 3) addTriple(ofSuit.map(function(x) { return x.c.id; }));
  }

  // Combinations from the top 6 pass candidates, ordered by combined score
  var topN = Math.min(6, scored.length);
  var combos = [];
  for (var i = 0; i < topN; i++) {
    for (var j = i + 1; j < topN; j++) {
      for (var k = j + 1; k < topN; k++) {
        combos.push({
          ids: [scored[i].c.id, scored[j].c.id, scored[k].c.id],
          sum: scored[i].s + scored[j].s + scored[k].s,
        });
      }
    }
  }
  combos.sort(function(a, b) { return b.sum - a.sum; });
  for (var c = 0; c < combos.length && out.length < 13; c++) addTriple(combos[c].ids);

  // Also keep a low-card triple (for moon-shooting / keeping high cards) if room remains
  if (out.length < 13 && scored.length >= 3) {
    var low = scored.slice(-3).map(function(x) { return x.c.id; });
    addTriple(low);
  }
  return out;
}

function dealWithVoids(pool, others, need, voidSets) {
  var total = pool.length;
  for (var attempt = 0; attempt < 30; attempt++) {
    var shuffled = pool.slice();
    for (var i = shuffled.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = tmp;
    }
    var rem = need.slice();
    var buckets = [[], [], []];
    var out = others.map(function() { return []; });
    for (var p = 0; p < total; p++) {
      var card = shuffled[p];
      var elig = 0;
      for (var s = 0; s < others.length; s++) {
        if (!voidSets[others[s]].has(card.suit)) elig++;
      }
      if (elig === 0) { buckets = null; break; }
      buckets[elig - 1].push(card);
    }
    if (!buckets) break;
    var ok = true;
    for (var b = 0; b < 3 && ok; b++) {
      for (var c = 0; c < buckets[b].length; c++) {
        var card2 = buckets[b][c];
        var wsum = 0;
        for (var s2 = 0; s2 < others.length; s2++) {
          if (rem[s2] > 0 && !voidSets[others[s2]].has(card2.suit)) wsum += rem[s2];
        }
        if (wsum <= 0) { ok = false; break; }
        var r = Math.random() * wsum;
        var chosen = -1;
        for (var s3 = 0; s3 < others.length; s3++) {
          if (rem[s3] > 0 && !voidSets[others[s3]].has(card2.suit)) {
            r -= rem[s3];
            if (r <= 0) { chosen = s3; break; }
          }
        }
        if (chosen < 0) { ok = false; break; }
        out[chosen].push(card2);
        rem[chosen]--;
      }
    }
    if (ok) return out;
  }
  return dealInto(pool, need);
}

function buildWorldFactory(state, me, mem) {
  if (!Array.isArray(state.hands) || state.hands.length !== 4) return null;
  var myHand = state.hands[me];
  if (!Array.isArray(myHand) || myHand.some(function(c) { return !c; })) return null;

  var deck = createFullDeck();
  var deckMap = new Map(deck.map(function(c) { return [c.id, c]; }));
  var isPassing = state.phase === 'passing';

  var seenSet = new Set();
  if (!isPassing) {
    if (!Array.isArray(state.seenCards)) return null;
    for (var i = 0; i < state.seenCards.length; i++) {
      var id = state.seenCards[i];
      if (typeof id !== 'string' || !deckMap.has(id) || seenSet.has(id)) return null;
      seenSet.add(id);
    }
  }

  var mySet = new Set();
  for (var m = 0; m < myHand.length; m++) {
    var mc = myHand[m];
    if (!mc || !deckMap.has(mc.id) || seenSet.has(mc.id) || mySet.has(mc.id)) return null;
    mySet.add(mc.id);
  }

  var others = [0, 1, 2, 3].filter(function(s) { return s !== me; });
  var otherLenSum = 0;
  for (var o = 0; o < others.length; o++) {
    if (!Array.isArray(state.hands[others[o]])) return null;
    otherLenSum += state.hands[others[o]].length;
  }
  var unknown = deck.filter(function(c) { return !seenSet.has(c.id) && !mySet.has(c.id); });
  if (unknown.length !== otherLenSum) return null;

  var voidSets = [new Set(), new Set(), new Set(), new Set()];
  if (!isPassing) {
    if (Array.isArray(state.voids)) {
      for (var vs = 0; vs < 4; vs++) {
        if (Array.isArray(state.voids[vs])) {
          for (var vi = 0; vi < state.voids[vs].length; vi++) voidSets[vs].add(state.voids[vs][vi]);
        }
      }
    }
    [lastTrickOf(state), state.currentTrick].forEach(function(trick) {
      if (!Array.isArray(trick) || trick.length < 2 || !trick[0] || !trick[0].card) return;
      var lead = trick[0].card.suit;
      for (var ti = 1; ti < trick.length; ti++) {
        var e = trick[ti];
        if (e && e.card && e.card.suit !== lead && e.player >= 0 && e.player < 4) {
          voidSets[e.player].add(lead);
        }
      }
    });
  }

  // Fixed cards from passed cards remembered for this hand (or visible in state)
  var fixedBySeat = [[], [], [], []];
  var fixedIds = new Set();
  if (!isPassing && state.passDirection && state.passDirection !== 'none') {
    var targetSeat = getPassTarget(me, state.passDirection);
    var passedList = null;
    var statePassed = state.myPassCards || (state.passSubmissions && state.passSubmissions[me]);
    if (Array.isArray(statePassed) && statePassed.length === 3) {
      passedList = statePassed;
    } else if (
      mem && mem.passedRound === (state.round || 1) &&
      mem.passedDir === state.passDirection &&
      mem.passedTo === targetSeat &&
      Array.isArray(mem.passedCards) && mem.passedCards.length === 3 &&
      Array.isArray(mem.keptCards) &&
      mem.keptCards.every(function(kid) { return mySet.has(kid) || seenSet.has(kid); }) &&
      mem.passedCards.every(function(pid) { return !mySet.has(pid); })
    ) {
      passedList = mem.passedCards;
    }
    if (passedList && targetSeat >= 0 && targetSeat !== me) {
      for (var pi = 0; pi < passedList.length; pi++) {
        var pid = passedList[pi];
        if (deckMap.has(pid) && !seenSet.has(pid) && !mySet.has(pid) && !fixedIds.has(pid)) {
          var cardObj = deckMap.get(pid);
          if (!voidSets[targetSeat].has(cardObj.suit) &&
              fixedBySeat[targetSeat].length < state.hands[targetSeat].length) {
            fixedIds.add(pid);
            fixedBySeat[targetSeat].push(cardObj);
          }
        }
      }
    }
  }

  var need = others.map(function(s) { return state.hands[s].length - fixedBySeat[s].length; });
  if (need.some(function(x) { return x < 0; })) return null;
  var pool = unknown.filter(function(c) { return !fixedIds.has(c.id); });

  var template = {};
  var skipKeys = new Set(['hands', 'passSubmissions', 'myPassCards', 'passSubmitted', 'myHand', 'handSizes']);
  for (var k of Object.keys(state)) {
    if (!skipKeys.has(k)) template[k] = state[k];
  }
  var hardOpts = Object.assign({}, state._options || {}, { difficulty: 'hard' });
  delete hardOpts.botMs;

  return function deal() {
    var dealt = isPassing ? dealInto(pool, need) : dealWithVoids(pool, others, need, voidSets);
    var world = structuredClone(template);
    world._options = Object.assign({}, hardOpts);
    if ('botMs' in world) delete world.botMs;
    world.passSubmissions = {};
    if (isPassing) {
      world.seenCards = [];
      world.voids = [[], [], [], []];
    }
    world.hands = [[], [], [], []];
    world.hands[me] = sortHand(myHand.map(copyCard));
    for (var idx = 0; idx < others.length; idx++) {
      var seat = others[idx];
      world.hands[seat] = sortHand(fixedBySeat[seat].concat(dealt[idx]).map(copyCard));
    }
    return world;
  };
}

function nightmareMove(state, playerIndex, mem, worldBots) {
  var isPassing = state.phase === 'passing';
  var hardChoice = isPassing
    ? { cards: choosePassHard(state.hands[playerIndex]) }
    : choosePlayHard(state, playerIndex, mem, true);

  if (isPassing && state.passDirection === 'none') return hardChoice;

  var moves;
  if (isPassing) {
    moves = passCandidates(state.hands[playerIndex], hardChoice.cards);
  } else {
    var legal = getLegalMoves(state, playerIndex);
    moves = [hardChoice];
    for (var i = 0; i < legal.length; i++) {
      if (legal[i].id !== hardChoice.card) moves.push({ card: legal[i].id });
    }
  }

  if (moves.length <= 1) return moves[0] || hardChoice;

  var deal = buildWorldFactory(state, playerIndex, mem);
  if (!deal) return hardChoice;

  var startRound = state.round || 1;
  var startScores = (state.scores || [0, 0, 0, 0]).slice();
  var done = function(w) {
    return w.phase === 'over' ||
      (w.winner !== null && w.winner !== undefined) ||
      (w.round || 1) !== startRound;
  };
  var reward = function(w) {
    var myPts = ((w.scores && w.scores[playerIndex]) || 0) - (startScores[playerIndex] || 0);
    var othersPts = 0;
    for (var s = 0; s < 4; s++) {
      if (s !== playerIndex) othersPts += ((w.scores && w.scores[s]) || 0) - (startScores[s] || 0);
    }
    return (-myPts + othersPts / 3) / 26;
  };

  var res = sampleSearch({
    game: hearts,
    bots: worldBots,
    me: playerIndex,
    moves: moves,
    deal: deal,
    done: done,
    reward: reward,
    budgetMs: (state._options && state._options.botMs) || 350,
  });
  return res.move || hardChoice;
}

exports.createBot = function(playerIndex, isWorldBot) {
  var mem = { played: new Set(), trickCount: 0 };
  var worldBots = null;
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex: playerIndex,
    getMove: function(state) {
      if (state.phase === 'over' || (state.winner !== null && state.winner !== undefined)) {
        return { card: null };
      }

      if (isNightmare(state)) {
        var handN = state.hands && state.hands[playerIndex];
        if (!Array.isArray(handN) || handN.length === 0 || handN.some(function(c) { return !c; })) {
          return state.phase === 'passing' ? { cards: [] } : { card: null };
        }
        if (!worldBots) {
          worldBots = [0, 1, 2, 3].map(function(i) { return exports.createBot(i, true); });
        }
        var chosen = nightmareMove(state, playerIndex, mem, worldBots);
        if (state.phase === 'passing' && state.passDirection !== 'none' && chosen && Array.isArray(chosen.cards)) {
          mem.passedRound = state.round || 1;
          mem.passedDir = state.passDirection;
          mem.passedTo = getPassTarget(playerIndex, state.passDirection);
          mem.passedCards = chosen.cards.slice();
          mem.keptCards = handN.filter(function(c) { return chosen.cards.indexOf(c.id) === -1; }).map(function(c) { return c.id; });
        }
        return chosen;
      }

      // Handle passing phase
      if (state.phase === 'passing') {
        var hand = state.hands[playerIndex];
        if (!hand) return { cards: [] };
        if (getDifficulty(state) === 'hard') return { cards: choosePassHard(hand) };
        return { cards: choosePassCards(hand) };
      }

      // Playing phase
      var diff = getDifficulty(state);
      if (diff === 'hard') return choosePlayHard(state, playerIndex, mem, !!isWorldBot);
      if (diff === 'normal') return choosePlayNormal(state, playerIndex);
      if (Math.random() < 0.5) return choosePlayNormal(state, playerIndex);
      return choosePlayEasy(state, playerIndex);
    }
  };
};
