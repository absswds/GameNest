'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ah = require('../games/airhockey');
const botMod = require('../bots/airhockey');

const T = ah.TABLE;

function fresh(options) {
  const state = ah.createState();
  state._options = Object.assign({}, options);
  ah.initGame(state, 2);
  state.pause = 0;
  return state;
}

function parkMallets(state) {
  Object.assign(state.mallets[0], { x: 60, y: T.L - 80, tx: 60, ty: T.L - 80, vx: 0, vy: 0 });
  Object.assign(state.mallets[1], { x: 60, y: 80, tx: 60, ty: 80, vx: 0, vy: 0 });
}

function deepFreeze(o) {
  Object.values(o).forEach((v) => { if (v && typeof v === 'object') deepFreeze(v); });
  return Object.freeze(o);
}

test('ahItems option is off by default and reads only from state._options', () => {
  const off = fresh();
  assert.equal(off.itemsOn, undefined);
  assert.equal(off.pucks, undefined);
  assert.equal(off.item, undefined);
  assert.equal(off.effects, undefined);

  const explicitOff = fresh({ ahItems: false });
  assert.equal(explicitOff.itemsOn, undefined);

  const wrongField = ah.createState();
  wrongField.options = { ahItems: true };
  ah.initGame(wrongField, 2);
  assert.equal(wrongField.itemsOn, undefined);

  const onBool = fresh({ ahItems: true });
  assert.equal(onBool.itemsOn, true);
  assert.equal(onBool.pucks.length, 1);
  assert.equal(onBool.puck, onBool.pucks[0]);
  assert.equal(onBool.item, null);
  assert.equal(onBool.effects.length, 2);

  const onStr = fresh({ ahItems: 'true' });
  assert.equal(onStr.itemsOn, true);
});

test('item spawns every 12 s of active play, at most one at a time, and expires after 10 s', () => {
  assert.equal(Math.round(T.ITEM_INTERVAL_TICKS * T.TICK_MS / 1000), 12);
  assert.equal(Math.round(T.ITEM_TTL_TICKS * T.TICK_MS / 1000), 10);

  const state = fresh({ ahItems: true });
  parkMallets(state);
  state.pucks[0].x = 520;
  state.pucks[0].y = 720;
  state.pucks[0].vx = 0;
  state.pucks[0].vy = 0;

  // Pause ticks do not count toward item spawning.
  state.pause = T.GOAL_PAUSE_TICKS;
  for (let i = 0; i < T.GOAL_PAUSE_TICKS; i++) ah.tick(state);
  assert.equal(state.pause, 0);
  assert.equal(state.item, null);
  assert.equal(state.itemTimer, T.ITEM_INTERVAL_TICKS);

  for (let i = 0; i < T.ITEM_INTERVAL_TICKS - 1; i++) {
    state.hold = 0;
    ah.tick(state);
  }
  assert.equal(state.item, null);

  state.hold = 0;
  ah.tick(state);
  assert.ok(state.item, 'item spawned at 12 s');
  assert.ok(T.ITEM_TYPES.includes(state.item.type));
  assert.ok(state.item.x >= 80 && state.item.x <= T.W - 80);
  assert.ok(Math.abs(state.item.y - T.HALF) <= 110);
  assert.equal(state.item.ttl, T.ITEM_TTL_TICKS);

  // Stays for 10 s, then vanishes.
  for (let i = 0; i < T.ITEM_TTL_TICKS - 1; i++) {
    state.hold = 0;
    ah.tick(state);
  }
  assert.ok(state.item, 'still on table before 10 s');
  assert.equal(state.item.ttl, 1);

  state.hold = 0;
  ah.tick(state);
  assert.equal(state.item, null, 'gone after 10 s');

  // Next item spawns 12 s after the previous spawn.
  const remain = T.ITEM_INTERVAL_TICKS - T.ITEM_TTL_TICKS;
  for (let i = 0; i < remain - 1; i++) {
    state.hold = 0;
    ah.tick(state);
  }
  assert.equal(state.item, null);
  state.hold = 0;
  ah.tick(state);
  assert.ok(state.item, 'second item spawned');
});

