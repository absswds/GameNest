// Simple bot for Charades (你比我猜) so sim-full-games.js and smoke tests can run end-to-end.

exports.name = 'charades';
// Plays for the simulations only (the lobby offers no AI for this game): never a stand-in for a person.
exports.simOnly = true;

exports.createBot = (playerIndex) => ({
  name: 'Bot',
  playerIndex,
  getMove(state) {
    if (!state || state.winner !== null || state.phase === 'over' || state.phase === 'waiting') {
      return {};
    }
    if (state.phase === 'ready') {
      return { type: 'start' };
    }
    if (state.phase === 'play') {
      const n = typeof state.wordIndex === 'number' ? state.wordIndex : 0;
      if (state.holdMode === 'forehead') {
        const type = Math.random() < 0.78 ? 'correct' : 'skip';
        return { type, n };
      }
      if (Math.random() < 0.78) {
        const total = Math.max(2, state.playerCount || 2);
        const lead = Number.isInteger(state.lead) ? state.lead : 0;
        const others = [];
        for (let i = 0; i < total; i++) {
          if (i !== lead) others.push(i);
        }
        const by = others[Math.floor(Math.random() * others.length)];
        return { type: 'correct', n, by };
      }
      return { type: 'skip', n };
    }
    if (state.phase === 'review') {
      return { type: 'next' };
    }
    return {};
  },
});
