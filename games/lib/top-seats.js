'use strict';
// The end of a game that is decided by points: everyone on the top score shares the win.
// Sets state.winners (all of them) and state.winner (the first of them, for code that needs one seat).
module.exports = function crownTop(state, scores) {
  const list = Array.isArray(scores) && scores.length ? scores.map((v) => v || 0) : [0];
  const top = Math.max(...list);
  state.winners = list.reduce((seats, v, i) => (v === top ? seats.concat(i) : seats), []);
  state.winner = state.winners[0];
};