test('item pickup goes to the last mallet touching the puck, or nothing if untouched', () => {
  const untouched = fresh({ ahItems: true });
  parkMallets(untouched);
  untouched.item = { id: 1, type: 'shield', x: 300, y: 500, r: T.ITEM_R, ttl: 200, maxTtl: T.ITEM_TTL_TICKS };
  untouched.pucks = [{ id: 1, x: 300, y: 540, vx: 0, vy: -20, spin: 0, lastBy: null }];
  untouched.puck = untouched.pucks[0];
  ah.tick(untouched);
  assert.equal(untouched.item, null);
  assert.equal(untouched.effects[0].shield, false);
  assert.equal(untouched.effects[1].shield, false);
  assert.equal(untouched.lastItem, null);

  const owned = fresh({ ahItems: true });
  parkMallets(owned);
  owned.item = { id: 2, type: 'shield', x: 300, y: 500, r: T.ITEM_R, ttl: 200, maxTtl: T.ITEM_TTL_TICKS };
  owned.pucks = [{ id: 1, x: 300, y: 540, vx: 0, vy: -20, spin: 0, lastBy: 1 }];
  owned.puck = owned.pucks[0];
  ah.tick(owned);
  assert.equal(owned.item, null);
  assert.equal(owned.effects[1].shield, true);
  assert.equal(owned.effects[0].shield, false);
  assert.equal(owned.lastItem.by, 1);
  assert.equal(owned.lastItem.type, 'shield');

  // Mallet hit records lastBy.
  const hitState = fresh({ ahItems: true });
  hitState.pucks = [{ id: 1, x: 300, y: 700, vx: 0, vy: 0, spin: 0, lastBy: null }];
  hitState.puck = hitState.pucks[0];
  Object.assign(hitState.mallets[0], { x: 300, y: 800, tx: 300, ty: 800 });
  ah.handleMove({ type: 'pos', x: 300, y: 560 }, hitState, 0);
  ah.tick(hitState);
  assert.equal(hitState.pucks[0].lastBy, 0);
});

test('multiball splits into 3 pucks, counts every goal, and serves only when all are gone', () => {
  const state = fresh({ ahItems: true, target: 5 });
  parkMallets(state);
  state.item = { id: 1, type: 'multiball', x: 300, y: 500, r: T.ITEM_R, ttl: 200, maxTtl: T.ITEM_TTL_TICKS };
  state.pucks = [{ id: 1, x: 300, y: 580, vx: 0, vy: -20, spin: 0, lastBy: 0 }];
  state.puck = state.pucks[0];

  ah.tick(state);
  ah.tick(state);
  assert.equal(state.pucks.length, 3);
  assert.equal(new Set(state.pucks.map((p) => p.id)).size, 3);
  assert.ok(state.pucks.every((p) => p.lastBy === 0));

  // One puck scores while another stays alive: no pause yet.
  state.pucks = [
    { id: 10, x: 300, y: 20, vx: 0, vy: -25, spin: 0, lastBy: 0 },
    { id: 11, x: 140, y: 650, vx: 0, vy: 0, spin: 0, lastBy: 0 },
  ];
  state.puck = state.pucks[0];
  ah.tick(state);
  ah.tick(state);
  assert.deepEqual(state.scores, [1, 0]);
  assert.equal(state.pause, 0);
  assert.equal(state.pucks.length, 1);
  assert.equal(state.pucks[0].id, 11);

  // Scoring the last puck triggers the serve pause.
  state.pucks[0].x = 300;
  state.pucks[0].y = T.L - 20;
  state.pucks[0].vy = 25;
  ah.tick(state);
  assert.deepEqual(state.scores, [1, 1]);
  assert.equal(state.pause, T.GOAL_PAUSE_TICKS);
  assert.equal(state.pucks.length, 1);
  assert.ok(state.pucks[0].y > T.HALF);
  assert.equal(state.pucks[0].vx, 0);
  assert.equal(state.pucks[0].vy, 0);
  assert.equal(state.pucks[0].lastBy, null);

  // Reaching target score during multiball ends the game at once.
  state.pause = 0;
  state.scores = [4, 1];
  state.pucks = [
    { id: 20, x: 300, y: 20, vx: 0, vy: -25, spin: 0, lastBy: 0 },
    { id: 21, x: 140, y: 650, vx: 0, vy: 0, spin: 0, lastBy: 1 },
  ];
  ah.tick(state);
  assert.equal(state.scores[0], 5);
  assert.equal(state.winner, 0);
  assert.equal(ah.tick(state), false);
});

