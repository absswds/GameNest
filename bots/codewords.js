// bots/codewords.js — gives ideas from the word bank as clues, and picks the words that belong to one
const { botName } = require('./lib/bot-name');
const { getDifficulty } = require('./lib/difficulty');
const { toSimplified } = require('../games/lib/zh-variants');
const { WORDS, TAGS, wordIn, tagIn } = require('../games/lib/codewords-words');
const { BANKS, wordLang, fold } = require('../games/lib/word-langs');
const { clueError, teamOf } = require('../games/codewords');

exports.name = 'codewords';

// Traditional Chinese, the other kana or a missing accent count the same, as in clueError
const norm = (text) => fold(toSimplified(String(text || '').toLowerCase()));

// What a bot knows in one language: the ideas behind each word, and the ideas by name.
// People write clues in many ways, so whatever a clue is compared with goes through norm.
function book(lang) {
  const names = Object.fromEntries(Object.keys(TAGS).map((id) => [id, tagIn(id, lang)]));
  return {
    names,
    tagsOf: new Map(WORDS.map((w) => [wordIn(w, lang), w.tags])),
    normNames: Object.fromEntries(Object.entries(names).map(([id, name]) => [id, norm(name)])),
    normTagsOf: new Map(WORDS.map((w) => [norm(wordIn(w, lang)), w.tags])),
    tagByName: new Map(Object.entries(names).map(([id, name]) => [norm(name), id])),
  };
}
const BOOKS = Object.fromEntries(['zh', 'en', ...Object.keys(BANKS)].map((lang) => [lang, book(lang)]));

// How well a word on the board fits a clue: 0..1
function fit({ normNames, normTagsOf, tagByName }, word, clue) {
  const c = norm(clue), w = norm(word);
  const tags = normTagsOf.get(w) || [];
  const tag = tagByName.get(c);
  if (tag) return tags.includes(tag) ? 1 : 0;
  // A word of the bank as a clue ("lemon"): what they have in common
  const other = normTagsOf.get(c);
  if (other) return Math.min(0.9, 0.3 * tags.filter((t) => other.includes(t)).length);
  // Anything else: the same characters in the word or in the names of its ideas. That is all a bot understands.
  const zh = Array.from(c).filter((ch) => ch >= '\u4e00' && ch <= '\u9fff' && ch !== '的');
  // Korean and kana say little one by one: two in a row, or the start of a word in letters
  const start = /[a-z]/.test(c) ? 4 : 2;
  if (zh.length) {
    if (zh.some((ch) => w.includes(ch))) return 0.8;
    if (tags.some((t) => zh.some((ch) => normNames[t].includes(ch)))) return 0.6;
  } else if (c.length >= start && tags.some((t) => normNames[t].startsWith(c.slice(0, start)))) return 0.6;
  return 0;
}

function giveClue(state, me, level) {
  const team = teamOf(me), { names, tagsOf } = BOOKS[wordLang(state)];
  const used = new Set(state.turns.map((t) => norm(t.word)));
  const closed = state.words.map((word, i) => ({ word, color: state.key[i], open: state.open[i] })).filter((c) => !c.open);
  const cands = [];
  for (const [id, word] of Object.entries(names)) {
    if (clueError(state, word)) continue;
    const hit = closed.filter((c) => (tagsOf.get(c.word) || []).includes(id));
    const mine = hit.filter((c) => c.color === team).length;
    if (!mine) continue;
    const theirs = hit.filter((c) => c.color === 1 - team).length, grey = hit.filter((c) => c.color === 2).length, trap = hit.some((c) => c.color === 3);
    // Easy bots see their own words and little else
    const care = level === 'easy' ? 0.3 : level === 'normal' ? 0.7 : 1;
    const score = Math.min(mine, 4) - care * (1.1 * theirs + 0.7 * grey + (trap ? 3 : 0)) + Math.random() * (level === 'hard' ? 0.1 : level === 'normal' ? 1.4 : 1.8);
    // An idea given before comes back only when nothing new is left, or two teams of bots would pass forever
    cands.push({ word, n: Math.min(mine, 4), score: used.has(norm(word)) ? score - 100 : score });
  }
  cands.sort((a, b) => b.score - a.score);
  if (cands.length) return { type: 'clue', word: cands[0].word, n: cands[0].n };
  const any = Object.values(names).find((w) => !clueError(state, w));
  return { type: 'clue', word: any, n: 1 };
}

function guess(state, me, level) {
  const team = teamOf(me), turn = state.turns[state.turns.length - 1], known = BOOKS[wordLang(state)];
  const slip = level === 'easy' ? 0.45 : level === 'normal' ? 0.3 : 0;
  let best = -1, top = 0;
  state.words.forEach((word, i) => {
    if (state.open[i]) return;
    const now = fit(known, word, turn.word);
    if (!now) return;
    let s = now + Math.random() * (0.05 + slip);
    if (level !== 'easy') for (const t of state.turns.slice(0, -1)) {
      const f = fit(known, word, t.word);
      if (!f) continue;
      // Left over from an earlier clue of ours: likely ours. Meant by the others: likely theirs.
      const missed = t.n - t.picks.filter((x) => x.color === t.team).length;
      if (missed > 0) s += (t.team === team ? 0.3 : -0.3) * f;
    }
    if (s > top) { top = s; best = i; }
  });
  // A bot that repeats a clue which fits nothing has run out of ideas: turn any card over, so that the game ends
  const stuck = best < 0 && !state.flips && (state._bots || []).includes(turn.by) && state.turns.slice(0, -1).some((t) => t.team === team && t.word === turn.word);
  if (stuck) {
    const closed = state.words.map((_, i) => i).filter((i) => !state.open[i]);
    return { type: 'guess', cell: closed[Math.floor(Math.random() * closed.length)] };
  }
  const found = state.flips;
  if (best < 0 || found >= turn.n) return { type: 'end' };
  return { type: 'guess', cell: best };
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex),
  getMove(state) {
    const level = getDifficulty(state);
    if (state.phase === 'role') return { type: 'role', chief: false };
    if (state.phase === 'clue') return giveClue(state, playerIndex, level);
    return guess(state, playerIndex, level);
  },
});
