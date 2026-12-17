// Mystery Soup (海龟汤) — 2-12 player lateral-thinking party game.
// Phases: pick -> ask -> reveal -> next host's pick ... -> over.

const { getPuzzles, LEVELS } = require('./lib/turtlesoup-puzzles');

const TIME_OPTIONS = [300, 600, 900];
const ROUND_OPTIONS = [1, 2];
const TALK_OPTIONS = ['face', 'chat'];
const LEVEL_OPTIONS = ['mix', 'easy', 'normal', 'hard'];
const VALID_ANSWERS = ['yes', 'no', 'na', 'close'];

const PICK_TIMEOUT_MS = 30000;
const REVEAL_TIMEOUT_MS = 60000;
const MAX_FEED = 60;
const MAX_QUESTION_LEN = 60;

exports.name = 'turtlesoup';
exports.minPlayers = 2;
exports.maxPlayers = 12;
// The server keeps state._absentSeats (seats without a connected player) up to date for this game
exports.usesAbsentSeats = true;
exports.TIME_OPTIONS = TIME_OPTIONS;
exports.ROUND_OPTIONS = ROUND_OPTIONS;
exports.TALK_OPTIONS = TALK_OPTIONS;
exports.LEVEL_OPTIONS = LEVEL_OPTIONS;
exports.VALID_ANSWERS = VALID_ANSWERS;
exports.PICK_TIMEOUT_MS = PICK_TIMEOUT_MS;
exports.REVEAL_TIMEOUT_MS = REVEAL_TIMEOUT_MS;
exports.MAX_FEED = MAX_FEED;
exports.MAX_QUESTION_LEN = MAX_QUESTION_LEN;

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

function findPuzzle(state, id) {
  const pool = state._pool || [];
  for (let i = 0; i < pool.length; i++) {
    if (pool[i].id === id) return pool[i];
  }
  return null;
}

function refillUnplayed(state, avoidId) {
  const ids = (state._pool || []).map((p) => p.id);
  const fresh = shuffle(ids);
  if (fresh.length > 1 && avoidId && fresh[0] === avoidId) {
    const tmp = fresh[0];
    fresh[0] = fresh[1];
    fresh[1] = tmp;
  }
  state._unplayed = fresh;
}

function dealChoices(state) {
  const pool = state._pool || [];
  if (!pool.length) {
    state._choices = [];
    return;
  }
  if (!Array.isArray(state._unplayed) || state._unplayed.length === 0) {
    refillUnplayed(state, state._lastPuzzleId);
  }
  if (state.level === 'mix') {
    // Start easy and get harder: the soups closest to the level this turn calls for come first.
    const want = Math.floor((state.turnIndex || 0) * LEVELS.length / Math.max(1, state.totalTurns || 1));
    const gap = (id) => Math.abs(LEVELS.indexOf(findPuzzle(state, id).level) - want);
    state._unplayed.sort((a, b) => gap(a) - gap(b));
  }
  const offerIds = state._unplayed.slice(0, 3);
  if (offerIds.length < Math.min(3, pool.length)) {
    const poolIds = shuffle(pool.map((p) => p.id));
    for (let i = 0; i < poolIds.length && offerIds.length < 3; i++) {
      const id = poolIds[i];
      if (!offerIds.includes(id) && id !== state._lastPuzzleId) {
        offerIds.push(id);
      }
    }
    for (let i = 0; i < poolIds.length && offerIds.length < Math.min(3, pool.length); i++) {
      if (!offerIds.includes(poolIds[i])) offerIds.push(poolIds[i]);
    }
  }
  state._choices = offerIds.map((id) => findPuzzle(state, id)).filter(Boolean);
}

