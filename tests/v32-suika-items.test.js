'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const suika = require('../games/suikabattle');
const suikaBot = require('./suikabattle-player');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function withMockedRandom(values, fn) {
  const original = Math.random;
  let i = 0;
  Math.random = () => {
    const v = Array.isArray(values) ? values[i % values.length] : values;
    i++;
    return v;
  };
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function makeGame(playerCount, options) {
  const s = suika.createState();
  s._options = options === undefined ? { suikaItems: true } : options;
  suika.initGame(s, playerCount);
  return s;
}

function makeBigMerge(state, seat, fruitType, randVal) {
  assert.equal(suika.handleMove({ type: 'drop' }, state, seat), null);
  return withMockedRandom(randVal === undefined ? 0 : randVal, () =>
    suika.handleMove({ type: 'merge', fruitType }, state, seat)
  );
}

test('suikabattle items: option is off by default and does nothing when off or solo', () => {
  const off = makeGame(2, {});
  assert.equal(makeBigMerge(off, 0, 6, 0), null);
  assert.deepEqual(off.items[0], []);
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0 }, off, 0), 'sk_items_off');

  const offFalse = makeGame(2, { suikaItems: false });
  assert.equal(makeBigMerge(offFalse, 0, 10, 0), null);
  assert.deepEqual(offFalse.items[0], []);

  const solo = makeGame(1, { suikaItems: true });
  assert.equal(makeBigMerge(solo, 0, 10, 0), null);
  assert.deepEqual(solo.items[0], []);
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0 }, solo, 0), 'sk_items_off');

  const strTrue = makeGame(2, { suikaItems: 'true' });
  assert.equal(makeBigMerge(strTrue, 0, 6, 0), null);
  assert.equal(strTrue.items[0].length, 1);
});

test('suikabattle items: earned on big fruit merge and capped at 2', () => {
  const s = makeGame(2, { suikaItems: true });
  // Small fruit (< threshold 6) gives no item
  assert.equal(makeBigMerge(s, 0, 5, 0), null);
  assert.equal(s.items[0].length, 0);

  // Big fruits earn items up to ITEM_MAX (2)
  assert.equal(makeBigMerge(s, 0, 6, 0.0), null); // rock
  assert.equal(makeBigMerge(s, 0, 7, 0.3), null); // fog
  assert.equal(makeBigMerge(s, 0, 8, 0.6), null); // mirror (ignored, already 2)
  assert.deepEqual(s.items[0], ['rock', 'fog']);
});

