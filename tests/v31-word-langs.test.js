'use strict';
// Word banks in the languages beside Chinese and English: games/lib/word-langs.js and games/lib/words/.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { BANKS, wordLang, entry } = require('../games/lib/word-langs');
const SERVER_LANGS = fs.readdirSync(path.join(__dirname, '..', 'lang')).map((f) => f.match(/^server-(\w+)\.js$/)).filter(Boolean).map((m) => m[1]);
const { WORDS, TAGS } = require('../games/lib/codewords-words');
const { CATEGORIES, getWords } = require('../games/lib/charades-words');
const drawguess = require('../games/drawguess');
const codewords = require('../games/codewords');
const { createBot } = require('../bots/codewords');

const SCRIPT = { ja: /[\u3041-\u30ff\u4e00-\u9fff]/, ko: /[\uac00-\ud7a3]/, es: /[a-záéíóúñü]/i };
const room = (id, options) => ({ _lang: id === 'zh' ? 'zh' : 'en', _wordLang: id, _options: options || {} });

test('the room language picks the bank; one without a bank gets English', () => {
  for (const id of Object.keys(BANKS)) assert.equal(wordLang(room(id)), id);
  assert.deepEqual([wordLang(room('zh')), wordLang(room('en')), wordLang(room('fr')), wordLang({ _lang: 'en' }), wordLang({}), wordLang(room('constructor'))], ['zh', 'en', 'en', 'en', 'zh', 'en']);
  for (const id of SERVER_LANGS) assert.ok(id === 'zh' || id === 'en' || BANKS[id], `no words for ${id}`);
});

test('every bank is complete and has no word twice', () => {
  for (const [id, bank] of Object.entries(BANKS)) {
    assert.deepEqual(Object.keys(bank.drawguess), Object.keys(require('../games/drawguess-words')));
    assert.deepEqual(Object.keys(bank.charades), CATEGORIES);
    assert.deepEqual(Object.keys(bank.codewords).sort(), WORDS.map((w) => w.en).sort());
    assert.deepEqual(Object.keys(bank.tags), Object.keys(TAGS));
    const lists = [...Object.values(bank.drawguess), ...Object.values(bank.charades), Object.values(bank.codewords), Object.values(bank.tags)];
    for (const list of lists) {
      const words = list.map((t) => entry(t).word.toLowerCase());
      assert.equal(new Set(words).size, words.length, `${id}: ${words.filter((w, i) => words.indexOf(w) !== i)}`);
      assert.ok(list.length >= 40 && words.every((w) => w && w === w.trim()));
      const other = words.filter((w) => !SCRIPT[id].test(w));
      assert.ok(other.length <= 1, `${id}: ${other}`); // KTX, BBQ
    }
    for (const tag of Object.values(bank.tags)) assert.ok(!/[\s,，、.。;；/]/.test(tag), `${id}: a clue is one word: ${tag}`);
  }
});

test('Draw and Guess: the words are in the room language, and another way to write one counts', () => {
  const guess = (id, word, said) => {
    const st = Object.assign(drawguess.createState(), room(id, { mode: 'stage', wordChoices: 1 }));
    drawguess.initGame(st, 3);
    assert.ok(SCRIPT[id].test(st.word), st.word);
    st.word = word;
    return drawguess.handleMove({ type: 'stage_guess', text: said }, st, (st.drawerIndex + 1) % 3) === null;
  };
  for (const [id, word, said] of [['ja', 'ネコ', '猫'], ['ja', 'ネコ', 'ねこ'], ['ja', '望遠鏡', 'ぼうえんきょう'], ['ko', '휴대폰', '핸드폰'], ['ko', '생일 케이크', '생일케이크'],
    ['es', 'León', 'leon'], ['es', 'Coche', 'el coche'], ['es', 'Móvil', 'celular']]) assert.ok(guess(id, word, said), `${word} = ${said}`);
  for (const [id, word, said] of [['ja', 'ネコ', 'イヌ'], ['ko', '휴대폰', '전화'], ['es', 'León', 'el'], ['es', 'León', 'Lechón']]) assert.ok(!guess(id, word, said), `${word} is not ${said}`);
});