function pickPuzzle(state, choiceIdx) {
  const chosen = state._choices[choiceIdx];
  const unpickedIds = state._choices
    .filter((_, idx) => idx !== choiceIdx)
    .map((p) => p.id);

  // Remove chosen from _unplayed; rotate unpicked ones that were in _unplayed to the end
  const remaining = (state._unplayed || []).filter(
    (id) => id !== chosen.id && !unpickedIds.includes(id)
  );
  const rotated = (state._unplayed || []).filter((id) => unpickedIds.includes(id));
  state._unplayed = remaining.concat(rotated);
  if (state._unplayed.length === 0) {
    refillUnplayed(state, chosen.id);
  }

  state._choices = [];
  state._puzzle = chosen;
  state._lastPuzzleId = chosen.id;
  state.phase = 'ask';
  state.keysState = chosen.keys.map(() => ({ found: false, by: null }));
  state.hintsShown = 0;
  state.feed = [];
  state.lastAnswer = null;
  state.revealReason = null;
  state._lastKey = null;
  state._nextId = (state._nextId || 1);
  state._ansSeq = (state._ansSeq || 0);
  state.deadline = nextDeadline(state, Date.now() + (state.soupTime || 600) * 1000);
}

function enterRevealPhase(state, reason) {
  state.phase = 'reveal';
  state.revealReason = reason || 'giveup';
  state.deadline = nextDeadline(state, Date.now() + REVEAL_TIMEOUT_MS);
}

function finishGame(state) {
  state.phase = 'over';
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
  const n = state.playerCount || 2;
  const left = state._left || [];
  let nextTurn = (state.turnIndex || 0) + 1;
  while (left.includes(nextTurn % n) && nextTurn < (state.totalTurns || 0)) nextTurn++; // their turn to host is skipped
  const totalTurns = state.totalTurns || n * (state.soupRounds || 1);
  if (nextTurn >= totalTurns) {
    finishGame(state);
    return;
  }
  state.turnIndex = nextTurn;
  state.round = Math.floor(nextTurn / n) + 1;
  state.host = nextTurn % n;
  state.currentPlayer = state.host;
  state.phase = 'pick';
  state._puzzle = null;
  state.keysState = [];
  state.hintsShown = 0;
  state.feed = [];
  state.lastAnswer = null;
  state.revealReason = null;
  dealChoices(state);
  state.deadline = nextDeadline(state, Date.now() + PICK_TIMEOUT_MS);
}

function pushFeed(state, entry) {
  if (!Array.isArray(state.feed)) state.feed = [];
  state.feed.push(entry);
  while (state.feed.length > MAX_FEED) {
    const dropIdx = state.feed.findIndex((item) => !(item && item.kind === 'q' && !item.a));
    if (dropIdx >= 0) {
      state.feed.splice(dropIdx, 1);
    } else {
      state.feed.shift();
    }
  }
}

exports.createState = () => ({
  phase: 'waiting',
  playerCount: 0,
  soupTime: 600,
  soupRounds: 1,
  talkMode: 'face',
  level: 'mix',
  lang: 'zh',
  round: 0,
  turnIndex: 0,
  totalTurns: 0,
  host: 0,
  currentPlayer: 0,
  keysState: [],
  hintsShown: 0,
  feed: [],
  lastAnswer: null,
  revealReason: null,
  scores: [],
  deadline: 0,
  winner: null,
  winners: null,
});

exports.initGame = (state, playerCount) => {
  const n = Math.max(2, Math.min(12, Number(playerCount) || 2));
  const opts = state._options || {};

  const rawTime = Number(opts.soupTime);
  const soupTime = TIME_OPTIONS.includes(rawTime) ? rawTime : 600;

  const rawRounds = Number(opts.soupRounds);
  const soupRounds = ROUND_OPTIONS.includes(rawRounds) ? rawRounds : 1;

  const talkMode = TALK_OPTIONS.includes(opts.soupTalk) ? opts.soupTalk : 'face';
  const level = LEVEL_OPTIONS.includes(opts.soupLevel) ? opts.soupLevel : 'mix';
  const lang = state._lang === 'en' ? 'en' : 'zh';

  const pool = getPuzzles(level, lang);

  state.playerCount = n;
  state.soupTime = soupTime;
  state.soupRounds = soupRounds;
  state.talkMode = talkMode;
  state.level = level;
  state.lang = lang;
  state._pool = pool;
  state._lastPuzzleId = null;
  refillUnplayed(state, null);
  state._puzzle = null;
  state._choices = [];
  state._left = [];
  state._nextId = 1;
  state._ansSeq = 0;

  state.turnIndex = 0;
  state.totalTurns = n * soupRounds;
  state.round = 1;
  state.host = 0;
  state.currentPlayer = 0;
  state.keysState = [];
  state.hintsShown = 0;
  state.feed = [];
  state.lastAnswer = null;
  state.revealReason = null;
  state.scores = Array(n).fill(0);
  state.phase = 'pick';
  dealChoices(state);
  state.deadline = nextDeadline(state, Date.now() + PICK_TIMEOUT_MS);
  state.winner = null;
  state.winners = null;
};

