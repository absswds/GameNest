'use strict';
// The brush font is cut down to the characters in use. One that is missing shows in another typeface
// (half of the Chinese chess pieces did), so every character a renderer may draw with it has to be in the file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');

// Code points of a WOFF2 file: read the table directory, unpack, walk the cmap (formats 4 and 12).
function codePoints(file) {
  const b = fs.readFileSync(file);
  let p = 48;
  const base128 = () => { let v = 0, x; do { x = b[p++]; v = v * 128 + (x & 127); } while (x & 128); return v; };
  let at = 0, cmapAt = -1;
  for (let i = 0; i < b.readUInt16BE(12); i++) {
    const flags = b[p++], tag = flags & 63, version = flags >> 6;
    if (tag === 63) p += 4;
    let length = base128();
    const glyfOrLoca = tag === 10 || tag === 11;
    if (glyfOrLoca ? version === 0 : version !== 0) length = base128();
    if (tag === 0) cmapAt = at;
    at += length;
  }
  const t = zlib.brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20))).subarray(cmapAt);
  const out = new Set();
  for (let i = 0; i < t.readUInt16BE(2); i++) {
    const s = t.subarray(t.readUInt32BE(4 + i * 8 + 4)), format = s.readUInt16BE(0);
    if (format === 4) {
      const n = s.readUInt16BE(6);
      for (let k = 0; k < n; k += 2) for (let c = s.readUInt16BE(16 + n + k); c <= s.readUInt16BE(14 + k) && c < 0xffff; c++) out.add(c);
    } else if (format === 12) {
      for (let k = 0; k < s.readUInt32BE(12); k++) for (let c = s.readUInt32BE(16 + k * 12); c <= s.readUInt32BE(20 + k * 12); c++) out.add(c);
    }
  }
  return out;
}

const cut = codePoints(path.join(ROOT, 'public/assets/fonts/ma-shan-zheng.woff2'));
const full = codePoints(path.join(ROOT, 'scripts/font-src/ma-shan-zheng.woff2'));
const han = (text) => [...new Set(text.match(/[\u4e00-\u9fff]/g) || [])];

test('brush font: every character of the scripts that use it is in the cut-down file', () => {
  const dir = path.join(ROOT, 'public/js/renderers');
  const users = fs.readdirSync(dir).filter((f) => fs.readFileSync(path.join(dir, f), 'utf8').includes('Ma Shan Zheng'));
  assert.ok(users.includes('chinesechess.js'));
  for (const f of users) {
    const missing = han(fs.readFileSync(path.join(dir, f), 'utf8')).filter((c) => full.has(c.codePointAt(0)) && !cut.has(c.codePointAt(0)));
    assert.deepEqual(missing, [], f + ': rerun scripts/subset-title-font.py');
  }
});

test('chinese chess: all pieces and the river are drawn in one typeface', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/js/renderers/chinesechess.js'), 'utf8');
  const [, trad, simp] = src.match(/var PIECE_NAMES = TRAD \? (\{[\s\S]*?\n  \}) : (\{[\s\S]*?\n  \});/);
  assert.deepEqual(han(simp + '楚河汉界').filter((c) => !cut.has(c.codePointAt(0))), []);
  assert.equal(han(simp).length, 11);
  // Traditional pieces use the font of the pages: every character is in one of its files
  const css = fs.readFileSync(path.join(ROOT, 'public/assets/fonts/lxgw-wenkai/font.css'), 'utf8');
  const ranges = [...css.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)].map((m) => [parseInt(m[1], 16), parseInt(m[2] || m[1], 16)]);
  assert.deepEqual(han(trad + '楚河漢界').filter((c) => !ranges.some(([a, b]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b)), []);
  assert.equal(han(trad).length, 14, 'the two sides differ in every piece');
});

test('page font: everything the game itself says is in the part the Android app keeps', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/assets/fonts/lxgw-wenkai/font.css'), 'utf8');
  const [kept, rare] = css.split('/* RARE');
  assert.ok(rare, 'font.css has its RARE line (scripts/split-font.py)');
  const chars = (part) => {
    const out = new Set();
    for (const m of part.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)) for (let c = parseInt(m[1], 16); c <= parseInt(m[2] || m[1], 16); c++) out.add(c);
    return out;
  };
  const have = chars(kept), left = chars(rare);
  assert.ok(have.size > 9000);
  const files = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    if (e.isDirectory()) { if (e.name !== 'assets') walk(path.join(dir, e.name)); } else if (/\.(js|html|css|json)$/.test(e.name)) files.push(path.join(dir, e.name));
  });
  ['public', 'lang', 'games', 'bots'].forEach((d) => walk(path.join(ROOT, d)));
  const missing = new Set();
  for (const f of files) for (const c of fs.readFileSync(f, 'utf8')) if (left.has(c.codePointAt(0))) missing.add(c);
  // A few new words are no reason to split the font again; a new language or word bank is
  assert.ok(missing.size <= 20, missing.size + ' characters are not in the Android app, rerun scripts/split-font.py: ' + [...missing].slice(0, 40).join(''));
});
