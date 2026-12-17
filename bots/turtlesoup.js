// Simple bot for Mystery Soup (海龟汤) so sim-full-games.js and smoke tests can run end-to-end.

exports.name = 'turtlesoup';
// Plays for the simulations only (the lobby offers no AI for this game): never a stand-in for a person.
exports.simOnly = true;

const ANSWERS = ['yes', 'no', 'na', 'close'];

const QUESTIONS_ZH = [
  '这件事和动物有关吗？',
  '故事发生在室外吗？',
  '和某种职业习惯有关吗？',
  '涉及时间或季节变化吗？',
  '有人产生了误会吗？',
  '里面用到了特殊工具或道具吗？',
];

const QUESTIONS_EN = [
  'Is an animal involved?',
  'Did this happen outdoors?',
  'Is it related to a job habit?',
  'Does time or season matter here?',
  'Was there a misunderstanding?',
  'Is a special object or prop involved?',
];

exports.createBot = (playerIndex) => ({
  name: 'Bot',
  playerIndex,
  getMove(state, idx) {
    if (!state || state.winner !== null || state.phase === 'over' || state.phase === 'waiting') {
      return {};
    }
    const me = Number.isInteger(idx) ? idx : playerIndex;
    const host = Number.isInteger(state.host) ? state.host : 0;
    const isHost = me === host;
    const n = Math.max(2, Number(state.playerCount) || 2);

    if (state.phase === 'pick') {
      if (!isHost) return {};
      const choices = Array.isArray(state.choices)
        ? state.choices
        : (Array.isArray(state._choices) ? state._choices : []);
      const i = choices.length > 0 ? Math.floor(Math.random() * choices.length) : 0;
      return { type: 'pick', i };
    }

    if (state.phase === 'ask') {
      const feed = Array.isArray(state.feed) ? state.feed : [];
      if (isHost) {
        if (state.talkMode === 'chat') {
          const pendingQ = feed.find((item) => item && item.kind === 'q' && !item.a);
          // Two answers per key point, then credit one, so nonstop askers cannot stall the soup.
          const answered = feed.filter((item) => item && item.kind === 'q' && item.a).length;
          const ks = Array.isArray(state.keys) ? state.keys : (state.keysState || []);
          const found = ks.filter((k) => k && k.found).length;
          if (pendingQ && answered < (found + 1) * 2) {
            const a = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
            return { type: 'answer', q: pendingQ.id, a };
          }
        } else if (feed.length < 2 && Math.random() < 0.5) {
          const a = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
          return { type: 'answer', a };
        }

        const keysArr = Array.isArray(state.keys)
          ? state.keys
          : (Array.isArray(state.keysState) ? state.keysState : []);
        const unfound = [];
        for (let i = 0; i < keysArr.length; i++) {
          if (!keysArr[i] || !keysArr[i].found) unfound.push(i);
        }
        if (unfound.length > 0) {
          const k = unfound[Math.floor(Math.random() * unfound.length)];
          const candidates = [];
          for (let p = 0; p < n; p++) {
            if (p !== host) candidates.push(p);
          }
          const p = candidates[Math.floor(Math.random() * candidates.length)];
          return { type: 'found', k, p };
        }
        return { type: 'reveal' };
      }

      if (state.talkMode === 'chat') {
        const hasPending = feed.some((item) => item && item.kind === 'q' && item.p === me && !item.a);
        if (!hasPending) {
          const pool = state.lang === 'en' ? QUESTIONS_EN : QUESTIONS_ZH;
          const text = pool[Math.floor(Math.random() * pool.length)];
          return { type: 'ask', text };
        }
      }
      return {};
    }

    if (state.phase === 'reveal') {
      return { type: 'next' };
    }

    return {};
  },
});
