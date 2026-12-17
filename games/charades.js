// Charades (你比我猜) — 2-12 player offline party word-acting game.
// Phases: ready -> play -> review -> next lead's ready ... -> over.

const { getWords } = require('./lib/charades-words');

const TURN_TIMES = [60, 90, 120];
const ROUND_OPTIONS = [1, 2, 3];
const PACK_OPTIONS = ['mix', 'animal', 'food', 'action', 'job', 'life', 'place'];
const HOLD_OPTIONS = ['act', 'forehead'];
const TALK_OPTIONS = ['talk', 'mime'];

const READY_TIMEOUT_MS = 60000;
const REVIEW_TIMEOUT_MS = 45000;
const PREP_BUFFER_MS = 3000;

exports.name = 'charades';
exports.minPlayers = 2;
exports.maxPlayers = 12;
exports.TURN_TIMES = TURN_TIMES;
exports.ROUND_OPTIONS = ROUND_OPTIONS;
exports.PACK_OPTIONS = PACK_OPTIONS;
exports.HOLD_OPTIONS = HOLD_OPTIONS;
exports.TALK_OPTIONS = TALK_OPTIONS;
exports.READY_TIMEOUT_MS = READY_TIMEOUT_MS;
exports.REVIEW_TIMEOUT_MS = REVIEW_TIMEOUT_MS;
exports.PREP_BUFFER_MS = PREP_BUFFER_MS;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

function nextDeadline(state, targetMs) {
  let dl = targetMs;
  if (dl <= 0) dl = 1;
  if (dl === state.deadline) dl += 1;
  return dl;
}

function wordCharCount(word) {
  if (!word) return 0;
  return Array.from(String(word).replace(/\s+/g, '')).length;
}

function isValidSeat(seat, playerCount) {
  return typeof seat === 'number' && Number.isInteger(seat) && seat >= 0 && seat < playerCount;
}

function drawWord(state) {
  if (!Array.isArray(state._deck) || state._deckPos >= state._deck.length) {
    const pool = Array.isArray(state._fullPool) && state._fullPool.length
      ? state._fullPool
      : getWords(state.pack, state.lang);
    const reshuffled = shuffle(pool);
    if (reshuffled.length > 1 && reshuffled[0] === state._lastWord) {
      const tmp = reshuffled[0];
      reshuffled[0] = reshuffled[1];
      reshuffled[1] = tmp;
    }
    state._deck = reshuffled;
    state._deckPos = 0;
  }
  const word = state._deck[state._deckPos++];
  state._lastWord = word;
  return word;
}

function startPlayPhase(state) {
  const now = Date.now();
  state.phase = 'play';
  state.wordIndex = 0;
  state.turnWords = [];
  state.turnCorrect = 0;
  state._currentWord = drawWord(state);
  state.playStartedAt = now;
  state.deadline = nextDeadline(state, now + (state.turnTime || 90) * 1000 + PREP_BUFFER_MS);
}

function enterReviewPhase(state) {
  state.phase = 'review';
  state._currentWord = null;
  state.deadline = nextDeadline(state, Date.now() + REVIEW_TIMEOUT_MS);
}

function finishGame(state) {
  state.phase = 'over';
  state._currentWord = null;
  state.deadline = 0;
  const scores = Array.isArray(state.scores) ? state.scores : [];
  if (!scores.length) {
    state.winner = 0;
    state.winners = [0];
    return;
  }
  let maxScore = -Infinity;
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > maxScore) maxScore = scores[i];
  }
  const tied = [];
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] === maxScore) tied.push(i);
  }
  state.winner = tied[0];
  state.winners = tied;
}

function advanceTurnOrFinish(state) {
  const nextTurn = (state.turnIndex || 0) + 1;
  const n = state.playerCount || 2;
  const totalTurns = state.totalTurns || n * (state.totalRounds || 1);
  if (nextTurn >= totalTurns) {
    finishGame(state);
    return;
  }
  state.turnIndex = nextTurn;
  state.round = Math.floor(nextTurn / n) + 1;
  state.lead = nextTurn % n;
  state.currentPlayer = state.lead;
  state.phase = 'ready';
  state._currentWord = null;
  state.wordIndex = 0;
  state.turnWords = [];
  state.turnCorrect = 0;
  state.playStartedAt = 0;
  state.deadline = nextDeadline(state, Date.now() + READY_TIMEOUT_MS);
}

exports.createState = () => ({
  phase: 'waiting',
  playerCount: 0,
  turnTime: 90,
  totalRounds: 1,
  pack: 'mix',
  holdMode: 'act',
  talkMode: 'talk',
  lang: 'zh',
  round: 0,
  turnIndex: 0,
  totalTurns: 0,
  lead: 0,
  currentPlayer: 0,
  wordIndex: 0,
  turnWords: [],
  turnCorrect: 0,
  scores: [],
  playStartedAt: 0,
  deadline: 0,
  winner: null,
  winners: null,
});

