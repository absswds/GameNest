'use strict';
// Code Contact: the clues offered to a contact are all allowed, and bots understand every way to write a clue
const test = require('node:test');
const assert = require('node:assert/strict');
const cw = require('../games/codewords');
const bot = require('../bots/codewords');
const { WORDS, wordIn } = require('../games/lib/codewords-words');

// Seat 2, a bot, has to guess; `target` is the only card that has anything to do with animals, the sea or sport
function guessState(target, clue, lang) {
  const plain = WORDS.filter((w) => !w.tags.some((t) => ['animal', 'sea', 'sport'].includes(t))).slice(0, 24);
  return Object.assign(cw.createState(), lang, {
    phase: 'guess', numPlayers: 4, chiefs: [0, 1], team: 0, first: 0,
    words: [WORDS.find((w) => w.en === target), ...plain].map((w) => wordIn(w, lang._wordLang || lang._lang)),
    key: [0, ...Array(24).fill(2)], open: Array(25).fill(false),
    clue: { word: clue, n: 1 }, turns: [{ team: 0, by: 0, word: clue, n: 1, picks: [] }],
    _bots: [2], _options: { difficulty: 'hard' },
  });
}

test('the clues offered to the contact of a bot team are all accepted', () => {
  for (const [lang, card, blocked] of [['zh', '动物园', '动物'], ['en', 'red envelope', 'red']]) {
    const s = Object.assign(cw.createState(), { _lang: lang, _bots: [2] });
    cw.initGame(s, 4);
    Object.assign(s, { phase: 'clue', chiefs: [0, 1], team: 0 });
    s.words[0] = card;
    const offered = cw.playerView(s, 0).botClues;
    assert.ok(offered.length > 40);
    assert.ok(!offered.includes(blocked));
    for (const word of offered) assert.equal(cw.clueError(s, word), null, word);
  }
});

test('a bot understands Traditional Chinese, a missing accent and the other kana', () => {
  for (const [lang, target, clue] of [
    [{ _lang: 'zh' }, 'tiger', '動物'],
    [{ _lang: 'en', _wordLang: 'es' }, 'whale', 'oceano'],
    [{ _lang: 'en', _wordLang: 'ja' }, 'football', 'すぽーつ'],
  ]) assert.deepEqual(bot.createBot(2).getMove(guessState(target, clue, lang)), { type: 'guess', cell: 0 }, clue);
});

test('a bot sees the characters a clue shares with an idea, also where Japanese writes them the old way', () => {
  for (const [lang, clue] of [[{ _lang: 'zh' }, '動起來'], [{ _lang: 'en', _wordLang: 'ja' }, '動く']]) {
    assert.deepEqual(bot.createBot(2).getMove(guessState('tiger', clue, lang)), { type: 'guess', cell: 0 }, clue);
  }
});
