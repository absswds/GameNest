const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

function loadCatalog() {
  const catalogPath = path.join(__dirname, '..', 'public', 'js', 'game-catalog.js');
  const source = fs.readFileSync(catalogPath, 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox, { filename: catalogPath });
  return sandbox.window.gameCatalog.list();
}

test('every game in the lobby catalog has a cover asset', () => {
  const catalog = Array.from(loadCatalog());
  const missing = catalog
    .filter((game) => !game.cover)
    .map((game) => game.id);

  assert.deepEqual(missing, []);
});

test('every game in the lobby catalog points to an image cover asset', () => {
  const catalog = Array.from(loadCatalog());
  const nonImage = catalog
    .filter((game) => !/\.(svg|png|jpe?g|webp)$/i.test(game.cover || ''))
    .map((game) => ({ id: game.id, cover: game.cover }));

  assert.deepEqual(nonImage, []);
});

test('every configured cover file exists on disk', () => {
  const catalog = Array.from(loadCatalog());
  const missingFiles = catalog
    .filter((game) => game.cover)
    .filter((game) => !fs.existsSync(path.join(__dirname, '..', 'public', game.cover.replace(/^\//, '').replace(/\//g, path.sep))))
    .map((game) => game.cover);

  assert.deepEqual(missingFiles, []);
});

test('every cover has a small version for the lobby cards (scripts/make-cover-thumbs.py)', () => {
  const catalog = Array.from(loadCatalog());
  const missing = catalog
    .map((game) => game.cover.replace('/game-covers/', '/game-covers/s/'))
    .filter((cover) => !fs.existsSync(path.join(__dirname, '..', 'public', ...cover.split('/').filter(Boolean))));

  assert.deepEqual(missing, []);
});

test('SEO titles and descriptions match the actual catalog game count across all languages', () => {
  const count = String(loadCatalog().length);
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const extract = (re, label) => {
    const m = re.exec(html);
    assert.ok(m, label + ' should exist in public/index.html');
    return m[1];
  };
  const staticTitle = extract(/<title>([^<]+)<\/title>/, 'static <title>');
  const staticDesc = extract(/<meta name="description" content="([^"]+)">/, 'meta description');
  const ogTitle = extract(/<meta property="og:title" content="([^"]+)">/, 'og:title');
  const ogDesc = extract(/<meta property="og:description" content="([^"]+)">/, 'og:description');
  for (const [label, text] of [['static <title>', staticTitle], ['meta description', staticDesc], ['og:title', ogTitle], ['og:description', ogDesc]]) {
    assert.ok(text.includes(count), `${label} should mention ${count} games: ${text}`);
  }

  const readLang = (rel) => fs.readFileSync(path.join(root, 'public', 'js', 'lang', rel), 'utf8');
  const store = (langVal) => ({ getItem: (k) => (k === 'gn_ui_lang' || k === 'lang' ? langVal : null), setItem() {} });
  const loadPack = (langId, file) => {
    const s = store(langId);
    const win = { __LANG: {}, localStorage: s, location: { reload() {} } };
    const ctx = { window: win, localStorage: s, navigator: { languages: [langId] }, document: { documentElement: {} } };
    vm.runInNewContext(readLang('zh.js'), ctx);
    vm.runInNewContext(readLang('en.js'), ctx);
    vm.runInNewContext(readLang('langs.js'), ctx);
    if (file === 'zh-hant.js') {
      vm.runInNewContext(readLang('zh-hant.js'), ctx);
      win.__langReady();
      return win.__LANG.zh;
    }
    if (file) vm.runInNewContext(readLang(file), ctx);
    return langId === 'zh' ? win.__LANG.zh : win.__LANG.en;
  };

  for (const [langId, file] of [['zh', null], ['zh-Hant', 'zh-hant.js'], ['en', null], ['ja', 'ja.js'], ['ko', 'ko.js'], ['es', 'es.js']]) {
    const pack = loadPack(langId, file);
    assert.equal(typeof pack.seo_title, 'string', `${langId} seo_title`);
    assert.equal(typeof pack.seo_description, 'string', `${langId} seo_description`);
    assert.ok(pack.seo_title.length <= 60, `${langId} seo_title too long (${pack.seo_title.length})`);
    assert.ok(pack.seo_title.includes(count), `${langId} seo_title should mention ${count}: ${pack.seo_title}`);
    assert.ok(pack.seo_description.includes(count), `${langId} seo_description should mention ${count}: ${pack.seo_description}`);
    if (langId === 'en') assert.ok(pack.seo_description.length <= 160, `en seo_description too long (${pack.seo_description.length})`);
    if (langId === 'zh') {
      assert.equal(pack.seo_title, staticTitle);
      assert.equal(pack.seo_description, staticDesc);
    }
  }
});