exports.initGame = (state, playerCount) => {
  const n = Math.max(2, Math.min(12, Number(playerCount) || 2));
  const opts = state._options || {};

  const rawTime = Number(opts.turnTime);
  const turnTime = TURN_TIMES.includes(rawTime) ? rawTime : 90;

  const rawRounds = Number(opts.charadesRounds);
  const totalRounds = ROUND_OPTIONS.includes(rawRounds) ? rawRounds : 1;

  const pack = PACK_OPTIONS.includes(opts.charadesPack) ? opts.charadesPack : 'mix';
  const holdMode = HOLD_OPTIONS.includes(opts.charadesHold) ? opts.charadesHold : 'act';
  const talkMode = TALK_OPTIONS.includes(opts.charadesTalk) ? opts.charadesTalk : 'talk';
  const lang = state._lang === 'en' ? 'en' : 'zh';

  const pool = getWords(pack, lang);

  state.playerCount = n;
  state.turnTime = turnTime;
  state.totalRounds = totalRounds;
  state.pack = pack;
  state.holdMode = holdMode;
  state.talkMode = talkMode;
  state.lang = lang;
  state._fullPool = pool;
  state._deck = shuffle(pool);
  state._deckPos = 0;
  state._lastWord = null;
  state._currentWord = null;

  state.turnIndex = 0;
  state.totalTurns = n * totalRounds;
  state.round = 1;
  state.lead = 0;
  state.currentPlayer = 0;
  state.wordIndex = 0;
  state.turnWords = [];
  state.turnCorrect = 0;
  state.scores = Array(n).fill(0);
  state.playStartedAt = 0;
  state.phase = 'ready';
  state.deadline = nextDeadline(state, Date.now() + READY_TIMEOUT_MS);
  state.winner = null;
  state.winners = null;
};

exports.handleMove = (data, state, playerIndex) => {
  if (!state || state.winner !== null || state.phase === 'over') return 'g_game_over';
  if (!isValidSeat(playerIndex, state.playerCount)) {
    return 'chd_invalid_player';
  }
  if (!data || typeof data !== 'object') return 'chd_invalid_move';

  const t = data.type;
  const isLead = playerIndex === state.lead;
  const isForehead = state.holdMode === 'forehead';

  if (t === 'start') {
    if (state.phase !== 'ready') return 'chd_wrong_phase';
    if (!isLead) return 'chd_lead_only';
    startPlayPhase(state);
    return null;
  }

  if (t === 'correct' || t === 'skip') {
    if (state.phase !== 'play') return 'chd_wrong_phase';
    if (!isForehead && !isLead) return 'chd_lead_only';
    if (
      typeof data.n !== 'number' ||
      !Number.isInteger(data.n) ||
      data.n !== state.wordIndex
    ) {
      return 'chd_stale_word';
    }
    const isCorrect = t === 'correct';
    if (!isForehead) {
      if (isCorrect) {
        if (!isValidSeat(data.by, state.playerCount) || data.by === state.lead) {
          return 'chd_invalid_guesser';
        }
        state.turnWords.push({
          word: state._currentWord,
          result: 'correct',
          by: data.by,
        });
        state.turnCorrect = (state.turnCorrect || 0) + 1;
        state.scores[state.lead] = (state.scores[state.lead] || 0) + 1;
        state.scores[data.by] = (state.scores[data.by] || 0) + 1;
      } else {
        state.turnWords.push({
          word: state._currentWord,
          result: 'skip',
          by: null,
        });
      }
    } else {
      state.turnWords.push({
        word: state._currentWord,
        result: isCorrect ? 'correct' : 'skip',
        by: playerIndex,
      });
      if (isCorrect) {
        state.turnCorrect = (state.turnCorrect || 0) + 1;
        state.scores[state.lead] = (state.scores[state.lead] || 0) + 1;
      }
    }
    state.wordIndex = (state.wordIndex || 0) + 1;
    state._currentWord = drawWord(state);
    return null;
  }

  if (t === 'fix') {
    if (state.phase !== 'review') return 'chd_wrong_phase';
    if (isForehead) return 'chd_invalid_move';
    const i = data.i;
    if (!isValidSeat(i, state.turnWords.length)) {
      return 'chd_invalid_index';
    }
    const newBy = data.by;
    if (newBy !== null && (!isValidSeat(newBy, state.playerCount) || newBy === state.lead)) {
      return 'chd_invalid_guesser';
    }
    const entry = state.turnWords[i];
    const wasCorrect = entry.result === 'correct' && isValidSeat(entry.by, state.playerCount);
    const oldBy = wasCorrect ? entry.by : null;
    if (oldBy === newBy) return null;

    if (oldBy !== null && newBy === null) {
      entry.result = 'skip';
      entry.by = null;
      state.turnCorrect = Math.max(0, (state.turnCorrect || 0) - 1);
      state.scores[state.lead] = Math.max(0, (state.scores[state.lead] || 0) - 1);
      state.scores[oldBy] = Math.max(0, (state.scores[oldBy] || 0) - 1);
    } else if (oldBy === null && newBy !== null) {
      entry.result = 'correct';
      entry.by = newBy;
      state.turnCorrect = (state.turnCorrect || 0) + 1;
      state.scores[state.lead] = (state.scores[state.lead] || 0) + 1;
      state.scores[newBy] = (state.scores[newBy] || 0) + 1;
    } else if (oldBy !== null && newBy !== null) {
      entry.result = 'correct';
      entry.by = newBy;
      state.scores[oldBy] = Math.max(0, (state.scores[oldBy] || 0) - 1);
      state.scores[newBy] = (state.scores[newBy] || 0) + 1;
    }
    return null;
  }

  if (t === 'toggle') {
    if (state.phase !== 'review') return 'chd_wrong_phase';
    if (!isForehead) return 'chd_invalid_move';
    const i = data.i;
    if (!isValidSeat(i, state.turnWords.length)) {
      return 'chd_invalid_index';
    }
    const entry = state.turnWords[i];
    if (entry.result === 'correct') {
      entry.result = 'skip';
      state.turnCorrect = Math.max(0, (state.turnCorrect || 0) - 1);
      state.scores[state.lead] = Math.max(0, (state.scores[state.lead] || 0) - 1);
    } else {
      entry.result = 'correct';
      state.turnCorrect = (state.turnCorrect || 0) + 1;
      state.scores[state.lead] = (state.scores[state.lead] || 0) + 1;
    }
    return null;
  }

  if (t === 'next') {
    if (state.phase !== 'review') return 'chd_wrong_phase';
    if (!isLead) return 'chd_lead_only';
    advanceTurnOrFinish(state);
    return null;
  }

  return 'chd_invalid_move';
};

