const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const favSrc = fs.readFileSync(path.join(root, 'public', 'js', 'favorites.js'), 'utf8');

function mkStore(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k)
  };
}

function load(localStorage) {
  const win = {};
  if (localStorage !== undefined) {
    Object.defineProperty(win, 'localStorage', { value: localStorage, configurable: true });
  }
  vm.runInNewContext(favSrc, { window: win, JSON, Array, Set, Object });
  return win.GNFavs;
}

test('favorites toggle persists JSON array under gn_favs', () => {
  const ls = mkStore();
  const favs = load(ls);
  assert.strictEqual(favs.KEY, 'gn_favs');
  assert.deepEqual(favs.get(), []);
  assert.strictEqual(favs.has('uno'), false);

  assert.strictEqual(favs.toggle('uno'), true);
  assert.strictEqual(favs.toggle('gomoku'), true);
  assert.deepEqual(JSON.parse(ls.getItem('gn_favs')), ['uno', 'gomoku']);
  assert.strictEqual(favs.has('uno'), true);

  assert.strictEqual(favs.toggle('uno'), false);
  assert.deepEqual(JSON.parse(ls.getItem('gn_favs')), ['gomoku']);
  assert.strictEqual(favs.has('uno'), false);
});

test('favorites normalize corrupt, non-array, and duplicate storage values', () => {
  assert.deepEqual(load(mkStore({ gn_favs: '{not-json' })).get(), []);
  assert.deepEqual(load(mkStore({ gn_favs: '{"a":1}' })).get(), []);
  assert.deepEqual(load(mkStore({ gn_favs: '"uno"' })).get(), []);
  const dup = load(mkStore({ gn_favs: JSON.stringify(['uno', '', 42, null, 'uno', 'chess']) }));
  assert.deepEqual(dup.get(), ['uno', 'chess']);
  assert.deepEqual(dup.set(['a', 'a', '', 9, 'b']), ['a', 'b']);
  assert.strictEqual(dup.toggle(''), false);
  assert.strictEqual(dup.toggle(null), false);
});

test('favorites survive missing or throwing localStorage without errors', () => {
  const missing = load(undefined);
  assert.deepEqual(missing.get(), []);
  assert.strictEqual(missing.has('uno'), false);
  assert.deepEqual(missing.set(['uno']), ['uno']);
  assert.strictEqual(missing.toggle('uno'), true);

  const throwingGetter = {};
  Object.defineProperty(throwingGetter, 'localStorage', {
    get() { throw new Error('SecurityError'); }
  });
  vm.runInNewContext(favSrc, { window: throwingGetter, JSON, Array, Set, Object });
  assert.deepEqual(throwingGetter.GNFavs.get(), []);
  assert.strictEqual(throwingGetter.GNFavs.toggle('uno'), true);

  const throwingMethods = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); }
  };
  const broken = load(throwingMethods);
  assert.deepEqual(broken.get(), []);
  assert.deepEqual(broken.set(['uno']), ['uno']);
  assert.strictEqual(broken.toggle('uno'), true);
});

test('favorites filter preserves original game order', () => {
  const games = [
    { id: 'tictactoe' },
    { id: 'uno' },
    { id: 'gomoku' },
    { id: 'chess' }
  ];
  const favs = load(mkStore({ gn_favs: JSON.stringify(['chess', 'uno', 'unknown']) }));
  const result = favs.filter(games);
  assert.deepEqual(result.map(g => g.id), ['uno', 'chess']);
  assert.deepEqual(favs.filter(games, new Set(['gomoku'])).map(g => g.id), ['gomoku']);
  assert.deepEqual(favs.filter(games, []).map(g => g.id), []);
});

test('lobby wires favorites script, filter, star button, and sibling markup', () => {
  const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  assert.ok(html.includes('<script src="/js/favorites.js"></script>'), 'index.html should load favorites.js');
  assert.ok(html.includes("const FAV_CATEGORY = '__fav__';"), 'index.html should use dedicated favorites filter key');
  assert.ok(/class="lb-card-wrap">[\s\S]*?<\/button>\s*'\s*\+\s*buildFavButton\(game\)/.test(html), 'browse star button should be a sibling outside .lb-card');
  assert.ok(/class="lb-hero-wrap">[\s\S]*?<\/button>\s*'\s*\+\s*buildFavButton\(game\)/.test(html), 'hero star button should be a sibling outside .lb-hero-card');
  assert.ok(/aria-pressed=/.test(html) && /aria-label=/.test(html), 'star button should set aria-pressed and aria-label');
  assert.ok(/if \(activeCategory === FAV_CATEGORY\)\s*\{\s*renderCatalog/.test(html), 'toggling a star on other filters should not re-render/reorder cards');
  assert.ok(/fav_empty_hint/.test(html), 'empty favorites filter should show hint');
});

test('favorites i18n keys exist in all 5 language packs without single-quote issues', () => {
  const keys = ['fav_filter', 'fav_add', 'fav_remove', 'fav_empty_hint'];
  for (const code of ['zh', 'en', 'ja', 'ko', 'es']) {
    const src = fs.readFileSync(path.join(root, 'public', 'js', 'lang', code + '.js'), 'utf8');
    for (const k of keys) {
      assert.ok(new RegExp("['\"]?" + k + "['\"]?\\s*:").test(src), code + '.js missing ' + k);
    }
    const sandbox = { window: { __LANG: { en: { catalog: {} }, zh: { catalog: {} } }, __addLang(t) { Object.assign(sandbox.loaded, t); } }, loaded: {}, localStorage: mkStore() };
    vm.runInNewContext(src, sandbox);
    const pack = code === 'zh' ? sandbox.window.__LANG.zh : code === 'en' ? sandbox.window.__LANG.en : sandbox.loaded;
    for (const k of keys) {
      assert.strictEqual(typeof pack[k], 'string', code + '.js ' + k + ' should be a string');
      assert.ok(pack[k].length > 0, code + '.js ' + k + ' should be non-empty');
    }
  }
});
