const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const RES = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const strings = (dir) => {
  const xml = fs.readFileSync(path.join(RES, dir, 'strings.xml'), 'utf8');
  return Object.fromEntries([...xml.matchAll(/<string name="(\w+)">([\s\S]*?)<\/string>/g)].map((m) => [m[1], m[2]]));
};
const holes = (text) => (text.match(/%(\d\$)?[sd]/g) || []).sort().join(' ');

test('the Android app has its own texts in every language of the game', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'lang', 'langs.js'), 'utf8');
  const ids = [...src.matchAll(/\{ id: '([\w-]+)', name:/g)].map((m) => m[1]);
  assert.ok(ids.length >= 6);
  const english = strings('values'); // English is what a phone in any other language gets
  for (const id of ids) {
    const dir = id === 'en' ? 'values' : id === 'zh-Hant' ? 'values-b+zh+Hant' : 'values-' + id;
    const own = strings(dir);
    assert.deepEqual(Object.keys(own), Object.keys(english), dir);
    for (const key of Object.keys(english)) {
      assert.equal(holes(own[key]), holes(english[key]), dir + ' ' + key);
      assert.doesNotMatch(own[key], /(^|[^\\])'/, dir + ' ' + key + ': an apostrophe needs a backslash');
    }
  }
});
