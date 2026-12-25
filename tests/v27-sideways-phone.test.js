'use strict';
// Small phones held sideways (667x375): the card table must place its parts itself there,
// because its "wide table" container query only starts at 700px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', f), 'utf8');

test('card table: the sideways-phone block places every part of its three columns', () => {
  const src = read('ui/card-table.js');
  const start = src.indexOf('@media (orientation: landscape) and (max-height: 540px)');
  assert.ok(start > 0);
  const block = src.slice(start, src.indexOf('@media (prefers-reduced-motion', start));
  for (const part of ['.ct-center', '.ct-dock', '.at-top', '.at-left', '.at-right']) {
    const rule = block.split('\n').find((l) => l.includes(part + ' {') && l.includes('grid-column'));
    assert.ok(rule, part + ' has no grid-column on a sideways phone');
  }
});

test('snake: sideways phones use the same three-part layout as fullscreen', () => {
  const src = read('renderers/snakebattle.js');
  assert.match(src, /function isWide\(\)/);
  assert.ok(src.includes('.sb-shell.sb-wide{'));
  assert.equal((src.match(/body\.gn-fs \.sb-/g) || []).length, 2, 'only the padding for the exit button is fullscreen-only, once lying down and once upright');
});
