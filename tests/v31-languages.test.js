'use strict';
// The languages beside Chinese and English: public/js/lang/langs.js, its packs and lang/server-*.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const LANG_DIR = path.join(__dirname, '..', 'public', 'js', 'lang');
const run = (win, file) => vm.runInNewContext(fs.readFileSync(path.join(LANG_DIR, file), 'utf8'), win, { filename: file });

// What a page does: util, the two base packs, their catalogs, langs.js and then the pack of the chosen language
function page({ store = {}, languages = ['en-US'], pack = true } = {}) {
  const win = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    navigator: { languages },
    location: { reload() {} },
  };
  win.window = win;
  vm.runInNewContext(require('./util-source'), win);
  ['zh.js', 'en.js', 'catalog-zh.js', 'catalog-en.js'].forEach((f) => run(win, f));
  win.plainEn = JSON.parse(JSON.stringify(win.__LANG.en));
  win.document = { documentElement: {}, write(html) { win.written = html; } };
  run(win, 'langs.js');
  const row = win.GN_LANGS.find((l) => l.id === win.__UI_LANG);
  if (pack && row.file) { run(win, row.file + '.js'); win.__langReady(); }
  return win;
}
const PACKS = page().GN_LANGS.filter((l) => l.base === 'en' && l.file).map((l) => l.id);
const holes = (s) => (String(s).match(/%[a-z]/g) || []).join('');

test('every pack only has texts the game knows, with the same blanks in the same order', () => {
  assert.ok(PACKS.length >= 3);
  for (const id of PACKS) {
    let given;
    const win = { __addLang(texts, games, inline) { given = { texts, games, inline }; } };
    win.window = win;
    run(win, `${id}.js`);
    const en = page().plainEn;
    for (const [key, text] of Object.entries(given.texts)) {
      assert.strictEqual(typeof en[key], 'string', `${id}: ${key} is not a text of the English pack`);
      assert.strictEqual(holes(text), holes(en[key]), `${id}: ${key}: "${text}" against "${en[key]}"`);
    }
    for (const [text, own] of Object.entries(given.inline)) {
      assert.ok(own, `${id}: "${text}" is empty`);
      assert.strictEqual(holes(own), holes(text), `${id}: "${text}"`);
    }
    const missing = Object.keys(en).filter((k) => typeof en[k] === 'string' && given.texts[k] === undefined);
    assert.ok(missing.length < Object.keys(en).length * 0.05, `${id}: ${missing.length} texts still in English`);
    assert.deepStrictEqual(Object.keys(en.catalog).filter((g) => !given.games[g] || given.games[g].length !== 3), [], `${id}: games without their texts`);
  }
});