function hostAway(state) {
  return Array.isArray(state._absentSeats) && state._absentSeats.includes(state.host);
}

// Checking off the last key point ends the questions at once, so the host may still correct that one
// on the truth screen.
function canEditKey(state, k) {
  return state.phase === 'ask' ||
    (state.phase === 'reveal' && Number.isInteger(state._lastKey) && k === state._lastKey);
}

exports.handleMove = (data, state, playerIndex) => {
  if (!state || state.winner !== null || state.phase === 'over') return 'g_game_over';
  if (
    typeof playerIndex !== 'number' ||
    !Number.isInteger(playerIndex) ||
    playerIndex < 0 ||
    playerIndex >= state.playerCount
  ) {
    return 'ts_invalid_player';
  }
  if (!data || typeof data !== 'object') return 'ts_invalid_move';

  const t = data.type;
  const isHost = playerIndex === state.host;

  if (t === 'pick') {
    if (state.phase !== 'pick') return 'ts_wrong_phase';
    if (!isHost) return 'ts_host_only';
    const i = data.i;
    if (
      typeof i !== 'number' ||
      !Number.isInteger(i) ||
      !Array.isArray(state._choices) ||
      i < 0 ||
      i >= state._choices.length
    ) {
      return 'ts_invalid_choice';
    }
    pickPuzzle(state, i);
    return null;
  }

  if (t === 'ask') {
    if (state.phase !== 'ask') return 'ts_wrong_phase';
    if (state.talkMode !== 'chat') return 'ts_chat_only';
    if (isHost) return 'ts_host_cannot_ask';
    if (typeof data.text !== 'string') return 'ts_invalid_question';
    const text = data.text.trim();
    const charLen = Array.from(text).length;
    if (charLen < 1) return 'ts_empty_question';
    if (charLen > MAX_QUESTION_LEN) return 'ts_question_too_long';
    const hasPending = (state.feed || []).some(
      (item) => item && item.kind === 'q' && item.p === playerIndex && !item.a
    );
    if (hasPending) return 'ts_pending_question';

    pushFeed(state, {
      id: state._nextId++,
      kind: 'q',
      p: playerIndex,
      text,
      a: null,
      at: Date.now(),
    });
    return null;
  }

  if (t === 'answer') {
    if (state.phase !== 'ask') return 'ts_wrong_phase';
    if (!isHost) return 'ts_host_only';
    const a = data.a;
    if (!VALID_ANSWERS.includes(a)) return 'ts_invalid_answer';

    if (state.talkMode === 'chat') {
      const q = data.q;
      if (typeof q !== 'number' || !Number.isInteger(q)) return 'ts_invalid_question';
      const entry = (state.feed || []).find((item) => item && item.kind === 'q' && item.id === q);
      if (!entry) return 'ts_invalid_question';
      if (entry.a) return 'ts_already_answered';
      entry.a = a;
      entry.answeredAt = Date.now();
      state.lastAnswer = { a, q: entry.id, seq: ++state._ansSeq, at: entry.answeredAt };
      return null;
    }

    // Face mode: broadcast answer directly without q
    const now = Date.now();
    pushFeed(state, {
      id: state._nextId++,
      kind: 'ans',
      p: state.host,
      a,
      at: now,
    });
    state.lastAnswer = { a, q: null, seq: ++state._ansSeq, at: now };
    return null;
  }

  if (t === 'found') {
    if (!canEditKey(state, data.k)) return 'ts_wrong_phase';
    if (!isHost) return 'ts_host_only';
    const k = data.k;
    const p = data.p;
    if (
      typeof k !== 'number' ||
      !Number.isInteger(k) ||
      !Array.isArray(state.keysState) ||
      k < 0 ||
      k >= state.keysState.length
    ) {
      return 'ts_invalid_key';
    }
    if (state.keysState[k].found) return 'ts_key_already_found';
    if (
      typeof p !== 'number' ||
      !Number.isInteger(p) ||
      p < 0 ||
      p >= state.playerCount ||
      p === state.host
    ) {
      return 'ts_invalid_target';
    }

    state.keysState[k] = { found: true, by: p };
    state.scores[p] = (state.scores[p] || 0) + 1;
    if (state.phase === 'ask' && state.keysState.every((ks) => ks.found)) {
      state._lastKey = k;
      enterRevealPhase(state, 'solved');
    }
    return null;
  }

  if (t === 'unfound') {
    if (!canEditKey(state, data.k)) return 'ts_wrong_phase';
    if (!isHost) return 'ts_host_only';
    const k = data.k;
    if (
      typeof k !== 'number' ||
      !Number.isInteger(k) ||
      !Array.isArray(state.keysState) ||
      k < 0 ||
      k >= state.keysState.length
    ) {
      return 'ts_invalid_key';
    }
    if (!state.keysState[k].found) return 'ts_key_not_found';

    const prevBy = state.keysState[k].by;
    if (Number.isInteger(prevBy) && prevBy >= 0 && prevBy < state.playerCount) {
      state.scores[prevBy] = Math.max(0, (state.scores[prevBy] || 0) - 1);
    }
    state.keysState[k] = { found: false, by: null };
    return null;
  }

  if (t === 'hint') {
    if (state.phase !== 'ask') return 'ts_wrong_phase';
    if (!isHost) return 'ts_host_only';
    const totalHints = state._puzzle && Array.isArray(state._puzzle.hints) ? state._puzzle.hints.length : 0;
    if ((state.hintsShown || 0) >= totalHints) return 'ts_no_hints_left';
    state.hintsShown = (state.hintsShown || 0) + 1;
    return null;
  }

  if (t === 'reveal') {
    if (state.phase !== 'ask') return 'ts_wrong_phase';
    // Without the host nobody can answer: the others need not sit out the timer
    if (!isHost && !hostAway(state)) return 'ts_host_only';
    enterRevealPhase(state, 'giveup');
    return null;
  }

  if (t === 'next') {
    if (state.phase !== 'reveal') return 'ts_wrong_phase';
    advanceTurnOrFinish(state);
    return null;
  }

  return 'ts_invalid_move';
};

