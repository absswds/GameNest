// games/codewords.js — Code Contact: two teams find their own words on a 5 x 5 board (4-10 players).
// One player per team, the contact, sees the colours and gives one word and a number as a clue; the
// others turn cards over. The team that finds all its words wins; the trap loses the game on the spot.

const shuffle = require('./lib/shuffle');
const { toSimplified } = require('./lib/zh-variants');
const { WORDS, TAGS, wordIn, tagIn } = require('./lib/codewords-words');
const { wordLang, alsoWritten, fold } = require('./lib/word-langs');

exports.name = 'codewords';
exports.minPlayers = 4;
exports.maxPlayers = 10;
// The server keeps state._bots (seats played by bots) up to date: a bot never answers for people
exports.tracksBots = true;

const SIZE = 25;
const NEUTRAL = 2, TRAP = 3; // colours in `key`; 0 and 1 are the teams
const ROLE_SECS = 30;
const MAX_CLUE = 20;

const teamOf = (seat) => seat % 2; // seats alternate, so swapping seats in the room changes teams
exports.teamOf = teamOf;
const arm = (s, secs) => { s.phaseEndsAt = secs > 0 ? Date.now() + secs * 1000 : 0; };
const members = (s, team) => Array.from({ length: s.numPlayers }, (_, i) => i).filter((i) => teamOf(i) === team);
const guessers = (s, team) => members(s, team).filter((i) => s.chiefs[team] !== i);
const left = (s, team) => s.key.filter((k, i) => k === team && !s.open[i]).length;
exports.left = left;

exports.createState = () => ({
  phase: 'waiting', winner: null, winners: [], endReason: null, numPlayers: 0,
  words: [], key: [], open: [], wishes: {}, chiefs: [null, null], team: 0, first: 0,
  clue: null, flips: 0, marks: {}, turns: [], phaseEndsAt: 0,
});

exports.initGame = (state, numPlayers) => {
  const n = Math.max(4, Math.min(10, Number(numPlayers) || 4));
  const time = Number((state._options || {}).thinkTime);
  const first = Math.random() < 0.5 ? 0 : 1;
  const key = shuffle([].concat(Array(9).fill(first), Array(8).fill(1 - first), Array(7).fill(NEUTRAL), [TRAP]));
  Object.assign(state, exports.createState(), {
    numPlayers: n, first, team: first, key,
    words: shuffle(WORDS.map((w) => wordIn(w, wordLang(state)))).slice(0, SIZE),
    open: Array(SIZE).fill(false),
    thinkTime: [0, 60, 120, 180].includes(time) ? time : 120, // for a clue, and again for the guesses; 0 = no limit
    phase: 'role',
  });
  arm(state, ROLE_SECS);
};

function startTurn(s, team) {
  s.team = team;
  s.phase = 'clue';
  s.clue = null;
  s.flips = 0;
  s.marks = {};
  arm(s, s.thinkTime);
}

function pickChiefs(s) {
  for (const team of [0, 1]) {
    const all = members(s, team);
    const bots = s._bots || [];
    // Those who asked for it, then people who did not say, then bots; people who said no come last
    const pools = [all.filter((i) => s.wishes[i]), all.filter((i) => !bots.includes(i) && s.wishes[i] === undefined), all.filter((i) => bots.includes(i)), all];
    const pool = pools.find((p) => p.length);
    s.chiefs[team] = pool[Math.floor(Math.random() * pool.length)];
  }
  startTurn(s, s.first);
}

function finish(s, team, reason) {
  s.phase = 'over';
  s.phaseEndsAt = 0;
  s.marks = {};
  s.winner = team === 0 ? -2 : -3;
  s.winners = members(s, team);
  s.endReason = reason;
}

// Every idea by the name it has in this room: the clues that bots give and understand
const tagNames = (s) => Object.keys(TAGS).map((id) => tagIn(id, wordLang(s)));

// Does the clue give a card away?
function clash(card, w) {
  if (card === w) return true;
  // Letters: "art" is fine with "heart" on the board, "apples" is not with "apple"
  if (/[a-z]/.test(card)) return card.split(' ').some((part) => part.length > 2 && (w.startsWith(part) || (w.length > 3 && part.startsWith(w))));
  // One Korean syllable or kana stands in hundreds of words that have nothing to do with it
  if (/^[\uac00-\ud7a3\u3041-\u3096]$/.test(card)) return false;
  return w.includes(card) || card.includes(w);
}

// Error key for a clue, or null
exports.clueError = (s, raw) => {
  const word = typeof raw === 'string' ? raw.trim() : '';
  if (!word || word.length > MAX_CLUE) return 'cw_clue_length';
  if (/[\s,，、.。;；/]/.test(word)) return 'cw_one_word';
  const same = (text) => fold(toSimplified(text.toLowerCase())); // Traditional Chinese, the other kana or a missing accent count the same
  const w = same(word), lang = wordLang(s);
  for (let i = 0; i < SIZE; i++) {
    if (s.open[i]) continue;
    if ([s.words[i], ...alsoWritten(lang, s.words[i])].some((card) => clash(same(card), w))) return 'cw_clue_on_board';
  }
  return null;
};

