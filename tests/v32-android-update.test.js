const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ANDROID = path.join(__dirname, '..', 'android', 'app', 'src', 'main');
const RES = path.join(ANDROID, 'res');
const SRC = path.join(ANDROID, 'java', 'com', 'gamenest', 'app');

const UPDATE_KEYS = ['update_title', 'update_message', 'update_open', 'update_later'];

const strings = (dir) => {
  const xml = fs.readFileSync(path.join(RES, dir, 'strings.xml'), 'utf8');
  return Object.fromEntries([...xml.matchAll(/<string name="(\w+)">([\s\S]*?)<\/string>/g)].map((m) => [m[1], m[2]]));
};

test('the update dialog strings exist in every Android language', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'lang', 'langs.js'), 'utf8');
  const ids = [...src.matchAll(/\{ id: '([\w-]+)', name:/g)].map((m) => m[1]);
  assert.ok(ids.length >= 6);
  for (const id of ids) {
    const dir = id === 'en' ? 'values' : id === 'zh-Hant' ? 'values-b+zh+Hant' : 'values-' + id;
    const own = strings(dir);
    for (const key of UPDATE_KEYS) {
      assert.ok(own[key] && own[key].trim().length > 0, dir + ' missing ' + key);
      assert.doesNotMatch(own[key], /(^|[^\\])'/, dir + ' ' + key + ': an apostrophe needs a backslash');
    }
    assert.match(own.update_message, /%s/, dir + ' update_message must include %s for the version');
  }
});

test('the update checker guards the release URL and stays silent and safe', () => {
  const checker = fs.readFileSync(path.join(SRC, 'UpdateChecker.kt'), 'utf8');
  const main = fs.readFileSync(path.join(SRC, 'MainActivity.kt'), 'utf8');
  const manifest = fs.readFileSync(path.join(ANDROID, 'AndroidManifest.xml'), 'utf8');

  assert.match(checker, /https:\/\/api\.github\.com\/repos\/absswds\/GameNest\/releases\/latest/);
  assert.match(checker, /"User-Agent",\s*USER_AGENT/);
  assert.match(checker, /USER_AGENT\s*=\s*"GameNest-Android"/);
  assert.match(checker, /TIMEOUT_MS\s*=\s*5_000/);

  assert.match(checker, /ALLOWED_URL_PREFIX\s*=\s*"https:\/\/github\.com\/absswds\/GameNest\/"/);
  assert.match(checker, /url\.startsWith\(ALLOWED_URL_PREFIX\)/);
  assert.match(checker, /isAllowedUrl\(release\.url\)/);
  assert.match(checker, /Intent\.ACTION_VIEW/);

  assert.match(checker, /@JvmStatic\s+fun isNewer\(/);
  assert.match(checker, /toLongOrNull\(\)/);
  assert.match(checker, /WeakReference\(/);
  assert.match(checker, /host\.isFinishing\s*\|\|\s*host\.isDestroyed/);
  assert.match(checker, /KEY_DISMISSED/);
  assert.match(checker, /checked\.compareAndSet\(false,\s*true\)/);
  assert.match(checker, /shown\.compareAndSet\(false,\s*true\)/);

  assert.match(main, /UpdateChecker\.check\(/);
  assert.doesNotMatch(manifest, /REQUEST_INSTALL_PACKAGES/);
});