// A player left for good: nobody waits for them to host, and one person alone cannot play on.
exports.onPlayerLeft = (state, playerIndex) => {
  if (!state || state.winner !== null || state.phase === 'over' || state.phase === 'waiting') return;
  state._left = (state._left || []).concat(playerIndex);
  if (state.playerCount - state._left.length < 2) return finishGame(state);
  if (playerIndex !== state.host) return;
  if (state.phase === 'pick') advanceTurnOrFinish(state);
  else if (state.phase === 'ask') enterRevealPhase(state, 'giveup');
};

exports.getPhaseDeadline = (state) => {
  if (!state || state.winner !== null || state.phase === 'over' || state.phase === 'waiting') {
    return 0;
  }
  return state.deadline || 0;
};

exports.onTimeout = (state) => {
  if (!state || state.winner !== null || state.phase === 'over') return;
  if (state.phase === 'pick') {
    if (Array.isArray(state._choices) && state._choices.length > 0) {
      pickPuzzle(state, 0);
    } else {
      enterRevealPhase(state, 'timeout');
    }
  } else if (state.phase === 'ask') {
    enterRevealPhase(state, 'timeout');
  } else if (state.phase === 'reveal') {
    advanceTurnOrFinish(state);
  }
};

exports.getPendingActors = (state) => {
  if (!state || state.winner !== null || state.phase === 'over' || state.phase === 'waiting') {
    return [];
  }
  const n = state.playerCount || 0;
  if (n <= 0) return [];
  const host = Number.isInteger(state.host) ? state.host : 0;
  if (state.phase === 'ask' && state.talkMode === 'chat') {
    const actors = [host];
    const feed = Array.isArray(state.feed) ? state.feed : [];
    for (let p = 0; p < n; p++) {
      if (p === host) continue;
      const hasPending = feed.some((item) => item && item.kind === 'q' && item.p === p && !item.a);
      if (!hasPending) actors.push(p);
    }
    return actors;
  }
  return [host];
};