function flip(s, cell) {
  const turn = s.turns[s.turns.length - 1], color = s.key[cell];
  s.open[cell] = true;
  s.flips++;
  s.marks = {};
  turn.picks.push({ cell, color });
  if (color === TRAP) { finish(s, 1 - s.team, 'trap'); return; }
  for (const team of [s.team, 1 - s.team]) if (!left(s, team)) { finish(s, team, 'words'); return; }
  if (color !== s.team || s.flips > s.clue.n) startTurn(s, 1 - s.team);
}

exports.handleMove = (data, s, p) => {
  if (!s || s.winner !== null) return 'g_game_over';
  if (!data || typeof data !== 'object' || !Number.isInteger(p) || p < 0 || p >= s.numPlayers) return 'g_invalid_action';
  if (s.phase === 'role') {
    if (data.type !== 'role' || typeof data.chief !== 'boolean') return 'g_invalid_action';
    s.wishes[p] = data.chief;
    if (Object.keys(s.wishes).length >= s.numPlayers) pickChiefs(s);
    return null;
  }
  if (teamOf(p) !== s.team) return 'g_not_your_turn';
  const chief = s.chiefs[s.team] === p;
  if (s.phase === 'clue') {
    if (!chief) return 'cw_chief_only';
    if (data.type !== 'clue' || !Number.isInteger(data.n) || data.n < 1 || data.n > 9) return 'g_invalid_action';
    const err = exports.clueError(s, data.word);
    if (err) return err;
    s.clue = { word: data.word.trim(), n: data.n };
    s.turns.push({ team: s.team, by: p, word: s.clue.word, n: data.n, picks: [] });
    s.phase = 'guess';
    s.flips = 0;
    s.marks = {};
    arm(s, s.thinkTime);
    return null;
  }
  if (s.phase === 'guess') {
    if (chief) return 'cw_chief_silent';
    if (data.type === 'end') { startTurn(s, 1 - s.team); return null; }
    const cell = data.cell;
    if (data.type === 'mark' && cell === -1) { delete s.marks[p]; return null; }
    if ((data.type !== 'guess' && data.type !== 'mark') || !Number.isInteger(cell) || cell < 0 || cell >= SIZE || s.open[cell]) return 'g_invalid_action';
    if (data.type === 'mark') { s.marks[p] = cell; return null; } // points at a card, the team sees it
    flip(s, cell);
    return null;
  }
  return 'g_invalid_action';
};

exports.getPhaseDeadline = (s) => (s && s.winner === null && s.phaseEndsAt) || 0;

exports.getPendingActors = (s) => {
  if (!s || s.winner !== null) return [];
  if (s.phase === 'role') return Array.from({ length: s.numPlayers }, (_, i) => i).filter((i) => s.wishes[i] === undefined);
  if (s.phase === 'clue') return [s.chiefs[s.team]];
  if (s.phase === 'guess') {
    const all = guessers(s, s.team), people = all.filter((i) => !(s._bots || []).includes(i));
    // People decide together; a team of bots takes turns
    return people.length ? people : [all[s.turns.length % all.length]];
  }
  return [];
};

exports.onTimeout = (s) => {
  if (!s || s.winner !== null) return false;
  if (s.phase === 'role') pickChiefs(s);
  else if (s.phase === 'clue' || s.phase === 'guess') startTurn(s, 1 - s.team);
  else return false;
  return true;
};

exports.botFallback = (s, idx) => {
  if (s.phase === 'role') return { type: 'role', chief: false };
  if (s.phase === 'clue') {
    const word = tagNames(s).find((w) => !exports.clueError(s, w));
    return { type: 'clue', word, n: 1 };
  }
  return { type: 'end' };
};

exports.getCurrentActor = () => -1;
exports.setCurrentActor = () => {};

exports.playerView = (state, idx) => {
  if (!state || typeof state !== 'object') return { msLeft: 0 };
  const dl = exports.getPhaseDeadline(state);
  const view = { ...state, msLeft: dl ? Math.max(0, dl - Date.now()) : 0, left: [0, 0] };
  if (!Array.isArray(state.key) || !state.key.length) return view;
  view.left = [left(state, 0), left(state, 1)];
  const chief = Number.isInteger(idx) && idx >= 0 && state.chiefs.indexOf(idx) >= 0;
  if (!chief && state.winner === null) view.key = state.key.map((k, i) => (state.open[i] ? k : null));
  // The other team hears the talk at the table, but not whom you are pointing at
  if (state.winner === null && teamOf(idx) !== state.team) view.marks = {};
  // A contact whose team is all bots gets the list of clues they understand
  const mates = chief ? guessers(state, teamOf(idx)) : [];
  if (mates.length && mates.every((i) => (state._bots || []).includes(i))) {
    view.botClues = tagNames(state).filter((w) => !exports.clueError(state, w));
  }
  return view;
};