test('big mallet increases mallet radius x1.6 for 10 s of play', () => {
  const state = fresh({ ahItems: true });
  parkMallets(state);
  state.effects[0].big = T.ITEM_EFFECT_TICKS;
  assert.equal(ah.malletRadius(state, 0), T.BIG_MALLET_R);
  assert.equal(T.BIG_MALLET_R, Math.round(T.MALLET_R * 1.6));
  assert.equal(ah.malletRadius(state, 1), T.MALLET_R);

  assert.equal(ah.handleMove({ type: 'pos', x: -100, y: 0 }, state, 0), null);
  assert.equal(state.mallets[0].tx, T.BIG_MALLET_R);
  assert.equal(state.mallets[0].ty, T.HALF + T.BIG_MALLET_R);

  // Pause ticks do not drain the timer.
  state.pause = 20;
  for (let i = 0; i < 20; i++) ah.tick(state);
  assert.equal(state.effects[0].big, T.ITEM_EFFECT_TICKS);

  // Expires after 10 s of active play.
  for (let i = 0; i < T.ITEM_EFFECT_TICKS; i++) {
    state.hold = 0;
    ah.tick(state);
  }
  assert.equal(state.effects[0].big, 0);
  assert.equal(ah.malletRadius(state, 0), T.MALLET_R);
});

test('wide goal widens the opponent goal for 10 s', () => {
  const wingX = T.GOAL_X0 - 25; // outside normal goal, inside wide goal

  const normal = fresh({ ahItems: true });
  parkMallets(normal);
  normal.pucks = [{ id: 1, x: wingX, y: 30, vx: 0, vy: -20, spin: 0, lastBy: 0 }];
  normal.puck = normal.pucks[0];
  ah.tick(normal);
  ah.tick(normal);
  assert.deepEqual(normal.scores, [0, 0], 'bounces off normal rail');

  const wide = fresh({ ahItems: true });
  parkMallets(wide);
  wide.effects[0].wide = T.ITEM_EFFECT_TICKS; // widens opponent (seat 1) goal
  wide.pucks = [{ id: 1, x: wingX, y: 30, vx: 0, vy: -20, spin: 0, lastBy: 0 }];
  wide.puck = wide.pucks[0];
  ah.tick(wide);
  ah.tick(wide);
  assert.deepEqual(wide.scores, [1, 0], 'scores through wide goal wing');

  wide.pause = 0;
  for (let i = 0; i < T.ITEM_EFFECT_TICKS; i++) {
    wide.hold = 0;
    ah.tick(wide);
  }
  assert.equal(wide.effects[0].wide, 0);
});

test('shield blocks the next puck entering own goal once and bounces it back', () => {
  const state = fresh({ ahItems: true });
  parkMallets(state);
  state.effects[1].shield = true;
  state.pucks = [{ id: 1, x: 300, y: 40, vx: 0, vy: -25, spin: 0, lastBy: 0 }];
  state.puck = state.pucks[0];
  ah.tick(state);
  ah.tick(state);
  assert.deepEqual(state.scores, [0, 0]);
  assert.equal(state.effects[1].shield, false);
  assert.equal(state.lastShieldBlock && state.lastShieldBlock.by, 1);
  assert.ok(state.pucks[0].vy > 0, 'bounced back out');
  assert.ok(state.pucks[0].y >= T.PUCK_R);

  // Second shot goes in.
  state.pucks[0] = { id: 1, x: 300, y: 40, vx: 0, vy: -25, spin: 0, lastBy: 0 };
  ah.tick(state);
  ah.tick(state);
  assert.deepEqual(state.scores, [1, 0]);

  // Seat 0 shield works symmetrically.
  const s0 = fresh({ ahItems: true });
  parkMallets(s0);
  s0.effects[0].shield = true;
  s0.pucks = [{ id: 1, x: 300, y: T.L - 40, vx: 0, vy: 25, spin: 0, lastBy: 1 }];
  s0.puck = s0.pucks[0];
  ah.tick(s0);
  ah.tick(s0);
  assert.deepEqual(s0.scores, [0, 0]);
  assert.equal(s0.effects[0].shield, false);
  assert.equal(s0.lastShieldBlock && s0.lastShieldBlock.by, 0);
  assert.ok(s0.pucks[0].vy < 0);
});

test('10 second rule is suspended during multiball and resumes with one puck', () => {
  const state = fresh({ ahItems: true });
  parkMallets(state);
  state.pucks = [
    { id: 1, x: 140, y: 700, vx: 0, vy: 0, spin: 0, lastBy: 0 },
    { id: 2, x: 460, y: 740, vx: 0, vy: 0, spin: 0, lastBy: 1 },
  ];
  state.puck = state.pucks[0];
  state.hold = 0;
  state.holdSeat = 0;

  for (let i = 0; i < T.HOLD_TICKS + 40; i++) ah.tick(state);
  assert.equal(state.lastFoul, null);
  assert.equal(state.hold, 0);
  assert.equal(state.pucks.length, 2);

  // Back to one puck: 10 s rule resumes normally.
  state.pucks.pop();
  state.puck = state.pucks[0];
  for (let i = 0; i < T.HOLD_TICKS - 1; i++) ah.tick(state);
  assert.equal(state.lastFoul, null);
  ah.tick(state);
  assert.equal(state.lastFoul && state.lastFoul.by, 0);
});