test('the rules of the games are translated, and the game page is the one that loads them', () => {
  const pagesWithRules = ['index.html', 'game.html'].filter((f) =>
    /langs\.js" data-rules/.test(fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8')));
  assert.deepStrictEqual(pagesWithRules, ['game.html']);

  // every English sentence of the rules
  const texts = new Set();
  const collect = (v) => {
    if (typeof v === 'string') { if (/[a-z]{2}/i.test(v)) texts.add(v); } else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  const win = { __ACTIVE_LANG: 'en', _pickAll: (zh, en) => { collect(en); return en; } };
  win.window = win;
  const js = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', f), 'utf8');
  vm.runInNewContext(js('tutorials.js').replace('window.showGameTutorial =', 'window.rules = getTutorials; window.showGameTutorial ='), win);
  win.rules();
  assert.ok(texts.size > 500);
  for (const id of PACKS) {
    const known = {};
    const packWin = { __addLang(t, g, inline) { Object.assign(known, inline); } };
    packWin.window = packWin;
    run(packWin, `${id}.js`);
    run(packWin, `rules-${id}.js`);
    // A rule whose English was reworded shows in English until somebody translates it again; a few are fine
    const missing = [...texts].filter((t) => known[t] === undefined);
    assert.ok(missing.length < texts.size * 0.05, `${id}: ${missing.length} rules are not translated, e.g. "${missing[0]}"`);
  }
});

test('server messages: no unknown key, same blanks', () => {
  const en = require('../lang/server-en');
  for (const id of PACKS) {
    const own = require(`../lang/server-${id}`);
    for (const key of ['seat_player', 'seat_bot', 'seat_standin']) assert.ok(own[key], `${id}: ${key}`); // names of seats
    for (const key of Object.keys(own)) {
      assert.ok(key in en, `${id}: ${key}`);
      assert.strictEqual(holes(own[key]), holes(en[key]), `${id}: ${key}`);
    }
  }
});

test('a pack is a layer over English: its own texts, English for the rest', () => {
  const win = page({ store: { lang: 'en', gn_ui_lang: 'ja' } });
  assert.strictEqual(win.__UI_LANG, 'ja');
  assert.strictEqual(win.__ACTIVE_LANG, 'en');
  assert.strictEqual(win.document.documentElement.lang, 'ja');
  assert.match(win.written, /lang\/ja\.js/);
  const uno = win.__LANG.en.catalog.uno;
  assert.match(uno.players, /^[\d-]+人$/);
  assert.match(uno.duration, /^約[\d-]+分$/);
  assert.strictEqual(win._pick('红', 'Red'), '赤');
  assert.strictEqual(win._pick('某句', 'A sentence nobody translated'), 'A sentence nobody translated');
  assert.deepStrictEqual({ ...win._pickAll({ a: '红' }, { a: 'Red', n: 3 }) }, { a: '赤', n: 3 });
});

test('Traditional Chinese is made from the Simplified texts, words from the server included', () => {
  const win = page({ store: { lang: 'zh', gn_ui_lang: 'zh-Hant' } });
  assert.strictEqual(win.__ACTIVE_LANG, 'zh');
  assert.strictEqual(win._pick('开始游戏', 'Start'), '開始遊戲');
  assert.strictEqual(win._fromServer('头发发光'), '頭髮發光');
  assert.strictEqual(win.__LANG.zh.catalog.uno.players, page({ store: { lang: 'zh' } }).__LANG.zh.catalog.uno.players);
  assert.ok(!/[游戏间]/.test(win.__LANG.zh.create_room || ''));
  assert.strictEqual(page({ store: { lang: 'zh' } })._fromServer('头发'), '头发');
});

test('the first visit takes the language of the browser, and an old setting is kept', () => {
  const first = (languages) => page({ languages, pack: false }).__UI_LANG;
  assert.strictEqual(first(['ja-JP', 'en-US']), 'ja');
  assert.strictEqual(first(['ko']), 'ko');
  assert.strictEqual(first(['es-MX', 'en']), 'es');
  assert.strictEqual(first(['zh-TW']), 'zh-Hant');
  assert.strictEqual(first(['zh-CN', 'ja']), 'zh');
  assert.strictEqual(first(['en-US', 'zh-CN']), 'zh'); // many phones in China
  assert.strictEqual(first(['en-US']), 'en');
  assert.strictEqual(first(['fr-FR']), 'en');
  assert.strictEqual(first([]), 'zh');
  assert.strictEqual(page({ store: { lang: 'en' }, languages: ['ja'] }).__UI_LANG, 'en');
  assert.strictEqual(page({ store: { lang: 'zh', gn_ui_lang: 'ja' } }).__UI_LANG, 'zh'); // 'lang' was changed since
});

test('choosing a language keeps its base in the key the Android app reads', () => {
  const store = {};
  const win = page({ store });
  win._switchLang('ko');
  assert.deepStrictEqual(store, { lang: 'en', gn_ui_lang: 'ko' });
  win._switchLang('zh-Hant');
  assert.deepStrictEqual(store, { lang: 'zh', gn_ui_lang: 'zh-Hant' });
});

test('every message a game can refuse a move with has a text', () => {
  const zh = require('../lang/server-zh');
  const dir = path.join(__dirname, '..', 'games');
  const prefixes = new Set(Object.keys(zh).map((k) => k.split('_')[0]));
  const bare = [];
  for (const f of [...fs.readdirSync(dir), ...fs.readdirSync(path.join(dir, 'lib')).map((n) => 'lib/' + n)].filter((n) => n.endsWith('.js'))) {
    for (const [, key] of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/\breturn '([a-z0-9]+_[a-z0-9_]+)'/g)) {
      if (prefixes.has(key.split('_')[0]) && !(key in zh)) bare.push(f + ': ' + key);
    }
  }
  assert.deepEqual(bare, []);
});