test('suikabattle items: targeting, clean, restart without stacking, and eliminated guards', () => {
  const s2 = makeGame(2, { suikaItems: true });
  // Give player 0 a fog item (rand 0.3 -> index 1)
  assert.equal(makeBigMerge(s2, 0, 6, 0.3), null);
  assert.deepEqual(s2.items[0], ['fog']);
  // Cannot target self with attack item
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0, target: 0 }, s2, 0), 'sk_invalid_target');
  // In 2-player game, omitting target auto-picks the only surviving opponent (1)
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0 }, s2, 0), null);
  assert.equal(s2.items[0].length, 0);
  assert.ok(s2.effects[1].fogUntil > Date.now());
  assert.equal(s2.attackSeq, 1);
  assert.equal(s2.itemLog.length, 1);
  assert.equal(s2.itemLog[0].item, 'fog');
  assert.equal(s2.itemLog[0].from, 0);
  assert.equal(s2.itemLog[0].to, 1);

  // Restarting fog resets duration instead of stacking
  const firstFogUntil = s2.effects[1].fogUntil;
  assert.equal(makeBigMerge(s2, 0, 6, 0.3), null);
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0, target: 1 }, s2, 0), null);
  assert.ok(s2.effects[1].fogUntil >= firstFogUntil);
  assert.ok(s2.effects[1].fogUntil - Date.now() <= suika.EFFECT_MS.fog + 200);

  // Rock restarts instead of stacking
  assert.equal(makeBigMerge(s2, 0, 6, 0.0), null);
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0, target: 1 }, s2, 0), null);
  const rock1Seq = s2.effects[1].rock.seq;
  assert.equal(makeBigMerge(s2, 0, 6, 0.0), null);
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0, target: 1 }, s2, 0), null);
  assert.ok(s2.effects[1].rock.seq > rock1Seq);
  assert.ok(s2.effects[1].rock.until - Date.now() <= suika.EFFECT_MS.rock + 200);

  // Mirror item works and restarts instead of stacking
  assert.equal(makeBigMerge(s2, 0, 6, 0.6), null);
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0, target: 1 }, s2, 0), null);
  assert.ok(s2.effects[1].mirrorUntil > Date.now());
  assert.ok(s2.effects[1].mirrorUntil - Date.now() <= suika.EFFECT_MS.mirror + 200);

  // Clean item only targets self
  assert.equal(makeBigMerge(s2, 0, 6, 0.9), null);
  assert.deepEqual(s2.items[0], ['clean']);
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0, target: 1 }, s2, 0), 'sk_invalid_target');
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0 }, s2, 0), null);
  assert.equal(s2.itemLog[s2.itemLog.length - 1].item, 'clean');
  assert.equal(s2.itemLog[s2.itemLog.length - 1].to, 0);

  // Invalid item index
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0 }, s2, 0), 'sk_no_item');
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: -1 }, s2, 0), 'sk_no_item');

  // 3-player game requires explicit target for attacks, and eliminated players cannot attack or be targeted
  const s3 = makeGame(3, { suikaItems: true });
  assert.equal(makeBigMerge(s3, 0, 6, 0.0), null); // rock
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0 }, s3, 0), 'sk_invalid_target');
  assert.equal(suika.handleMove({ type: 'gameover' }, s3, 2), null);
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0, target: 2 }, s3, 0), 'sk_invalid_target');
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0 }, s3, 2), 'sk_you_are_out');
  // Now only opponent 1 is alive, so omitting target auto-picks 1
  assert.equal(suika.handleMove({ type: 'use_item', itemIndex: 0 }, s3, 0), null);
  assert.ok(s3.effects[1].rock);
});

test('suikabattle playerView: guards unset fields, hides opponent items, and does not mutate state', () => {
  // Safe before initGame
  const fresh = suika.createState();
  const preView = suika.playerView(fresh, 0);
  assert.deepEqual(preView.items, []);
  assert.deepEqual(preView.effects, []);
  assert.deepEqual(preView.itemLog, []);

  const s = makeGame(3, { suikaItems: true });
  assert.equal(makeBigMerge(s, 0, 6, 0.0), null); // rock
  assert.equal(makeBigMerge(s, 1, 7, 0.3), null); // fog
  assert.equal(makeBigMerge(s, 1, 8, 0.6), null); // mirror
  const before = JSON.stringify(s);

  const v0 = suika.playerView(s, 0);
  assert.equal(JSON.stringify(s), before, 'playerView must not mutate state');
  assert.deepEqual(v0.items[0], ['rock']);
  assert.deepEqual(v0.items[1], [null, null]);
  assert.deepEqual(v0.items[2], []);
  assert.equal(typeof v0.serverNow, 'number');

  // Spectator view (-1) sees no items
  const vSpec = suika.playerView(s, -1);
  assert.deepEqual(vSpec.items[0], [null]);
  assert.deepEqual(vSpec.items[1], [null, null]);

  // Finished game returns full state
  s.winner = 0;
  assert.equal(suika.playerView(s, 0), s);
});

test('suikabattle bot: earns/uses items from playerView and finishes whole games on all difficulties', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    let sawItemUse = false;
    for (let gameIdx = 0; gameIdx < 6; gameIdx++) {
      const n = gameIdx % 2 === 0 ? 2 : 3;
      const s = makeGame(n, { suikaItems: true, difficulty });
      const bots = [...Array(n).keys()].map((i) => suikaBot.createBot(i));
      for (let step = 0; s.winner === null && step < 1500; step++) {
        const seat = step % n;
        if (s.eliminated[seat]) continue;
        const view = suika.playerView(s, seat);
        const beforeView = JSON.stringify(view);
        const mv = bots[seat].getMove(view);
        assert.equal(JSON.stringify(view), beforeView, 'bot must not mutate view');
        if (mv.type === 'use_item') sawItemUse = true;
        const err = suika.handleMove(mv, s, seat);
        assert.equal(err, null, difficulty + ' bot move refused: ' + JSON.stringify(mv) + ' -> ' + err);
      }
      assert.notEqual(s.winner, null, difficulty + ' game did not finish');
      assert.equal(s.phase, 'gameover');
    }
    assert.ok(sawItemUse, difficulty + ' bot should earn and use at least one item across games');
  }
});

