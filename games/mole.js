// games/mole.js — The Mole: hidden sides, five missions, public votes (5-10 players).
// The crew needs three clean missions; the moles need three spoiled ones, five refused teams in a row,
// or, after losing, the name of the informant. People talk out loud; the game only keeps the books.
// Rules of the genre are free to use; names and texts here are our own.
const shuffle = require('./lib/shuffle');

exports.name = 'mole';
exports.minPlayers = 5;
exports.maxPlayers = 10;

const MOLES = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 };
const TEAMS = {
  5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5], 9: [3, 4, 4, 5, 5], 10: [3, 4, 4, 5, 5],
};
const MAX_REFUSED = 5;
const ROLE_SECS = 60, VOTE_SECS = 45, MISSION_SECS = 45, GUESS_SECS = 120;
const MOLE_ROLES = ['mole', 'decoy', 'sleeper'];
const isMole = (role) => MOLE_ROLES.includes(role);

// 'few': one informant. 'more': also a guard (sees informant and decoy, not which is which) and a decoy.
// 'all': a sleeper too, whom the informant does not see (only with three moles or more).
function deal(n, setup) {
  const kind = ['few', 'more', 'all'].includes(setup) ? setup : n >= 7 ? 'more' : 'few';
  const bad = [], good = ['informant'];
  if (kind !== 'few') { good.push('guard'); bad.push('decoy'); }
  if (kind === 'all' && MOLES[n] >= 3) bad.push('sleeper');
  while (bad.length < MOLES[n]) bad.push('mole');
  while (good.length < n - MOLES[n]) good.push('crew');
  return shuffle(bad.concat(good));
}

const arm = (s, secs) => { s.phaseEndsAt = secs > 0 ? Date.now() + secs * 1000 : 0; };
const everyone = (s) => Array.from({ length: s.numPlayers }, (_, i) => i);
const failsNeeded = (s, round) => (s.numPlayers >= 7 && round === 3 ? 2 : 1);

exports.createState = () => ({
  phase: 'waiting', winner: null, winners: [], endReason: null, numPlayers: 0,
  roles: [], ready: [], round: 0, refused: 0, leader: 0, team: [], votes: {}, cards: {},
  teamSizes: [], missions: [], teamLog: [], guess: null, phaseEndsAt: 0,
});

exports.initGame = (state, numPlayers) => {
  const n = Math.max(5, Math.min(10, Number(numPlayers) || 5));
  const opts = state._options || {};
  const time = Number(opts.thinkTime);
  Object.assign(state, exports.createState(), {
    numPlayers: n,
    roles: deal(n, opts.moleSetup),
    teamSizes: TEAMS[n].slice(),
    thinkTime: [0, 60, 120, 180].includes(time) ? time : 120, // seconds the leader has to talk and pick; 0 = no limit
    leader: Math.floor(Math.random() * n),
    phase: 'role',
  });
  arm(state, ROLE_SECS);
};

function startTeam(s) {
  s.phase = 'team';
  s.team = [];
  s.votes = {};
  s.cards = {};
  arm(s, s.thinkTime);
}

function finish(s, moles, reason) {
  s.phase = 'over';
  s.phaseEndsAt = 0;
  s.winner = moles ? -3 : -2;
  s.winners = everyone(s).filter((i) => isMole(s.roles[i]) === moles);
  s.endReason = reason;
}

function countVotes(s) {
  const yes = everyone(s).filter((i) => s.votes[i]).length;
  const passed = yes * 2 > s.numPlayers;
  s.teamLog.push({ round: s.round, attempt: s.refused, leader: s.leader, team: s.team.slice(), votes: everyone(s).map((i) => !!s.votes[i]), passed });
  if (passed) {
    s.phase = 'mission';
    s.cards = {};
    arm(s, MISSION_SECS);
    return;
  }
  s.refused++;
  if (s.refused >= MAX_REFUSED) { finish(s, true, 'refused'); return; }
  s.leader = (s.leader + 1) % s.numPlayers;
  startTeam(s);
}