exports.getCurrentActor = () => -1;
exports.setCurrentActor = () => {};

exports.playerView = (state, idx) => {
  if (!state || typeof state !== 'object' || !state.phase || state.phase === 'waiting') {
    return { phase: 'waiting', playerCount: state ? (state.playerCount || 0) : 0 };
  }
  const phase = state.phase;
  const isHost = Number.isInteger(idx) && idx === state.host;
  const isRevealOrOver = phase === 'reveal' || phase === 'over';
  const canSeeSecret = isRevealOrOver || (isHost && phase !== 'pick');

  let choices = [];
  if (phase === 'pick' && isHost && Array.isArray(state._choices)) {
    choices = state._choices.map((p) => ({
      id: p.id,
      level: p.level,
      title: p.title,
    }));
  }

  let puzzle = null;
  let truth = null;
  let keys = [];
  let hints = [];
  let totalHints = 0;

  if (state._puzzle && phase !== 'pick') {
    const puz = state._puzzle;
    puzzle = {
      id: puz.id,
      level: puz.level,
      title: puz.title,
      soup: puz.soup,
    };
    if (canSeeSecret) {
      truth = puz.truth;
    }
    const rawKeys = Array.isArray(puz.keys) ? puz.keys : [];
    const ksList = Array.isArray(state.keysState) ? state.keysState : [];
    keys = rawKeys.map((kText, kIdx) => {
      const ks = ksList[kIdx] || {};
      const entry = {
        i: kIdx,
        found: !!ks.found,
        by: ks.by !== undefined ? ks.by : null,
      };
      if (canSeeSecret) {
        entry.text = kText;
      }
      return entry;
    });
    const rawHints = Array.isArray(puz.hints) ? puz.hints : [];
    totalHints = rawHints.length;
    hints = canSeeSecret
      ? rawHints.slice()
      : rawHints.slice(0, state.hintsShown || 0);
  }

  return {
    phase,
    playerCount: state.playerCount || 0,
    soupTime: state.soupTime || 600,
    soupRounds: state.soupRounds || 1,
    talkMode: state.talkMode || 'face',
    level: state.level || 'mix',
    lang: state.lang || 'zh',
    round: state.round || 0,
    turnIndex: state.turnIndex || 0,
    totalTurns: state.totalTurns || 0,
    host: state.host ?? 0,
    currentPlayer: state.currentPlayer ?? 0,
    hostAway: hostAway(state),
    lastKey: phase === 'reveal' && Number.isInteger(state._lastKey) ? state._lastKey : null,
    choices,
    puzzle,
    truth,
    keys,
    hints,
    totalHints,
    hintsShown: state.hintsShown || 0,
    feed: Array.isArray(state.feed)
      ? state.feed.map((item) => ({
        id: item.id,
        kind: item.kind,
        p: item.p,
        text: item.text,
        a: item.a,
        at: item.at,
      }))
      : [],
    lastAnswer: state.lastAnswer ? { ...state.lastAnswer } : null,
    revealReason: state.revealReason || null,
    scores: Array.isArray(state.scores) ? state.scores.slice() : [],
    deadline: state.deadline || 0,
    winner: state.winner ?? null,
    winners: Array.isArray(state.winners) ? state.winners.slice() : null,
    _options: state._options ? { ...state._options } : undefined,
  };
};
