const test = require('node:test');
const assert = require('node:assert/strict');
const dg = require('../games/drawguess');
const ek = require('../games/exploding-kittens');
const ww = require('../games/werewolf');

test('drawguess whisper: what a player hands in is checked, but a long drawing is kept whole', () => {
  const s = dg.createState();
  s._options = { mode: 'whisper', wordChoices: 1, customWords: 'SecretAlpha, SecretBeta' };
  dg.initGame(s, 2);
  // Anything but a list of strokes made every client throw at the reveal
  assert.equal(dg.handleMove({ type: 'submit', content: 'not-an-array' }, s, 0), 'g_invalid_action');
  assert.equal(s.chain[0].done, false);

  // One stroke that fills an area without lifting the finger easily has thousands of points
  const pts = Array.from({ length: 5000 }, (_, i) => ({ x: i % 200, y: Math.floor(i / 200) }));
  const drawing = [{ color: '#000', width: 3, pts }, 'bad', { pts: [{ x: 1, y: 1 }] }, { color: '#000', width: 2, pts: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }];
  assert.equal(dg.handleMove({ type: 'submit', content: drawing }, s, 0), null);
  assert.deepEqual(s.chain[0].content.map((k) => k.pts.length), [5000, 2]);

  assert.equal(dg.handleMove({ type: 'submit', content: { bad: 1 } }, s, 1), 'dg_content_empty');
  assert.equal(dg.handleMove({ type: 'submit', content: '   ' }, s, 1), 'dg_content_empty');
  assert.equal(dg.handleMove({ type: 'submit', content: '  ' + 'a'.repeat(80) + '  ' }, s, 1), null);
  assert.equal(s.chain[1].content, 'a'.repeat(60));

  // The custom words of the rounds to come stay hidden at the reveal
  assert.equal(s.phase, 'reveal');
  assert.equal(dg.playerView(s, 0)._options, undefined);
});

test('exploding-kittens: a refused steal is not announced as played', () => {
  const s = ek.createState();
  ek.initGame(s, 3);
  s.hands[0].push({ type: 'favor', id: 'test-favor' }, { type: 'steal', id: 'test-steal' });
  s.alive[2] = false;

  const prevSeq = s.actionSeq;
  const prevAction = s.lastAction;

  for (const id of ['test-favor', 'test-steal']) {
    assert.equal(ek.handleMove({ cardId: id, targetPlayer: 0 }, s, 0), 'ek_must_target_player');
    assert.equal(ek.handleMove({ cardId: id, targetPlayer: undefined }, s, 0), 'ek_must_target_player');
    assert.equal(ek.handleMove({ cardId: id, targetPlayer: 2 }, s, 0), 'ek_target_out');
    assert.equal(ek.handleMove({ cardId: id, targetPlayer: -1 }, s, 0), 'ek_target_out');
    assert.equal(ek.handleMove({ cardId: id, targetPlayer: 99 }, s, 0), 'ek_target_out');
    assert.equal(s.actionSeq, prevSeq);
    assert.equal(s.lastAction, prevAction);
    assert.ok(s.hands[0].some((c) => c.id === id));
    assert.ok(!s.discard.some((c) => c.id === id));
  }

  assert.equal(ek.handleMove({ cardId: 'test-steal', targetPlayer: 1 }, s, 0), null);
  assert.equal(s.actionSeq, prevSeq + 1);
  assert.equal(s.lastAction.type, 'steal');
});

test('werewolf: a run-off with nobody left to vote is settled at once', () => {
  const s = ww.createState();
  s._options = { sheriff: false, discussTime: 0 };
  ww.initGame(s, 6);
  s.roles = ['wolf', 'wolf', 'seer', 'witch', 'villager', 'villager'];
  s.alive = [true, false, true, false, true, false];
  s.day = 1;
  s.phase = 'vote';
  s.voteKind = 'exile';
  s.votePk = false;
  s.voteCandidates = [0, 2, 4];
  s.voters = [0, 2, 4];
  s.votes = {};

  assert.equal(ww.handleMove({ type: 'vote', target: 2 }, s, 0), null);
  assert.equal(ww.handleMove({ type: 'vote', target: 4 }, s, 2), null);
  assert.equal(ww.handleMove({ type: 'vote', target: 0 }, s, 4), null);
  assert.equal(s.phase, 'speech');
  assert.equal(s.speechKind, 'pk');

  while (s.phase === 'speech') {
    assert.equal(ww.handleMove({ type: 'end_speech' }, s, s.speakers[s.speakerPos]), null);
  }

  assert.equal(s.phase, 'night_wolf');
  assert.ok(s.log.some((entry) => entry.day === 1 && entry.t === 'no_exile'));
});

test('quizrace, turtlesoup: the time left is sent as a duration, the clocks of the players may be off', () => {
  for (const id of ['quizrace', 'turtlesoup']) {
    const mod = require('../games/' + id);
    const s = mod.createState();
    s._options = {};
    mod.initGame(s, 3);
    s.deadline = Date.now() + 9000;
    const { msLeft } = mod.playerView(s, 1);
    assert.ok(msLeft > 8000 && msLeft <= 9000, id + ': ' + msLeft);
    s.deadline = 0;
    assert.equal(mod.playerView(s, 1).msLeft, 0);
  }
});