function countCards(s) {
  const fails = s.team.filter((i) => s.cards[i] === false).length;
  const ok = fails < failsNeeded(s, s.round);
  s.missions.push({ round: s.round, team: s.team.slice(), leader: s.leader, fails, need: failsNeeded(s, s.round), ok });
  const good = s.missions.filter((m) => m.ok).length, bad = s.missions.length - good;
  s.round++;
  s.refused = 0;
  if (bad >= 3) { finish(s, true, 'missions'); return; }
  if (good >= 3) {
    s.phase = 'guess';
    s.team = [];
    arm(s, GUESS_SECS);
    return;
  }
  s.leader = (s.leader + 1) % s.numPlayers;
  startTeam(s);
}

// The mole who names the informant at the end: the first plain one, the others only talk
const guesser = (s) => {
  const plain = s.roles.indexOf('mole');
  return plain >= 0 ? plain : s.roles.findIndex(isMole);
};
exports.guesser = guesser;

function takeGuess(s, target) {
  s.guess = target;
  const hit = target >= 0 && s.roles[target] === 'informant';
  finish(s, hit, hit ? 'guess' : 'missions');
}

exports.handleMove = (data, s, p) => {
  if (!s || s.winner !== null) return 'g_game_over';
  if (!data || typeof data !== 'object' || !Number.isInteger(p) || p < 0 || p >= s.numPlayers) return 'g_invalid_action';
  const type = data.type;
  if (s.phase === 'role') {
    if (type !== 'ready') return 'g_invalid_action';
    if (!s.ready.includes(p)) s.ready.push(p);
    if (s.ready.length >= s.numPlayers) startTeam(s);
    return null;
  }
  if (s.phase === 'team') {
    if (p !== s.leader) return 'ml_not_leader';
    if (type !== 'pick' && type !== 'send') return 'g_invalid_action';
    const team = data.team === undefined && type === 'send' ? s.team : data.team;
    if (!Array.isArray(team) || new Set(team).size !== team.length || !team.every((i) => Number.isInteger(i) && i >= 0 && i < s.numPlayers)) return 'g_invalid_action';
    if (team.length > s.teamSizes[s.round]) return 'ml_team_size';
    if (type === 'send' && team.length !== s.teamSizes[s.round]) return 'ml_team_size';
    s.team = team.slice().sort((a, b) => a - b);
    if (type === 'send') { s.phase = 'vote'; s.votes = {}; arm(s, VOTE_SECS); }
    return null;
  }
  if (s.phase === 'vote') {
    if (type !== 'vote' || typeof data.ok !== 'boolean') return 'g_invalid_action';
    if (s.votes[p] !== undefined) return 'ml_voted';
    s.votes[p] = data.ok;
    if (Object.keys(s.votes).length >= s.numPlayers) countVotes(s);
    return null;
  }
  if (s.phase === 'mission') {
    if (!s.team.includes(p)) return 'ml_not_in_team';
    if (type !== 'mission' || typeof data.ok !== 'boolean') return 'g_invalid_action';
    if (s.cards[p] !== undefined) return 'ml_voted';
    if (!data.ok && !isMole(s.roles[p])) return 'ml_crew_cannot_fail';
    s.cards[p] = data.ok;
    if (s.team.every((i) => s.cards[i] !== undefined)) countCards(s);
    return null;
  }
  if (s.phase === 'guess') {
    if (p !== guesser(s)) return 'ml_not_guesser';
    const t = data.target;
    if (type !== 'guess' || !Number.isInteger(t) || t < 0 || t >= s.numPlayers || isMole(s.roles[t])) return 'g_invalid_action';
    takeGuess(s, t);
    return null;
  }
  return 'g_invalid_action';
};

exports.getPhaseDeadline = (s) => (s && s.winner === null && s.phaseEndsAt) || 0;

exports.getPendingActors = (s) => {
  if (!s || s.winner !== null) return [];
  if (s.phase === 'role') return everyone(s).filter((i) => !s.ready.includes(i));
  if (s.phase === 'team') return [s.leader];
  if (s.phase === 'vote') return everyone(s).filter((i) => s.votes[i] === undefined);
  if (s.phase === 'mission') return s.team.filter((i) => s.cards[i] === undefined);
  if (s.phase === 'guess') return [guesser(s)];
  return [];
};

