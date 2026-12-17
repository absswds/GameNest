// A long "game settings" summary is one unbreakable line. In a plain `1fr` column it stretched the
// whole waiting room past the phone screen (Draw and Guess: 484px wide on a 360-412px phone).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('waiting room columns may shrink below their content', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public/style.css'), 'utf8');
  const columns = [...css.matchAll(/\.waiting-layout\s*\{[^}]*?grid-template-columns:\s*([^;]+);/g)].map((m) => m[1]);
  assert.ok(columns.length >= 3, 'found ' + columns.length + ' waiting-layout rules');
  columns.forEach((c) => assert.ok(!/\dfr/.test(c.replace(/minmax\([^)]*\)/g, '')), 'bare fr column: ' + c));
});