test('Charades: every pack in every language', () => {
  for (const id of Object.keys(BANKS)) {
    for (const pack of CATEGORIES) assert.ok(getWords(pack, id).length >= 60 && getWords(pack, id).filter((w) => SCRIPT[id].test(w)).length >= 60);
    assert.equal(getWords('mix', id).length, CATEGORIES.reduce((n, c) => n + getWords(c, id).length, 0));
  }
});

test('Code Contact: a clue may not give a card away, in any script', () => {
  const s = Object.assign(codewords.createState(), room('ja'));
  codewords.initGame(s, 4);
  const board = (id, ...words) => { s._wordLang = id; s.words = [...words, ...Array(25 - words.length).fill('〇〇〇')]; s.open = Array(25).fill(false); };
  board('ja', 'ネコ');
  for (const w of ['ネコ', 'ねこ', '猫', '子猫']) assert.equal(codewords.clueError(s, w), 'cw_clue_on_board', w);
  assert.equal(codewords.clueError(s, 'ペット'), null);
  board('ko', '소', '비행기');
  assert.equal(codewords.clueError(s, '비행기'), 'cw_clue_on_board');
  assert.equal(codewords.clueError(s, '소'), 'cw_clue_on_board');
  assert.equal(codewords.clueError(s, '소리'), null, 'one syllable is in too many words');
  board('es', 'león', 'reloj de arena');
  for (const w of ['León', 'leon', 'leones', 'reloj']) assert.equal(codewords.clueError(s, w), 'cw_clue_on_board', w);
  assert.equal(codewords.clueError(s, 'deporte'), null);
});

test('Code Contact: bots play whole games in every language and understand each other', () => {
  for (const id of ['zh', 'en', ...Object.keys(BANKS)]) {
    let right = 0, all = 0;
    for (let game = 0; game < 10; game++) {
      const s = Object.assign(codewords.createState(), room(id, { difficulty: 'hard' }), { _bots: [0, 1, 2, 3] });
      codewords.initGame(s, 4);
      const bots = [0, 1, 2, 3].map(createBot);
      for (let guard = 0; guard < 400 && s.winner === null; guard++) {
        const p = codewords.getPendingActors(s)[0];
        const view = codewords.playerView(s, p);
        const move = bots[p].getMove(view);
        assert.equal(codewords.handleMove(move, s, p), null, `${id} ${JSON.stringify(move)}`);
      }
      assert.notEqual(s.winner, null, `${id}: the game ends`);
      for (const t of s.turns) for (const pick of t.picks) { all++; if (pick.color === t.team) right++; }
    }
    assert.ok(right / all > 0.6, `${id}: ${right} of ${all} picks were right`);
  }
});

test('Draw and Guess: own words with a space in them stay whole', () => {
  const pool = (customWords) => {
    const st = Object.assign(drawguess.createState(), room('es', { mode: 'stage', categories: ['animal'], customWords }));
    drawguess.initGame(st, 3);
    return st._wordPool;
  };
  const listed = pool('pizza con piña, tarta\nabuela en patines');
  for (const w of ['pizza con piña', 'tarta', 'abuela en patines']) assert.ok(listed.includes(w), w);
  assert.ok(!listed.includes('con'));
  assert.ok(pool('uno dos').includes('dos'), 'without commas or lines, spaces separate');
});

const undercover = require('../games/undercover');
const { MORE, getPairsForWord } = require('../games/undercover-words');
const undercoverBot = require('../bots/undercover').createBot;

test('Undercover: every pair has lines for bots that do not say the word', () => {
  assert.deepEqual(Object.keys(MORE), Object.keys(BANKS));
  for (const [id, bank] of Object.entries(MORE)) {
    assert.ok(bank.blank.length >= 8 && bank.pairs.length >= 40);
    for (const d of [1, 2, 3]) assert.ok(bank.pairs.filter((p) => p.diff === d).length >= 8, `${id} diff ${d}`);
    const words = bank.pairs.flatMap((p) => [p.a, p.b]);
    assert.equal(new Set(words).size, words.length, `${id}: a word in two pairs`);
    for (const p of bank.pairs) {
      const lines = [...p.shared, ...p.hintsA, ...p.hintsB];
      assert.deepEqual([p.shared.length, p.hintsA.length, p.hintsB.length, new Set(lines).size], [3, 5, 5, 13], `${id} ${p.a}`);
      for (const line of [...lines, ...bank.blank]) assert.ok(line.length <= 30 && SCRIPT[id].test(line), `${id}: ${line}`);
      for (const line of lines) for (const w of [p.a, p.b]) assert.ok(!line.toLowerCase().includes(w.toLowerCase()), `${id}: ${line} says ${w}`);
    }
  }
});