test('state carries no hidden private fields beyond _options', () => {
  const state = fresh({ ahItems: true });
  const privateKeys = Object.keys(state).filter((k) => k.startsWith('_') && k !== '_options');
  assert.deepEqual(privateKeys, []);
  const copy = JSON.parse(JSON.stringify(state));
  assert.equal(copy.itemsOn, true);
  assert.equal(copy.pucks.length, 1);
  assert.equal(copy.effects.length, 2);
});

test('bots handle multiple pucks without mutating state and finish full games with ahItems on', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    for (const seat of [0, 1]) {
      const state = fresh({ ahItems: true, difficulty });
      state.pucks = [
        { id: 1, x: 200, y: 300, vx: 8, vy: 18, spin: 2, lastBy: 1 },
        { id: 2, x: 420, y: 700, vx: -6, vy: -10, spin: 0, lastBy: 0 },
        { id: 3, x: 300, y: 510, vx: 0, vy: 4, spin: 0, lastBy: null },
      ];
      state.puck = state.pucks[0];
      state.item = { id: 1, type: 'wide', x: 320, y: 460, r: T.ITEM_R, ttl: 200, maxTtl: T.ITEM_TTL_TICKS };
      state.effects = [
        { big: 150, wide: 0, shield: true },
        { big: 0, wide: 120, shield: false },
      ];
      const snap = JSON.stringify(state);
      const frozen = deepFreeze(JSON.parse(snap));
      const move = botMod.createBot(seat).getMove(frozen);
      assert.equal(move.type, 'pos');
      assert.equal(ah.handleMove(move, JSON.parse(snap), seat), null);
      assert.equal(JSON.stringify(state), snap);

      // Works on bare view without _options.
      const bare = JSON.parse(snap);
      delete bare._options;
      const move2 = botMod.createBot(seat).getMove(bare);
      assert.equal(move2.type, 'pos');
      assert.equal(ah.handleMove(move2, JSON.parse(snap), seat), null);
    }
  }

  for (const pair of [['hard', 'easy'], ['normal', 'normal']]) {
    const state = fresh({ target: 5, ahItems: true });
    const bots = [botMod.createBot(0), botMod.createBot(1)];
    const views = [{ difficulty: pair[0], ahItems: true }, { difficulty: pair[1], ahItems: true }];
    for (let t = 0; t < 30 * 600 && state.winner === null; t++) {
      for (const seat of [0, 1]) {
        const move = bots[seat].getMove(Object.assign({}, state, { _options: views[seat] }));
        assert.equal(ah.handleMove(move, state, seat), null);
      }
      ah.tick(state);
    }
    assert.notEqual(state.winner, null);
    assert.equal(state.scores[state.winner], 5);
  }
});

test('power puck language keys and rule translations exist in all 5 packs', () => {
  const langDir = path.join(__dirname, '..', 'public', 'js', 'lang');
  const read = (f) => fs.readFileSync(path.join(langDir, f), 'utf8');
  const keys = [
    'ah_items_label', 'ah_items_off', 'ah_items_on',
    'ah_item_multiball', 'ah_item_big', 'ah_item_wide',
    'ah_item_shield', 'ah_shield_block',
  ];

  const base = {
    localStorage: { getItem: () => null, setItem: () => {} },
    __LANG: {},
  };
  base.window = base;
  vm.runInNewContext(read('zh.js'), base, { filename: 'zh.js' });
  vm.runInNewContext(read('en.js'), base, { filename: 'en.js' });
  for (const k of keys) {
    assert.equal(typeof base.__LANG.zh[k], 'string', 'zh ' + k);
    assert.equal(typeof base.__LANG.en[k], 'string', 'en ' + k);
  }

  for (const lang of ['ja', 'ko', 'es']) {
    let texts = null;
    const inline = {};
    const win = { __addLang: (t, _g, inl) => { if (t) texts = t; if (inl) Object.assign(inline, inl); } };
    win.window = win;
    vm.runInNewContext(read(`${lang}.js`), win, { filename: `${lang}.js` });
    vm.runInNewContext(read(`rules-${lang}.js`), win, { filename: `rules-${lang}.js` });
    for (const k of keys) {
      assert.equal(typeof texts[k], 'string', `${lang} ${k}`);
    }
    assert.ok(inline['Power pucks (optional)'], `${lang} rule heading`);
  }
});
