'use strict';
// Simulated player for the Suika Battle tests (supports item battle mode).
// Not in bots/: real game physics run in each client browser, so a server bot could only sit there and win.
const { getDifficulty } = require('../bots/lib/difficulty');

function isItemsOn(state) {
  const v = state && state._options && state._options.suikaItems;
  return (v === true || v === 'true') && (state._playerCount || 0) >= 2;
}

function pickFruitType(merges, diff) {
  // Bias toward small/medium merges early, with occasional big fruits (>= 6) to earn items.
  const r = Math.random();
  const bigChance = diff === 'hard' ? 0.35 : diff === 'easy' ? 0.18 : 0.26;
  if (merges >= 3 && r < bigChance) {
    return 6 + Math.floor(Math.random() * 5); // 6..10
  }
  return Math.min(5, Math.floor(Math.random() * 6));
}

function chooseTarget(state, playerIndex, diff) {
  const n = state._playerCount || (Array.isArray(state.eliminated) ? state.eliminated.length : 0);
  const aliveOpps = [];
  for (let i = 0; i < n; i++) {
    if (i !== playerIndex && (!state.eliminated || !state.eliminated[i])) aliveOpps.push(i);
  }
  if (!aliveOpps.length) return -1;
  if (aliveOpps.length === 1 || diff === 'easy') {
    return aliveOpps[Math.floor(Math.random() * aliveOpps.length)];
  }
  // Normal/hard target the leading surviving opponent
  const scores = Array.isArray(state.scores) ? state.scores : [];
  let best = aliveOpps[0];
  for (let i = 1; i < aliveOpps.length; i++) {
    const p = aliveOpps[i];
    if ((scores[p] || 0) > (scores[best] || 0)) best = p;
  }
  return best;
}

exports.createBot = (playerIndex) => ({
  getMove(state) {
    if (!state || state.phase !== 'playing') return { type: 'drop' };
    if (state.eliminated && state.eliminated[playerIndex]) return { type: 'drop' };

    const diff = getDifficulty(state);
    const drops = (state.drops && state.drops[playerIndex]) || 0;
    const merges = (state.merges && state.merges[playerIndex]) || 0;

    if (isItemsOn(state)) {
      const hand = Array.isArray(state.items) && Array.isArray(state.items[playerIndex])
        ? state.items[playerIndex]
        : [];
      if (hand.length > 0) {
        const useChance = hand.length >= 2 ? 1 : (diff === 'hard' ? 0.9 : diff === 'easy' ? 0.35 : 0.65);
        if (Math.random() < useChance) {
          const cleanIdx = hand.indexOf('clean');
          if (cleanIdx >= 0 && (hand.length >= 2 || drops >= 6 || diff === 'easy')) {
            return { type: 'use_item', itemIndex: cleanIdx };
          }
          const target = chooseTarget(state, playerIndex, diff);
          if (target >= 0) {
            const attackIdx = hand.findIndex((it) => it && it !== 'clean');
            if (attackIdx >= 0) {
              return { type: 'use_item', itemIndex: attackIdx, target };
            }
          }
        }
      }
    }

    const overflowStart = diff === 'hard' ? 50 : diff === 'easy' ? 28 : 38;
    const overflowCap = overflowStart + 25;
    if (drops >= overflowCap || (drops >= overflowStart && Math.random() < 0.08)) {
      return { type: 'gameover' };
    }

    if (merges < drops && Math.random() < 0.55) {
      return { type: 'merge', fruitType: pickFruitType(merges, diff) };
    }

    return { type: 'drop' };
  },
});