test('Undercover: bots play whole games in every language without a refused move', () => {
  for (const id of Object.keys(BANKS)) for (const difficulty of ['easy', 'normal', 'hard']) for (let game = 0; game < 12; game++) {
    const n = 4 + (game % 4);
    const s = Object.assign(undercover.createState(), room(id, { difficulty, talkMode: 'chat', blank: game % 3 === 0 }));
    undercover.initGame(s, n);
    assert.equal(getPairsForWord(s.civWord, id).length, 1);
    const bots = Array.from({ length: n }, (_, i) => undercoverBot(i));
    for (let guard = 0; guard < 500 && s.winner === null; guard++) {
      const p = undercover.getPendingActors(s)[0];
      if (p === undefined) { undercover.onTimeout(s); continue; }
      const move = bots[p].getMove(undercover.playerView(s, p));
      assert.ok(!undercover.handleMove(move, s, p), `${id} ${JSON.stringify(move)}`);
      if (move.type === 'chat') assert.ok(SCRIPT[id].test(move.text));
    }
    assert.notEqual(s.winner, null);
  }
});

test('Undercover: saying your own word is refused, a longer word around it is not', () => {
  const says = (id, word, text) => {
    const s = Object.assign(undercover.createState(), room(id, { talkMode: 'chat' }));
    undercover.initGame(s, 4);
    const p = undercover.getPendingActors(s)[0];
    s.words[p] = word;
    return undercover.handleMove({ type: 'chat', text }, s, p) === 'uc_word_in_chat';
  };
  for (const [id, word, text] of [['es', 'Sol', 'es el sol'], ['es', 'León', 'dos leones'], ['es', 'Sofá', 'mi sofa'], ['es', 'Té', 'un té verde'], ['ja', 'りんご', 'リンゴの絵'], ['ko', '커피', '저는 커피가 좋아요'], ['en', 'Pen', 'a red pen'], ['zh', '月亮', '像月亮一样']]) assert.ok(says(id, word, text), text);
  for (const [id, word, text] of [['es', 'Sol', 'lo tomo solo'], ['es', 'Mar', 'es de marca'], ['es', 'Té', 'te gusta'], ['en', 'Pen', 'it can happen'], ['en', 'Cat', 'a big catalog']]) assert.ok(!says(id, word, text), text);
});

// ---- Quiz Race

test('quiz race: every translated question has four different options in the right order', () => {
  const quiz = require('../games/quizrace');
  for (const lang of ['ja', 'ko', 'es']) {
    const pool = quiz.questionsIn(lang);
    assert.ok(pool.length >= 370, `${lang}: ${pool.length}`);
    const perCat = {};
    for (const q of pool) {
      perCat[q.cat] = (perCat[q.cat] || 0) + 1;
      const text = q[lang] || q.en;
      assert.equal(new Set(text.opts).size, 4, `${lang} ${q.id}`);
      assert.ok(!/undefined/.test(text.q + text.opts));
      if (lang !== 'ja') assert.doesNotMatch(text.q + text.opts.join(''), /[\u3040-\u30ff\u4e00-\u9fff]/, `${lang} ${q.id}`);
      // Options that are numbers must say the same number at the same place as in English
      const num = (s) => (/^[\d., ]+$/.test(s) ? Number(s.replace(/ /g, '')) : null);
      text.opts.forEach((opt, i) => {
        const en = num(String(q.en.opts[i])), own = num(lang === 'es' ? opt.replace(',', '.') : opt);
        if (en !== null && own !== null) assert.equal(own, en, `${lang} ${q.id} option ${i}`);
      });
    }
    // The longest game has 20 questions: no category may run dry
    for (const [cat, n] of Object.entries(perCat)) assert.ok(n >= 20, `${lang} ${cat}: ${n}`);
    assert.ok(!perCat.cncult && !perCat.anime);
  }
});