// Whoever is late: agrees with the team, plays a clean card; a late leader takes the next people round the table
exports.onTimeout = (s) => {
  if (!s || s.winner !== null) return false;
  if (s.phase === 'role') startTeam(s);
  else if (s.phase === 'team') {
    const team = s.team.slice();
    for (let k = 0; team.length < s.teamSizes[s.round]; k++) {
      const seat = (s.leader + k) % s.numPlayers;
      if (!team.includes(seat)) team.push(seat);
    }
    exports.handleMove({ type: 'send', team }, s, s.leader);
  } else if (s.phase === 'vote') {
    for (const i of everyone(s)) if (s.votes[i] === undefined) s.votes[i] = true;
    countVotes(s);
  } else if (s.phase === 'mission') {
    for (const i of s.team) if (s.cards[i] === undefined) s.cards[i] = true;
    countCards(s);
  } else if (s.phase === 'guess') takeGuess(s, -1);
  else return false;
  return true;
};

exports.botFallback = (s, idx) => {
  if (s.phase === 'role') return { type: 'ready' };
  if (s.phase === 'vote') return { type: 'vote', ok: true };
  if (s.phase === 'mission') return { type: 'mission', ok: true };
  if (s.phase === 'team') {
    const team = [];
    for (let k = 0; k < s.teamSizes[s.round]; k++) team.push((idx + k) % s.numPlayers);
    return { type: 'send', team };
  }
  return { type: 'guess', target: s.roles.findIndex((r) => !isMole(r)) };
};

exports.getCurrentActor = () => -1;
exports.setCurrentActor = () => {};

// What a seat knows from its role: [{ seat, as: 'mole' | 'maybe' }]
function knownTo(s, idx) {
  const me = s.roles[idx];
  if (isMole(me)) return everyone(s).filter((i) => i !== idx && isMole(s.roles[i])).map((seat) => ({ seat, as: 'mole' }));
  if (me === 'informant') return everyone(s).filter((i) => isMole(s.roles[i]) && s.roles[i] !== 'sleeper').map((seat) => ({ seat, as: 'mole' }));
  if (me === 'guard') return everyone(s).filter((i) => s.roles[i] === 'informant' || s.roles[i] === 'decoy').map((seat) => ({ seat, as: 'maybe' }));
  return [];
}

exports.playerView = (state, idx) => {
  if (!state || typeof state !== 'object') return { msLeft: 0 };
  const dl = exports.getPhaseDeadline(state);
  const view = { ...state, msLeft: dl ? Math.max(0, dl - Date.now()) : 0, moleCount: MOLES[state.numPlayers] || 0, known: [], roleSet: [] };
  if (!Array.isArray(state.roles) || !state.roles.length) return view;
  const over = state.winner !== null;
  const seat = Number.isInteger(idx) && idx >= 0 && idx < state.numPlayers ? idx : -1;
  view.roleSet = Array.from(new Set(state.roles)); // which roles are in play is no secret
  view.need = state.teamSizes.map((_, r) => failsNeeded(state, r));
  // Votes stay hidden until everybody has voted, mission cards for good: only who is done is public
  view.voted = Object.keys(state.votes).map(Number);
  view.played = Object.keys(state.cards).map(Number);
  view.votes = seat >= 0 && state.votes[seat] !== undefined ? { [seat]: state.votes[seat] } : {};
  view.cards = seat >= 0 && state.cards[seat] !== undefined ? { [seat]: state.cards[seat] } : {};
  // When the moles get to guess, they show themselves
  view.guesser = state.phase === 'guess' ? guesser(state) : -1;
  view.roles = state.roles.map((r, i) => (over || i === seat ? r : state.phase === 'guess' && isMole(r) ? 'mole' : null));
  view.known = seat >= 0 && !over ? knownTo(state, seat) : [];
  return view;
};

exports.isMole = isMole;
exports.MOLES = MOLES;
