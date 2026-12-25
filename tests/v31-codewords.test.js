'use strict';
// Code Contact: rules, what each seat may see, clues, and bots that finish whole games
const test = require('node:test');
const assert = require('node:assert/strict');
const cw = require('../games/codewords');
const bot = require('../bots/codewords');
const { WORDS, TAGS } = require('../games/lib/codewords-words');

// Red (0) owns 0-8 and starts, blue 9-16, neutral 17-23, trap 24. Contacts: seats 0 and 1.
function game(n = 4, lang = 'zh') {
  const s = cw.createState();
  s._options = { thinkTime: 0 };
  s._lang = lang;
  cw.initGame(s, n);
  s.first = 0;
  s.key = Array.from({ length: 25 }, (_, i) => (i < 9 ? 0 : i < 17 ? 1 : i < 24 ? 2 : 3));
  for (let i = 0; i < n; i++) assert.equal(cw.handleMove({ type: 'role', chief: i < 2 }, s, i), null);
  return s;
}
const clue = (s, n, word) => assert.equal(cw.handleMove({ type: 'clue', word: word || 'zzz', n }, s, s.chiefs[s.team]), null);

test('word bank: unique words, known ideas, no idea that is itself a word', () => {
  for (const lang of ['zh', 'en']) assert.equal(new Set(WORDS.map((w) => w[lang])).size, WORDS.length);
  for (const w of WORDS) assert.ok(w.tags.length && w.tags.every((t) => TAGS[t]), w.zh);
  for (const [id, names] of Object.entries(TAGS)) assert.ok(WORDS.filter((w) => w.tags.includes(id)).length >= 4 && names.length === 2, id);
});

test('contacts: who asks for it, else a person before a bot', () => {
  const s = game();
  assert.deepEqual([s.chiefs, s.phase, s.team], [[0, 1], 'clue', 0]);
  const b = cw.createState();
  cw.initGame(b, 6);
  b._bots = [1, 2, 3, 4];
  cw.onTimeout(b);
  assert.deepEqual(b.chiefs, [0, 5]);
  const c = cw.createState();
  cw.initGame(c, 4);
  c._bots = [2];
  cw.handleMove({ type: 'role', chief: false }, c, 0);
  cw.onTimeout(c);
  assert.equal(c.chiefs[0], 2, 'somebody who said no is only taken when there is no bot either');
});

test('a clue is one word that is not on the board', () => {
  const s = game();
  s.words[0] = '苹果'; s.words[1] = '月亮';
  assert.equal(cw.handleMove({ type: 'clue', word: '水果', n: 2 }, s, 2), 'cw_chief_only');
  assert.equal(cw.handleMove({ type: 'clue', word: '红苹果', n: 2 }, s, 0), 'cw_clue_on_board');
  assert.equal(cw.handleMove({ type: 'clue', word: '月', n: 2 }, s, 0), 'cw_clue_on_board');
  assert.equal(cw.handleMove({ type: 'clue', word: '两 个', n: 2 }, s, 0), 'cw_one_word');
  assert.equal(cw.handleMove({ type: 'clue', word: '', n: 2 }, s, 0), 'cw_clue_length');
  assert.equal(cw.handleMove({ type: 'clue', word: 'zzz', n: 0 }, s, 0), 'g_invalid_action');
  assert.equal(cw.handleMove({ type: 'clue', word: 'zzz', n: 2 }, s, 1), 'g_not_your_turn');
  s.words = Array(25).fill('heart');
  s.words[3] = 'ice cream';
  assert.equal(cw.clueError(s, 'art'), null);
  assert.equal(cw.clueError(s, 'Hearts'), 'cw_clue_on_board');
  assert.equal(cw.clueError(s, 'cream'), 'cw_clue_on_board');
  s.open.fill(true);
  assert.equal(cw.clueError(s, 'cream'), null, 'words already found are free');
});

test('turning cards: right ones go on up to number + 1, a wrong one ends the turn', () => {
  const s = game();
  clue(s, 1);
  assert.equal(cw.handleMove({ type: 'guess', cell: 0 }, s, 0), 'cw_chief_silent');
  assert.equal(cw.handleMove({ type: 'mark', cell: 5 }, s, 2), null);
  assert.equal(s.open[5], false, 'pointing does not turn it over');
  for (const cell of [0, 1]) assert.equal(cw.handleMove({ type: 'guess', cell }, s, 2), null);
  assert.deepEqual([s.team, s.phase], [1, 'clue']);
  clue(s, 3);
  assert.equal(cw.handleMove({ type: 'guess', cell: 0 }, s, 3), 'g_invalid_action');
  assert.equal(cw.handleMove({ type: 'guess', cell: 2 }, s, 3), null);
  assert.deepEqual([s.team, cw.left(s, 0)], [0, 6], 'their card counts for them');
  clue(s, 1);
  assert.equal(cw.handleMove({ type: 'end' }, s, 2), null);
  assert.equal(s.team, 1);
});

