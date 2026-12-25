'use strict';
// Some games send a bespoke per-seat view; rebuild the shape their bot reads, with hidden cards left unknown.
// The bot only ever sees what this seat can see, so suggestions never peek at hidden info.
function toBotState(game, v, me) {
  const s = Object.assign({}, v);
  const unknown = (n) => new Array(Math.min(Math.max(0, n | 0), 200)).fill(null);
  if (game === 'hearts' && Array.isArray(v.handSizes)) {
    s.hands = v.handSizes.map((n, i) => (i === me ? v.myHand || [] : unknown(n)));
    s.passSubmissions = v.myPassCards ? { [me]: v.myPassCards } : {};
  } else if (game === 'texas' && Array.isArray(v.opponentHoleCounts)) {
    s.hands = v.opponentHoleCounts.map((n, i) => (i === me ? v.holeCards || [] : unknown(n)));
  } else if (game === 'battleship' && v.myShips) {
    s.ships = []; s.shots = [];
    s.ships[me] = v.myShips; s.ships[1 - me] = [];
    s.shots[me] = v.myShots || []; s.shots[1 - me] = [];
  } else if (game === '2048' && v.board) {
    s.boards = []; s.boards[me] = v.board;
  } else if (game === 'oldmaid' && Array.isArray(v.hands)) {
    s.hands = v.hands.map((h, i) => (i === me || !Array.isArray(h) ? h : h.map(() => ({ id: '?', rank: '?' }))));
  }
  return s;
}

module.exports = { toBotState };