exports.getPhaseDeadline = (state) => {
  if (!state || state.winner !== null || state.phase === 'over' || state.phase === 'waiting') {
    return 0;
  }
  return state.deadline || 0;
};

exports.onTimeout = (state) => {
  if (!state || state.winner !== null || state.phase === 'over') return;
  if (state.phase === 'ready') {
    startPlayPhase(state);
  } else if (state.phase === 'play') {
    enterReviewPhase(state);
  } else if (state.phase === 'review') {
    advanceTurnOrFinish(state);
  }
};

exports.getPendingActors = (state) => {
  if (!state || state.winner !== null || state.phase === 'over' || state.phase === 'waiting') {
    return [];
  }
  const n = state.playerCount || 0;
  if (n <= 0) return [];
  const lead = Number.isInteger(state.lead) ? state.lead : 0;
  return [lead];
};

exports.getCurrentActor = () => -1;
exports.setCurrentActor = () => {};

exports.playerView = (state, idx) => {
  if (!state || typeof state !== 'object') {
    return { phase: 'waiting' };
  }
  const phase = state.phase || 'waiting';
  const holdMode = state.holdMode === 'forehead' ? 'forehead' : 'act';
  const isForehead = holdMode === 'forehead';
  const isLead = Number.isInteger(idx) && idx === state.lead;

  let currentWord = null;
  if (phase === 'play' && state._currentWord) {
    if (isForehead || isLead) {
      currentWord = state._currentWord;
    }
  }
  const wordLength = phase === 'play' && state._currentWord ? wordCharCount(state._currentWord) : 0;

  return {
    phase,
    playerCount: state.playerCount || 0,
    turnTime: state.turnTime || 90,
    totalRounds: state.totalRounds || 1,
    pack: state.pack || 'mix',
    holdMode,
    talkMode: state.talkMode === 'mime' ? 'mime' : 'talk',
    lang: state.lang || 'zh',
    round: state.round || 0,
    turnIndex: state.turnIndex || 0,
    totalTurns: state.totalTurns || 0,
    lead: state.lead ?? 0,
    currentPlayer: state.currentPlayer ?? 0,
    wordIndex: state.wordIndex || 0,
    wordLength,
    currentWord,
    turnWords: Array.isArray(state.turnWords)
      ? state.turnWords.map((w) => ({ word: w.word, result: w.result, by: w.by ?? null }))
      : [],
    turnCorrect: state.turnCorrect || 0,
    scores: Array.isArray(state.scores) ? state.scores.slice() : [],
    playStartedAt: state.playStartedAt || 0,
    deadline: state.deadline || 0,
    msLeft: state.deadline ? Math.max(0, state.deadline - Date.now()) : 0, // for clients: their clock may be off
    winner: state.winner ?? null,
    winners: Array.isArray(state.winners) ? state.winners.slice() : null,
    _options: state._options ? { ...state._options } : undefined,
  };
};