test('quiz race: a room asks in its own language, others read theirs, the bot finds the answer', () => {
  const quiz = require('../games/quizrace');
  for (const lang of ['ja', 'ko', 'es']) {
    for (const category of ['all', 'idiom', 'science', 'mental', 'cncult']) {
      const state = quiz.createState();
      state._options = { category, questionCount: 20 };
      state._lang = 'en';
      state._wordLang = lang;
      quiz.initGame(state, 2);
      for (const item of state._deck) {
        if (item.cat !== 'mental') assert.ok(item[lang], item.id);
        assert.ok(item.zh && item.en);
      }
      const view = quiz.playerView(state, 0);
      assert.equal(view.answer, null);
      assert.deepEqual(view.question[lang], state.question[lang]);
      assert.equal(quiz.getCorrectAnswer(view), state.answer);
    }
  }
});

// ---- Mystery Soup

test('mystery soup: every puzzle is there in every language, and the room gets its own', () => {
  const { RAW_PUZZLES, getPuzzles } = require('../games/lib/turtlesoup-puzzles');
  const soup = require('../games/turtlesoup');
  const limit = { ja: 100, ko: 115, es: 220 };
  for (const lang of ['ja', 'ko', 'es']) {
    const bank = require(`../games/lib/words/soup-${lang}`);
    assert.deepEqual(Object.keys(bank).sort(), RAW_PUZZLES.map((p) => p.id).sort());
    for (const p of getPuzzles('mix', lang)) {
      assert.equal(p.title, bank[p.id].title);
      assert.equal(p.keys.length, 3);
      assert.equal(p.hints.length, 2);
      assert.equal(new Set([...p.keys, ...p.hints, p.soup, p.truth, p.title]).size, 8, p.id);
      for (const text of [p.soup, p.truth]) assert.ok(text.length <= limit[lang], `${lang} ${p.id} ${text.length}`);
      if (lang !== 'ja') assert.doesNotMatch(JSON.stringify(p), /[\u3040-\u30ff\u4e00-\u9fff]/);
    }
    const state = soup.createState();
    state._options = {};
    state._lang = 'en';
    state._wordLang = lang;
    soup.initGame(state, 3);
    assert.equal(state._pool[0].title, bank[state._pool[0].id].title);
  }
  assert.equal(getPuzzles('mix', 'en')[0].title, RAW_PUZZLES[0].en.title);
  assert.equal(getPuzzles('mix', 'zh')[0].title, RAW_PUZZLES[0].zh.title);
});

// ---- A room opened by an AI client

test('a room opened by an AI client takes the language of the first person who comes in', async (t) => {
  const { spawn } = require('node:child_process');
  const WebSocket = require('ws');
  const PORT = 3299;
  const srv = spawn(process.execPath, ['server.js'], { cwd: require('node:path').join(__dirname, '..'), env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  t.after(() => srv.kill());
  const open = async () => {
    for (let i = 0; i < 60; i++) {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
      if (await new Promise((r) => { ws.on('open', () => r(true)); ws.on('error', () => r(false)); })) { t.after(() => ws.close()); return ws; }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('server did not start');
  };
  const ask = (ws, type, data, answer) => new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('no answer to ' + type)), 5000);
    const on = (raw) => { const m = JSON.parse(raw); if (m.type === answer) { ws.off('message', on); clearTimeout(timer); res(m); } };
    ws.on('message', on);
    ws.send(JSON.stringify({ type, data }));
  });
  const names = (m) => m.players.map((p) => p.name);
  const agent = await open(), ann = await open(), other = await open();
  const { roomId } = await ask(agent, 'create_room', { game: 'undercover', lang: 'en', agent: true }, 'room_created');
  await ask(agent, 'add_bot', {}, 'room_update');
  const second = await open();
  await ask(second, 'join_room', { roomId, lang: 'en', agent: true }, 'room_joined'); // another AI changes nothing
  assert.deepEqual(names(await ask(ann, 'join_room', { roomId, lang: 'ko' }, 'room_joined')), ['Player 1', '봇 2', 'Player 3', '게스트 4']);
  // Only the first person decides
  assert.ok(names(await ask(other, 'join_room', { roomId, lang: 'zh' }, 'room_joined')).includes('봇 2'));
});
