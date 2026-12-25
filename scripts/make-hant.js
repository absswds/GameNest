'use strict';
// Writes public/js/lang/zh-hant.js: the table that turns the game's Simplified Chinese into Traditional.
//   NODE_PATH=<dir with opencc-js>/node_modules node scripts/make-hant.js
// The table is one character map plus the phrases in which a character needs another form than usual
// (发 -> 發, but 头发 -> 頭髮). Only text that is in this repository is looked at, so run it again after
// adding a game or a word bank. Data: OpenCC (Apache-2.0), forms as used in Taiwan, wording unchanged.
const fs = require('fs');
const path = require('path');
const OpenCC = require('opencc-js');

const ROOT = path.join(__dirname, '..');
const openCC = OpenCC.Converter({ from: 'cn', to: 'tw' });
const conv = (s) => openCC(s).replace(/臺/g, '台');
// Where OpenCC picks the wrong form for this game's words, or two forms are both in use
const FIXES = { 大家: '大家', 大家伙: '大傢伙', 必须胡: '必須胡', 几分钟: '幾分鐘', 发球台: '發球台', 台球: '撞球', 海里: '海裡' };

const runs = new Set();
function read(p) {
  if (fs.statSync(p).isDirectory()) {
    if (/assets|node_modules/.test(p)) return;
    fs.readdirSync(p).forEach((f) => read(path.join(p, f)));
  } else if (/\.(js|html)$/.test(p) && !/zh-hant|zh-variants|lang.(server-|rules-)?(?!zh|en|catalog|langs)[a-z-]+\.js$/.test(p)) {
    for (const m of fs.readFileSync(p, 'utf8').matchAll(/[\u4e00-\u9fff]+/g)) runs.add(m[0]);
  }
}
['public', 'lang', 'games', 'bots'].forEach((d) => read(path.join(ROOT, d)));

const chars = new Map();
for (let c = 0x4e00; c <= 0x9fff; c++) {
  const s = String.fromCharCode(c);
  const t = conv(s);
  if (t !== s && t.length === 1) chars.set(s, t);
}
const phrases = new Map(Object.entries(FIXES));
function apply(run) {
  let out = '';
  for (let i = 0; i < run.length;) {
    let hit = '';
    for (let n = Math.min(6, run.length - i); n > 1 && !hit; n--) if (phrases.has(run.substr(i, n))) hit = run.substr(i, n);
    out += hit ? phrases.get(hit) : (chars.get(run[i]) || run[i]);
    i += hit ? hit.length : 1;
  }
  return out;
}
const want = (run) => {
  let t = conv(run);
  for (const k in FIXES) {
    for (let i = run.indexOf(k); i >= 0; i = run.indexOf(k, i + 1)) t = t.slice(0, i) + FIXES[k] + t.slice(i + k.length);
  }
  return t;
};
// Longer and longer context around each character that comes out wrong
for (let n = 2; n <= 6; n++) {
  for (const run of runs) {
    const t = want(run);
    const got = apply(run);
    if (t === got || t.length !== got.length) continue;
    for (let i = 0; i < t.length; i++) {
      if (t[i] === got[i]) continue;
      for (let from = Math.max(0, i - n + 1); from <= i && from + n <= run.length; from++) {
        const p = run.substr(from, n);
        if (!phrases.has(p)) { phrases.set(p, t.substr(from, n)); break; }
      }
    }
  }
}
const left = [...runs].filter((r) => apply(r) !== want(r));
const list = [...phrases].sort((a, b) => (a[0] < b[0] ? -1 : 1));
fs.writeFileSync(path.join(ROOT, 'public', 'js', 'lang', 'zh-hant.js'),
  '// Simplified -> Traditional Chinese. Made by scripts/make-hant.js from OpenCC data (Apache-2.0): do not edit.\n' +
  '(function() {\n  window.__HANT = {\n    from: \'' + [...chars.keys()].join('') + '\',\n    to: \'' + [...chars.values()].join('') + '\',\n' +
  '    phrases: \'' + list.map(([a, b]) => a + ' ' + b).join(' ') + '\',\n  };\n})();\n');
// The Android app's own texts (they are only here, so the whole converter does it)
const res = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
fs.mkdirSync(path.join(res, 'values-b+zh+Hant'), { recursive: true });
fs.writeFileSync(path.join(res, 'values-b+zh+Hant', 'strings.xml'), want(fs.readFileSync(path.join(res, 'values-zh', 'strings.xml'), 'utf8')));
console.log(runs.size + ' texts, ' + chars.size + ' characters, ' + phrases.size + ' phrases, ' + left.length + ' texts differ');
left.slice(0, 20).forEach((r) => console.log(r, '|', apply(r), '|', want(r)));
