'use strict';
// The Mole: rules, what each seat may see, and bots that finish whole games
const test = require('node:test');
const assert = require('node:assert/strict');
const mole = require('../games/mole');
const bot = require('../bots/mole');

function game(roles, opts) {
  const s = mole.createState();
  s._options = { thinkTime: 0, ...opts };
  mole.initGame(s, roles.length);
  s.roles = roles.slice();
  s.leader = 0;
  return s;
}
const FIVE = ['informant', 'crew', 'crew', 'mole', 'mole'];
const start = (s) => { for (let i = 0; i < s.numPlayers; i++) assert.equal(mole.handleMove({ type: 'ready' }, s, i), null); };
const send = (s, team) => assert.equal(mole.handleMove({ type: 'send', team }, s, s.leader), null);
const vote = (s, yes) => { for (let i = 0; i < s.numPlayers; i++) assert.equal(mole.handleMove({ type: 'vote', ok: i < yes }, s, i), null); };
const cards = (s, fails) => { for (const i of s.team.slice()) assert.equal(mole.handleMove({ type: 'mission', ok: !fails.includes(i) }, s, i), null); };
function mission(s, team, fails = []) { send(s, team); vote(s, s.numPlayers); cards(s, fails); }

test('deal: the right number of moles for 5-10 players, always one informant, extra roles by option', () => {
  for (let n = 5; n <= 10; n++) for (const moleSetup of ['auto', 'few', 'more', 'all']) {
    const s = mole.createState(); s._options = { moleSetup }; mole.initGame(s, n);
    assert.equal(s.roles.length, n);
    assert.equal(s.roles.filter(mole.isMole).length, mole.MOLES[n]);
    assert.equal(s.roles.filter((r) => r === 'informant').length, 1);
    const extra = moleSetup === 'more' || moleSetup === 'all' || (moleSetup === 'auto' && n >= 7);
    assert.equal(s.roles.includes('guard') && s.roles.includes('decoy'), extra);
    assert.equal(s.roles.includes('sleeper'), moleSetup === 'all' && n >= 7);
  }
});

test('a team needs more than half the votes; the leader moves on; five refusals end the game', () => {
  const s = game(FIVE); start(s);
  assert.equal(mole.handleMove({ type: 'send', team: [0, 1] }, s, 1), 'ml_not_leader');
  assert.equal(mole.handleMove({ type: 'send', team: [0] }, s, 0), 'ml_team_size');
  assert.equal(mole.handleMove({ type: 'send', team: [0, 0] }, s, 0), 'g_invalid_action');
  assert.equal(mole.handleMove({ type: 'pick', team: [0] }, s, 0), null);
  assert.deepEqual(s.team, [0]);
  send(s, [0, 1]); vote(s, 2);
  assert.deepEqual([s.phase, s.leader, s.refused], ['team', 1, 1]);
  for (let k = 0; k < 4; k++) { send(s, [0, 1]); vote(s, 2); }
  assert.deepEqual([s.winner, s.endReason, s.winners], [-3, 'refused', [3, 4]]);
});

test('only a mole may spoil a mission; three spoiled missions win for the moles', () => {
  const s = game(FIVE); start(s);
  send(s, [1, 3]); vote(s, 3);
  assert.equal(mole.handleMove({ type: 'mission', ok: false }, s, 1), 'ml_crew_cannot_fail');
  assert.equal(mole.handleMove({ type: 'mission', ok: true }, s, 2), 'ml_not_in_team');
  cards(s, [3]);
  assert.deepEqual([s.missions[0].ok, s.missions[0].fails, s.leader, s.round], [false, 1, 1, 1]);
  mission(s, [0, 1, 3], [3]); mission(s, [1, 3], [3]);
  assert.deepEqual([s.winner, s.endReason], [-3, 'missions']);
});

test('with seven or more players the fourth mission takes two fail cards', () => {
  const s = game(['informant', 'guard', 'crew', 'crew', 'mole', 'decoy', 'mole']); start(s);
  mission(s, [0, 1]); mission(s, [0, 1, 4], [4]); mission(s, [0, 1, 2]);
  mission(s, [0, 1, 2, 4], [4]);
  assert.equal(s.missions[3].ok, true);
  assert.equal(s.phase, 'guess');
});

test('after three clean missions the moles win only by naming the informant', () => {
  for (const [target, winner] of [[0, -3], [1, -2]]) {
    const s = game(FIVE); start(s);
    mission(s, [0, 1]); mission(s, [0, 1, 2]); mission(s, [0, 1]);
    assert.equal(s.phase, 'guess');
    assert.deepEqual(mole.getPendingActors(s), [3]);
    assert.equal(mole.handleMove({ type: 'guess', target }, s, 4), 'ml_not_guesser');
    assert.equal(mole.handleMove({ type: 'guess', target: 4 }, s, 3), 'g_invalid_action');
    assert.equal(mole.handleMove({ type: 'guess', target }, s, 3), null);
    assert.equal(s.winner, winner);
    assert.deepEqual(s.winners, winner === -3 ? [3, 4] : [0, 1, 2]);
  }
});

test('each seat sees what its role knows and nothing more', () => {
  const s = game(['informant', 'guard', 'crew', 'crew', 'mole', 'decoy', 'sleeper']);
  const known = (i) => mole.playerView(s, i).known.map((k) => k.seat + k.as);
  assert.deepEqual(known(0), ['4mole', '5mole'], 'the informant does not see the sleeper');
  assert.deepEqual(known(1), ['0maybe', '5maybe']);
  assert.deepEqual(known(2), []);
  assert.deepEqual(known(4), ['5mole', '6mole']);
  start(s); send(s, [2, 4]);
  mole.handleMove({ type: 'vote', ok: false }, s, 4);
  for (const seat of [-1, 2, 3]) {
    const v = mole.playerView(s, seat);
    assert.deepEqual(v.roles.filter((r, i) => r && i !== seat), []);
    assert.deepEqual([v.votes, v.voted], [{}, [4]]);
  }
  for (const i of [0, 1, 2, 3, 5, 6]) mole.handleMove({ type: 'vote', ok: true }, s, i);
  mole.handleMove({ type: 'mission', ok: false }, s, 4);
  const v = mole.playerView(s, 2);
  assert.deepEqual([v.cards, v.played], [{}, [4]]);
  assert.deepEqual(mole.playerView(mole.createState(), 0).known, []);
});

test('late players do not stall the game: every phase has a way on', () => {
  const s = game(FIVE);
  for (let k = 0; k < 100 && s.winner === null; k++) assert.equal(mole.onTimeout(s), true);
  assert.equal(s.winner, -2, 'nobody spoiled anything and the guess ran out');
});

test('bots finish games from their own view, without a refused move', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) for (const n of [5, 7, 10]) for (let g = 0; g < 3; g++) {
    const s = mole.createState(); s._options = { difficulty, thinkTime: 0, moleSetup: ['few', 'more', 'all'][g] };
    mole.initGame(s, n);
    const bots = Array.from({ length: n }, (_, i) => bot.createBot(i));
    for (let k = 0; s.winner === null && k < 1000; k++) {
      const p = mole.getPendingActors(s)[0];
      const view = mole.playerView(s, p), before = JSON.stringify(view);
      const move = bots[p].getMove(view);
      assert.equal(JSON.stringify(view), before);
      assert.equal(mole.handleMove(move, s, p), null, s.phase + ' ' + JSON.stringify(move));
    }
    assert.ok(s.winner === -2 || s.winner === -3);
  }
});