// Fake browser page for renderer item-effect tests
function rendererPage() {
  const texts = [];
  const anyCtx = new Proxy({}, {
    get: (t, k) => {
      if (k in t) return t[k];
      if (/Gradient$/.test(String(k))) return () => ({ addColorStop() {} });
      if (k === 'fillText') return (txt) => texts.push(String(txt));
      return () => {};
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const byId = {};
  const el = (tag) => {
    const e = {
      tag, style: {}, children: [], width: 0, height: 0, on: {},
      classList: { toggle() {}, add() {}, remove() {} },
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(t, f) { this.on[t] = f; },
      getContext: () => anyCtx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 480 }),
      querySelector(q) { return q === '.sk-main' ? (this.main = this.main || el('div')) : q === '.sk' ? this.children[0] || null : null; },
    };
    Object.defineProperty(e, 'id', { set(v) { byId[v] = e; }, get() { return ''; } });
    return e;
  };
  let now = 1000, next = 1;
  const frames = new Map(), sent = [], toasts = [], store = {};
  const win = {
    innerWidth: 400, innerHeight: 800, devicePixelRatio: 1, gameRenderers: new Map(), __ACTIVE_LANG: 'en',
    _players: [{ name: 'Alice' }, { name: 'Bob' }],
    addEventListener() {}, removeEventListener() {}, injectStylesOnce() {},
    makeGameMove: (m) => sent.push(m),
    showToast: (msg) => toasts.push(msg),
    boardFit: () => ({ w: 360, h: 600 }),
    FruitArt: { draw() {}, css: () => '' },
  };
  const sb = {
    window: win, console, Math, setTimeout: () => 0, clearTimeout() {}, performance: { now: () => now },
    document: { createElement: el, getElementById: (i) => byId[i] || null, head: el('head') },
    sessionStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    requestAnimationFrame: (f) => { frames.set(next, f); return next++; },
    cancelAnimationFrame: (id) => frames.delete(id),
    _t: (k) => k, _tf: (k, ...args) => k + ':' + args.join(','),
  };
  vm.createContext(sb);
  vm.runInContext('var self = this;' + read('public/vendor/matter.min.js'), sb);
  win.Matter = sb.Matter;
  vm.runInContext(require('./util-source'), sb);
  vm.runInContext(read('public/js/renderers/suikabattle.js'), sb);
  const r = win.gameRenderers.get('suikabattle');
  const M = win.Matter, realUpdate = M.Engine.update;
  const p = { r, M, sent, toasts, texts, store, win, box: el('div'), byId };
  M.Engine.update = function (e) { p.engine = e; return realUpdate.apply(this, arguments); };
  p.restore = () => { M.Engine.update = realUpdate; };
  p.run = (ms) => {
    const end = now + ms;
    while (now < end - 1e-6) { now += 1000 / 60; const q = [...frames.values()]; frames.clear(); q.forEach((f) => f(now)); }
  };
  p.canvas = () => p.box.children[0].main.children.find((c) => c.tag === 'canvas');
  return p;
}

test('suikabattle renderer: reconnect does not replay old attacks or toasts', () => {
  const p = rendererPage();
  try {
    const st = {
      scores: [10, 20], next: [0, 0], current: [0, 0], eliminated: [false, false],
      watermelons: [0, 0], _playerCount: 2, _options: { suikaItems: true },
      items: [[], []], effects: [{ fogUntil: 0, mirrorUntil: 0, rock: null }, { fogUntil: 0, mirrorUntil: 0, rock: null }],
      attackSeq: 1, serverNow: 10000,
      itemLog: [{ seq: 1, item: 'rock', from: 1, to: 0, at: 5000, until: 25000 }],
    };
    p.r.init(p.box);
    p.r.render(st, p.box, 0, null);
    p.run(100);
    assert.equal(p.toasts.length, 0, 'old attack must not toast on reconnect');
    assert.equal(p.engine.world.bodies.filter((b) => b.label === 'rock').length, 0, 'old rock must not replay on reconnect');
  } finally { p.restore(); }
});

test('suikabattle renderer: rock never merges, crumbles after 20s, and clean removes 3 smallest fruits', () => {
  const p = rendererPage();
  try {
    p.store['suikabattle.snapshot.local.0'] = JSON.stringify({
      version: 1, playerIndex: 0,
      fruits: [
        { type: 0, x: 60, y: 420, angle: 0 },
        { type: 1, x: 120, y: 420, angle: 0 },
        { type: 2, x: 180, y: 420, angle: 0 },
        { type: 5, x: 250, y: 400, angle: 0 },
      ],
    });
    const base = {
      scores: [0, 0], next: [0, 0], current: [0, 0], eliminated: [false, false],
      watermelons: [0, 0], _playerCount: 2, _options: { suikaItems: true },
      items: [[], []], effects: [{ fogUntil: 0, mirrorUntil: 0, rock: null }, { fogUntil: 0, mirrorUntil: 0, rock: null }],
      attackSeq: 0, serverNow: 1000, itemLog: [],
    };
    p.r.init(p.box);
    p.r.render(base, p.box, 0, null);
    p.run(100);

    // Receive a rock attack (seq 1)
    p.r.render({
      ...base, attackSeq: 1, serverNow: 1000,
      itemLog: [{ seq: 1, item: 'rock', from: 1, to: 0, at: 1000, until: 21000 }],
    }, p.box, 0, null);
    assert.equal(p.engine.world.bodies.filter((b) => b.label === 'rock').length, 1);
    assert.equal(p.toasts.length, 1);

    // Second rock restarts timer instead of stacking a second rock
    p.r.render({
      ...base, attackSeq: 2, serverNow: 2000,
      itemLog: [{ seq: 2, item: 'rock', from: 1, to: 0, at: 2000, until: 22000 }],
    }, p.box, 0, null);
    assert.equal(p.engine.world.bodies.filter((b) => b.label === 'rock').length, 1);

    // Clean removes 3 smallest fruits (0, 1, 2), leaving fruit 5 and the rock
    p.r.render({
      ...base, attackSeq: 3, serverNow: 2000,
      itemLog: [{ seq: 3, item: 'clean', from: 0, to: 0, at: 2000, until: 2000 }],
    }, p.box, 0, null);
    const leftFruits = p.engine.world.bodies.filter((b) => b.label === 'fruit');
    assert.equal(leftFruits.length, 1);
    assert.equal(Math.round(leftFruits[0].circleRadius), 52); // kiwi (type 5)
    assert.equal(p.engine.world.bodies.filter((b) => b.label === 'rock').length, 1);

    // After 20s the rock crumbles
    p.run(20500);
    assert.equal(p.engine.world.bodies.filter((b) => b.label === 'rock').length, 0);
  } finally { p.restore(); }
});

test('suikabattle renderer: mirror reverses left and right drop position', () => {
  const p = rendererPage();
  try {
    const base = {
      scores: [0, 0], next: [0, 0], current: [0, 0], eliminated: [false, false],
      watermelons: [0, 0], _playerCount: 2, _options: { suikaItems: true },
      items: [[], []], effects: [{ fogUntil: 0, mirrorUntil: 0, rock: null }, { fogUntil: 0, mirrorUntil: 0, rock: null }],
      attackSeq: 0, serverNow: 1000, itemLog: [],
    };
    p.r.init(p.box);
    p.r.render(base, p.box, 0, null);
    p.run(50);

    p.r.render({
      ...base, attackSeq: 1, serverNow: 1000,
      itemLog: [{ seq: 1, item: 'mirror', from: 1, to: 0, at: 1000, until: 6000 }],
    }, p.box, 0, null);

    // Clicking on the left (x=40) drops on the mirrored right side (x=280)
    p.canvas().on.click({ clientX: 40 });
    const fruit = p.engine.world.bodies.find((b) => b.label === 'fruit');
    assert.ok(fruit, 'fruit was dropped');
    assert.ok(Math.abs(fruit.position.x - 280) < 2, 'expected mirrored x near 280, got ' + fruit.position.x);
  } finally { p.restore(); }
});
