'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { isMyTurn, isGameOver, turnHint } = require('../mcp/turn');
const { toBotState } = require('../bots/lib/bot-state');

const ROOT = path.resolve(__dirname, '..');

const PLAYER_COUNTS = {
  werewolf: 6,
  mole: 5,
  codewords: 4,
  undercover: 4,
  sanguo: 4,
  hearts: 4,
  guandan: 4,
  doudizhu: 3,
  bigtwo: 3,
  paodekuai: 3,
  'mahjong-sichuan': 4,
  'mahjong-cantonese': 4,
  liarsbar: 3,
};

function playerCountFor(mod, id) {
  if (PLAYER_COUNTS[id]) return PLAYER_COUNTS[id];
  const min = mod.minPlayers || 2;
  const max = mod.maxPlayers || min;
  return Math.max(min, Math.min(max, 2));
}

const REALTIME_IDS = new Set(['snakebattle', 'suikabattle', 'airhockey', 'bubblegulp']);

function listTestableGames() {
  return fs.readdirSync(path.join(ROOT, 'games'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => f.replace(/\.js$/, ''))
    .map((id) => {
      if (REALTIME_IDS.has(id)) return null;
      const botPath = path.join(ROOT, 'bots', id + '.js');
      if (!fs.existsSync(botPath)) return null;
      const mod = require(path.join(ROOT, 'games', id));
      if (!mod || typeof mod.createState !== 'function' || typeof mod.handleMove !== 'function') return null;
      if (mod.realtime) return null;
      return { id, mod, botMod: require(botPath) };
    })
    .filter(Boolean);
}

// Honest cases where handleMove returns success even though isMyTurn MUST stay false
// (to prevent busy loops, or because a game accepts optional overrides/late acks).
function isHonestException(id, state, view, seat, mv) {
  if (mv && mv._ping === true && id === 'oldmaid') return true;
  if (id === 'werewolf') {
    // Wolves may overwrite their vote before night_wolf ends, but must not be re-prompted.
    if (state.phase === 'night_wolf' && state.roles && state.roles[seat] === 'wolf' && state.wolfVotes && state.wolfVotes[seat] !== undefined) return true;
    // Discuss ready is idempotent.
    if (state.phase === 'discuss' && state.ready && state.ready[seat]) return true;
  }
  if (id === 'go9' && state.phase === 'scoring' && Array.isArray(state.accepted) && state.accepted[seat]) return true;
  if (id === 'mole' && state.phase === 'role' && Array.isArray(state.ready) && state.ready.includes(seat)) return true;
  if (id === 'codewords' && state.phase === 'role' && state.wishes && state.wishes[seat] !== undefined) return true;
  if (id === 'blackjack' && mv && mv.type === 'next') {
    if (state.phase !== 'settle') return true;
    if (Array.isArray(state.status) && state.status[seat] === 'out') return true;
    if (Array.isArray(state.continueReady) && state.continueReady[seat]) return true;
  }
  if (id === 'liarsdice' && mv && mv.type === 'next') {
    if (state.phase !== 'reveal') return true;
    if (Array.isArray(state.diceCounts) && state.diceCounts[seat] <= 0) return true;
    if (Array.isArray(state.continueReady) && state.continueReady[seat]) return true;
  }
  if (id === 'guandan' && mv && mv.action === 'next_round') {
    if (state.phase !== 'roundEnd') return true;
    if (Array.isArray(state.continueReady) && state.continueReady[seat]) return true;
  }
  if (id === 'charades') {
    // Forehead play and review fix/toggle accept non-leads, but isMyTurn stays lead-only.
    if (state.lead !== seat && state.phase === 'play' && state.holdMode === 'forehead') return true;
    if (state.lead !== seat && state.phase === 'review' && (mv.type === 'fix' || mv.type === 'toggle')) return true;
  }
  // Quizrace/reflexparty bots defer with {} while thinking, and quizrace treats {} as a no-op.
  if (id === 'quizrace' && (!mv || mv.wait === true || mv.pass === true || Object.keys(mv).length === 0)) return true;
  if (id === 'sudoku' && mv && (mv.pass === true || Object.keys(mv).length === 0)) return true;
  return false;
}

function viewFor(mod, state, seat) {
  return typeof mod.playerView === 'function' ? mod.playerView(state, seat) : state;
}

function runBotTurnCheck(id, mod, botMod, options, maxSteps) {
  const n = playerCountFor(mod, id);
  const state = mod.createState();
  state._playerCount = n;
  state._options = Object.assign({}, options || {});
  state._hasBots = true;
  if (typeof mod.initGame === 'function') mod.initGame(state, n);

  const bots = Array.from({ length: n }, (_, i) => botMod.createBot(i));
  let checkedMoves = 0;
  let idleRetries = 0;

  for (let step = 0; step < maxSteps && !isGameOver(state); step++) {
    let chosen = null;

    for (let seat = 0; seat < n; seat++) {
      const view = viewFor(mod, state, seat);
      const mine = isMyTurn(id, view, seat);
      // Sudoku's bot reads state.solution directly; isMyTurn still receives only playerView.
      const botInput = id === 'sudoku'
        ? structuredClone(state)
        : toBotState(id, structuredClone(view), seat);
      // Asked out of turn (which the server never does) a bot may throw; on its turn that is a real failure.
      let mv;
      try { mv = bots[seat].getMove(botInput, seat); } catch (e) { if (mine) throw e; continue; }
      if (!mv || typeof mv !== 'object' || Object.keys(mv).length === 0) continue;

      const trial = structuredClone(state);
      const err = mod.handleMove(structuredClone(mv), trial, seat);
      // A pass that changes nothing (battleship placement answers it) is not something to do.
      const accepted = (err === null || err === undefined) && !(mv.pass && JSON.stringify(trial) === JSON.stringify(state));
      if (accepted) {
        checkedMoves++;
        if (!isHonestException(id, state, view, seat, mv)) {
          assert.strictEqual(
            mine,
            true,
            `${id} seat ${seat} phase=${state.phase}: move ${JSON.stringify(mv)} was accepted by handleMove, but isMyTurn returned false`
          );
        }
        if (!chosen && mine) chosen = { seat, mv };
      }
    }

    if (chosen) {
      idleRetries = 0;
      mod.handleMove(structuredClone(chosen.mv), state, chosen.seat);
      continue;
    }

    // Timed bots (quizrace, reflexparty) deliberately return {} on their first 2 rapid polls.
    if ((id === 'quizrace' || id === 'reflexparty') && (state.phase === 'question' || state.phase === 'play') && idleRetries < 3) {
      idleRetries++;
      continue;
    }
    idleRetries = 0;

    // Advance acknowledgement/round/timed phases when bots wait or return no-op.
    if (id === 'twentyfour' && state.phase === 'round_end' && typeof mod.nextRound === 'function') {
      mod.nextRound(state, n);
    } else if (id === 'doudizhu' && state.phase === 'continue_vote') {
      for (let s = 0; s < n; s++) {
        if (state.phase === 'continue_vote' && isMyTurn(id, viewFor(mod, state, s), s)) {
          mod.handleMove({ action: 'continue_vote', vote: 'yes' }, state, s);
        }
      }
    } else if (state.phase === 'roundEnd' && (id === 'doudizhu' || id === 'paodekuai' || id === 'guandan')) {
      for (let s = 0; s < n; s++) {
        if (state.phase === 'roundEnd' && isMyTurn(id, viewFor(mod, state, s), s)) {
          mod.handleMove({ action: 'next_round' }, state, s);
        }
      }
    } else if (state.phase === 'settle' && id === 'blackjack') {
      for (let s = 0; s < n; s++) {
        if (state.phase === 'settle' && isMyTurn(id, viewFor(mod, state, s), s)) {
          mod.handleMove({ type: 'next' }, state, s);
        }
      }
    } else if (state.phase === 'reveal' && id === 'liarsdice') {
      for (let s = 0; s < n; s++) {
        if (state.phase === 'reveal' && isMyTurn(id, viewFor(mod, state, s), s)) {
          mod.handleMove({ type: 'next' }, state, s);
        }
      }
    } else if (typeof mod.onTimeout === 'function') {
      mod.onTimeout(state);
    } else {
      break;
    }
  }

  return checkedMoves;
}

test('isMyTurn agrees with accepted bot moves across all non-realtime games with bots', () => {
  const games = listTestableGames();
  assert.ok(games.length > 0, 'expected non-realtime games with bots');
  for (const { id, mod, botMod } of games) {
    runBotTurnCheck(id, mod, botMod, {}, 180);
  }
});

// The optional modes add their own waits (colour roulette, captain pick); several games so the rare ones come up.
test('isMyTurn agrees with accepted bot moves in the optional modes', () => {
  const modes = [
    ['tictactoe', { tttThree: true }], ['uno', { unoMercy: true }], ['battleship', { bsSkills: true }],
    ['chinesechess', { xqJieqi: true }], ['gomoku', { gkSkills: true }], ['connect4', { c4Pop: true, c4Bomb: true }],
    ['suikabattle', { suikaItems: true }],
  ];
  for (const [id, options] of modes) {
    const games = id === 'chinesechess' ? 1 : 15;
    for (let i = 0; i < games; i++) {
      runBotTurnCheck(id, require('../games/' + id), id === 'suikabattle' ? require('./suikabattle-player') : require('../bots/' + id), options, id === 'uno' ? 600 : 180);
    }
  }
});

test('isMyTurn handles turtlesoup chat mode and charades forehead mode', () => {
  runBotTurnCheck('turtlesoup', require('../games/turtlesoup'), require('../bots/turtlesoup'), { soupTalk: 'chat' }, 120);
  runBotTurnCheck('charades', require('../games/charades'), require('../bots/charades'), { charadesHold: 'forehead' }, 80);
});

test('isMyTurn and turnHint handle drawguess stage and whisper modes', () => {
  // Stage: choosing
  assert.strictEqual(isMyTurn('drawguess', { mode: 'stage', phase: 'choosing', drawerIndex: 1, winner: null }, 1), true);
  assert.strictEqual(isMyTurn('drawguess', { mode: 'stage', phase: 'choosing', drawerIndex: 1, winner: null }, 0), false);

  // Stage: playing (drawer, unanswered guesser, correct guesser)
  const stageDrawer = { mode: 'stage', phase: 'playing', drawerIndex: 0, winner: null, myTask: { type: 'stage', canDraw: true, correct: false } };
  const stageGuesser = { mode: 'stage', phase: 'playing', drawerIndex: 0, winner: null, myTask: { type: 'stage', canDraw: false, correct: false } };
  const stageCorrect = { mode: 'stage', phase: 'playing', drawerIndex: 0, winner: null, correct: { 1: true }, myTask: { type: 'stage', canDraw: false, correct: true } };
  assert.strictEqual(isMyTurn('drawguess', stageDrawer, 0), true);
  assert.strictEqual(isMyTurn('drawguess', stageGuesser, 1), true);
  assert.strictEqual(isMyTurn('drawguess', stageCorrect, 1), false);

  // Stage: round_result and gameover
  assert.strictEqual(isMyTurn('drawguess', { mode: 'stage', phase: 'round_result', drawerIndex: 0, winner: null }, 0), false);
  assert.strictEqual(isMyTurn('drawguess', { mode: 'stage', phase: 'round_result', drawerIndex: 0, winner: null }, 1), false);
  assert.strictEqual(isMyTurn('drawguess', { mode: 'stage', phase: 'gameover', drawerIndex: 0, winner: 0 }, 0), false);

  // Whisper: choosing
  const whisperChoose = { mode: 'whisper', phase: 'choosing', chain: [{ playerIndex: 2, type: 'draw', done: false }], winner: null };
  assert.strictEqual(isMyTurn('drawguess', whisperChoose, 2), true);
  assert.strictEqual(isMyTurn('drawguess', whisperChoose, 0), false);

  // Whisper: playing (before and after done)
  const whisperPlay = { mode: 'whisper', phase: 'playing', currentStep: 1, chain: [{ playerIndex: 0, done: true }, { playerIndex: 1, done: false }], winner: null };
  assert.strictEqual(isMyTurn('drawguess', whisperPlay, 1), true);
  assert.strictEqual(isMyTurn('drawguess', whisperPlay, 0), false);
  const whisperDone = { mode: 'whisper', phase: 'playing', currentStep: 1, chain: [{ playerIndex: 0, done: true }, { playerIndex: 1, done: true }], winner: null };
  assert.strictEqual(isMyTurn('drawguess', whisperDone, 1), false);

  // Whisper: reveal vote (before and after voting)
  assert.strictEqual(isMyTurn('drawguess', { mode: 'whisper', phase: 'reveal', votes: {}, winner: null }, 0), true);
  assert.strictEqual(isMyTurn('drawguess', { mode: 'whisper', phase: 'reveal', votes: { 0: 'match' }, winner: null }, 0), false);
  assert.strictEqual(isMyTurn('drawguess', { mode: 'whisper', phase: 'reveal', votes: { 0: 'match' }, winner: null }, 1), true);
  assert.match(turnHint('drawguess', { mode: 'whisper', phase: 'reveal' }, 0) || '', /vote_match/);

  // Whisper: round_result and gameover
  assert.strictEqual(isMyTurn('drawguess', { mode: 'whisper', phase: 'round_result', votes: {}, winner: null }, 0), false);
  assert.strictEqual(isMyTurn('drawguess', { mode: 'whisper', phase: 'gameover', votes: {}, winner: 1 }, 1), false);
});

test('isMyTurn handles acknowledgement phases without looping after ack', () => {
  // hearts passing
  assert.strictEqual(isMyTurn('hearts', { phase: 'passing', passDirection: 'left', myPassCards: null, passSubmitted: [1], winner: null }, 0), true);
  assert.strictEqual(isMyTurn('hearts', { phase: 'passing', passDirection: 'left', myPassCards: null, passSubmitted: [1], winner: null }, 1), false);
  assert.strictEqual(isMyTurn('hearts', { phase: 'passing', passDirection: 'left', myPassCards: ['2c', '3c', '4c'], passSubmitted: [], winner: null }, 0), false);

  // go9 scoring
  assert.strictEqual(isMyTurn('go9', { phase: 'scoring', accepted: [true, false], winner: null }, 0), false);
  assert.strictEqual(isMyTurn('go9', { phase: 'scoring', accepted: [true, false], winner: null }, 1), true);

  // codewords role & mole role
  assert.strictEqual(isMyTurn('codewords', { phase: 'role', wishes: { 0: true }, winner: null }, 0), false);
  assert.strictEqual(isMyTurn('codewords', { phase: 'role', wishes: { 0: true }, winner: null }, 1), true);
  assert.strictEqual(isMyTurn('mole', { phase: 'role', ready: [0], winner: null }, 0), false);
  assert.strictEqual(isMyTurn('mole', { phase: 'role', ready: [0], winner: null }, 1), true);

  // doudizhu continue_vote & roundEnd
  const ddVote = { phase: 'continue_vote', winner: null, continueVoting: { resolved: false, votes: ['yes'] } };
  assert.strictEqual(isMyTurn('doudizhu', ddVote, 0), false);
  assert.strictEqual(isMyTurn('doudizhu', ddVote, 1), true);
  assert.strictEqual(isMyTurn('doudizhu', { phase: 'roundEnd', winner: null }, 2), true);

  // guandan / paodekuai / blackjack / liarsdice
  assert.strictEqual(isMyTurn('guandan', { phase: 'roundEnd', continueReady: [true, false, false, false], winner: null }, 0), false);
  assert.strictEqual(isMyTurn('guandan', { phase: 'roundEnd', continueReady: [true, false, false, false], winner: null }, 1), true);
  assert.strictEqual(isMyTurn('paodekuai', { phase: 'roundEnd', winner: null }, 0), true);
  assert.strictEqual(isMyTurn('blackjack', { phase: 'settle', status: ['stand', 'out'], continueReady: [false, false], winner: null }, 0), true);
  assert.strictEqual(isMyTurn('blackjack', { phase: 'settle', status: ['stand', 'out'], continueReady: [false, false], winner: null }, 1), false);
  assert.strictEqual(isMyTurn('blackjack', { phase: 'settle', status: ['stand', 'stand'], continueReady: [true, false], winner: null }, 0), false);
  assert.strictEqual(isMyTurn('liarsdice', { phase: 'reveal', diceCounts: [3, 0], continueReady: [false, false], winner: null }, 0), true);
  assert.strictEqual(isMyTurn('liarsdice', { phase: 'reveal', diceCounts: [3, 0], continueReady: [false, false], winner: null }, 1), false);
  assert.strictEqual(isMyTurn('liarsdice', { phase: 'reveal', diceCounts: [3, 2], continueReady: [true, false], winner: null }, 0), false);

  // monopoly waiting phase is active for currentPlayer
  assert.strictEqual(isMyTurn('monopoly', { phase: 'waiting', currentPlayer: 1, eliminated: [false, false], winner: null }, 1), true);
  assert.strictEqual(isMyTurn('monopoly', { phase: 'waiting', currentPlayer: 1, eliminated: [false, false], winner: null }, 0), false);
  assert.strictEqual(isMyTurn('tictactoe', { phase: 'waiting', currentPlayer: 0, winner: null }, 0), false);
});