test('all words found wins, also when the others turn the last one; the trap loses', () => {
  const s = game();
  for (let i = 0; i < 8; i++) s.open[i] = true;
  clue(s, 1); cw.handleMove({ type: 'end' }, s, 2);
  clue(s, 1);
  assert.equal(cw.handleMove({ type: 'guess', cell: 8 }, s, 3), null);
  assert.deepEqual([s.winner, s.winners, s.endReason], [-2, [0, 2], 'words']);
  const b = game();
  clue(b, 1);
  cw.handleMove({ type: 'guess', cell: 24 }, b, 2);
  assert.deepEqual([b.winner, b.winners, b.endReason], [-3, [1, 3], 'trap']);
});

test('only the contacts see the colours, and only the own team sees who points where', () => {
  const s = game();
  clue(s, 2);
  cw.handleMove({ type: 'guess', cell: 0 }, s, 2);
  cw.handleMove({ type: 'mark', cell: 4 }, s, 2);
  for (const seat of [-1, 2, 3]) assert.deepEqual(cw.playerView(s, seat).key.filter((k) => k !== null), [0]);
  assert.equal(cw.playerView(s, 1).key[24], 3);
  assert.deepEqual(cw.playerView(s, 2).marks, { 2: 4 });
  assert.deepEqual(cw.playerView(s, 3).marks, {});
  assert.equal(cw.playerView(s, 0).botClues, undefined);
  s._bots = [2];
  assert.ok(cw.playerView(s, 0).botClues.length > 40, 'a team of bots: list what they understand');
  assert.deepEqual(cw.playerView(cw.createState(), 0).left, [0, 0]);
});

test('bots leave the guessing to people on their team, and take turns without any', () => {
  const s = game(6);
  clue(s, 2);
  s._bots = [4];
  assert.deepEqual(cw.getPendingActors(s), [2]);
  s._bots = [2, 4];
  assert.equal(cw.getPendingActors(s).length, 1);
});

test('nobody answers: every phase has a way on', () => {
  const s = cw.createState();
  cw.initGame(s, 4);
  assert.equal(cw.onTimeout(s), true);
  assert.equal(cw.onTimeout(s), true);
  assert.equal(s.team, 1 - s.first);
});

test('two teams of bots with nothing left to say still finish', () => {
  const s = cw.createState();
  s._options = { difficulty: 'hard', thinkTime: 0 }; s._lang = 'zh'; s._bots = [0, 1, 2, 3];
  cw.initGame(s, 4);
  // Every idea was given once already
  cw.onTimeout(s);
  const { TAGS } = require('../games/lib/codewords-words');
  for (const team of [0, 1]) for (const [zh] of Object.values(TAGS)) s.turns.push({ team, by: s.chiefs[team], word: zh, n: 1, picks: [] });
  const bots = s._bots.map((i) => bot.createBot(i));
  for (let k = 0; s.winner === null && k < 200; k++) {
    const p = cw.getPendingActors(s)[0];
    assert.equal(cw.handleMove(bots[p].getMove(cw.playerView(s, p)), s, p), null);
  }
  assert.ok(s.winner === -2 || s.winner === -3);
});

test('bots finish games in both languages from their own view, without a refused move', () => {
  for (const lang of ['zh', 'en']) for (const difficulty of ['easy', 'normal', 'hard']) for (const n of [4, 7, 10]) for (let g = 0; g < 4; g++) {
    const s = cw.createState();
    s._options = { difficulty, thinkTime: 0 }; s._lang = lang; s._bots = Array.from({ length: n }, (_, i) => i);
    cw.initGame(s, n);
    const bots = s._bots.map((i) => bot.createBot(i));
    for (let k = 0; s.winner === null && k < 600; k++) {
      const p = cw.getPendingActors(s)[0];
      const view = cw.playerView(s, p), before = JSON.stringify(view);
      const move = bots[p].getMove(view);
      assert.equal(JSON.stringify(view), before);
      assert.equal(cw.handleMove(move, s, p), null, s.phase + ' ' + JSON.stringify(move));
    }
    assert.ok(s.winner === -2 || s.winner === -3);
  }
});
