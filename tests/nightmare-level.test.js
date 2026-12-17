'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { getDifficulty, getDepth, isNightmare, pickFor } = require('../bots/lib/difficulty');

const st = (difficulty) => ({ _options: { difficulty } });

test('nightmare reads as hard for a bot without a nightmare mode', () => {
  assert.equal(getDifficulty(st('nightmare')), 'hard');
  assert.equal(isNightmare(st('nightmare')), true);
  assert.equal(isNightmare(st('hard')), false);
  assert.equal(isNightmare({}), false);
  assert.equal(getDepth(st('nightmare'), { easy: 1, normal: 2, hard: 5 }), 5);
  const cands = [{ move: 'a', score: 1 }, { move: 'b', score: 9 }];
  for (let i = 0; i < 20; i++) assert.equal(pickFor(st('nightmare'), cands, {}), 'b');
});

test('bots get the level from bots/lib/difficulty.js, never from the raw option', () => {
  const dir = path.join(__dirname, '..', 'bots');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/_options[^\n]*\.difficulty/.test(src), f + ' reads the raw difficulty option');
  }
});
