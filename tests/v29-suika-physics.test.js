// The fruit box runs real Matter.js in a fake page: frames come from a hand-cranked clock.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function page() {
  const anyCtx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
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
  let now = 0, next = 1;
  const frames = new Map(), sent = [], store = {};
  const win = {
    innerWidth: 400, innerHeight: 800, devicePixelRatio: 1, gameRenderers: new Map(), __ACTIVE_LANG: 'en',
    addEventListener() {}, removeEventListener() {}, injectStylesOnce() {}, makeGameMove: (m) => sent.push(m),
    boardFit: () => ({ w: 360, h: 600 }),
    FruitArt: { draw() {}, css: () => '' },
  };
  const sb = {
    window: win, console, Math, setTimeout: () => 0, clearTimeout() {}, performance: { now: () => now },
    document: { createElement: el, getElementById: (i) => byId[i] || null, head: el('head') },
    sessionStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    requestAnimationFrame: (f) => { frames.set(next, f); return next++; },
    cancelAnimationFrame: (id) => frames.delete(id),
    _t: (k) => k, _tf: (k) => k,
  };
  vm.createContext(sb);
  vm.runInContext('var self = this;' + read('public/vendor/matter.min.js'), sb); // same realm, or Matter treats our option objects as foreign
  win.Matter = sb.Matter;
  vm.runInContext(require('./util-source'), sb);
  vm.runInContext(read('public/js/renderers/suikabattle.js'), sb);
  const r = win.gameRenderers.get('suikabattle');
  const M = win.Matter, realUpdate = M.Engine.update;
  const p = { r, M, sent, store, win, head: sb.document.head, infoBar: () => byId['suika-info'], steps: 0, engines: new Set(), box: el('div') };
  M.Engine.update = function (e) { p.steps++; p.engine = e; return realUpdate.apply(this, arguments); };
  p.restore = () => { M.Engine.update = realUpdate; };
  p.run = (ms, hz) => {
    const end = now + ms;
    while (now < end - 1e-6) { now += 1000 / hz; const q = [...frames.values()]; frames.clear(); q.forEach((f) => f(now)); }
  };
  p.state = { scores: [0], next: [0], current: [0], eliminated: [false], watermelons: [0], _playerCount: 1 };
  p.start = () => { p.r.init(p.box); p.r.render(p.state, p.box, 0, null); };
  return p;
}

test('suikabattle: physics speed does not depend on the screen refresh rate', () => {
  for (const hz of [30, 60, 90, 144]) {
    const p = page();
    try {
      p.start();
      p.run(100, hz);
      p.steps = 0;
      p.run(2000, hz);
      assert.ok(Math.abs(p.steps - 120) <= 3, hz + ' Hz ran ' + p.steps + ' steps in 2 s');
    } finally { p.restore(); }
  }
});

test('suikabattle: a rematch leaves one loop running and an empty box', () => {
  const p = page();
  try {
    p.start();
    p.run(200, 60);
    p.box.children[0].main.children.find((c) => c.tag === 'canvas').on.click({ clientX: 100 });
    p.run(200, 60);
    assert.equal(p.engine.world.bodies.filter((b) => b.label === 'fruit').length, 1);
    const old = p.engine;
    p.r.init(p.box); // the second game
    p.run(100, 60);
    p.steps = 0;
    p.run(1000, 60);
    assert.ok(Math.abs(p.steps - 60) <= 2, 'one loop, got ' + p.steps + ' steps in 1 s');
    assert.notEqual(p.engine, old);
  } finally { p.restore(); }
});

test('suikabattle: a merged fruit keeps the momentum of the two it came from', () => {
  const p = page();
  try {
    // Saved board: a resting cherry and a twin flying into it from the left
    p.store['suikabattle.snapshot.local.0'] = JSON.stringify({ version: 1, playerIndex: 0, fruits: [
      { type: 0, x: 200, y: 200, vx: 0, vy: 0, angle: 0.5 },
      { type: 0, x: 155, y: 200, vx: 8, vy: 0, angle: 0 }] });
    p.start();
    let merged = null;
    for (let i = 0; i < 12 && !merged; i++) {
      p.run(1000 / 60, 60);
      merged = p.engine && p.engine.world.bodies.find((b) => b.label === 'fruit' && Math.round(b.circleRadius) === 24);
    }
    assert.ok(merged, 'the two cherries became a strawberry');
    // equal masses, 8 + 0 -> 4 each way round; air drag and the contact itself take a little
    assert.ok(merged.velocity.x > 3 && merged.velocity.x < 4.2, 'vx ' + merged.velocity.x);
    assert.equal(JSON.stringify(p.sent), JSON.stringify([{ type: 'merge', fruitType: 1 }]));
  } finally { p.restore(); }
});

test('suikabattle: a state that arrives before the physics library still sets the first fruit', () => {
  const p = page();
  try {
    p.win.Matter = undefined; // first visit: the script is still loading
    p.state.current = [3]; p.state.next = [2];
    p.start();
    assert.equal(p.infoBar().innerHTML, undefined);
    p.win.Matter = p.M;
    p.head.children.find((c) => c.tag === 'script').onload();
    assert.match(p.infoBar().innerHTML, /sk_next_label/);
  } finally { p.restore(); }
});

test('suikabattle: twins that lie side by side merge, and nothing is pressed through a wall', () => {
  const run = (fruits, ms) => {
    const p = page();
    try {
      p.store['suikabattle.snapshot.local.0'] = JSON.stringify({ version: 1, playerIndex: 0, fruits });
      p.start();
      p.run(ms, 60);
      return p.engine.world.bodies.filter((b) => b.label === 'fruit').map((b) => ({ x: b.position.x, r: Math.round(b.circleRadius) }));
    } finally { p.restore(); }
  };
  // Resting on the floor, 0.4 closer than two circles: the polygons Matter uses do not meet
  const flat = run([{ type: 6, x: 80, y: 420, angle: 0 }, { type: 6, x: 199.6, y: 420, angle: 0 }], 50);
  assert.equal(flat.map((f) => f.r).join(), '68');
  for (const vx of [-70, 70]) {
    const [cherry] = run([{ type: 0, x: 160, y: 300, vx, vy: 0, angle: 0 }], 1500);
    assert.ok(cherry.x > 0 && cherry.x < 320, 'a cherry left the box, x = ' + cherry.x);
  }
});

test('suikabattle: a new game starts with an empty box, a reconnect gets its box back', () => {
  const p = page();
  const fruitsIn = () => p.engine.world.bodies.filter((b) => b.label === 'fruit').length;
  const show = (gameId) => { p.r.render({ ...p.state, gameId }, p.box, 0, null); p.run(100, 60); return fruitsIn(); };
  try {
    p.r.init(p.box);
    assert.equal(show('one'), 0);
    p.box.children[0].main.children.find((c) => c.tag === 'canvas').on.click({ clientX: 160 });
    p.run(200, 60);
    assert.equal(fruitsIn(), 1);
    assert.ok(Object.keys(p.store).length, 'the box is saved');

    p.r.init(p.box); // same game after a reload
    assert.equal(show('one'), 1);
    assert.equal(show('two'), 0, 'back to the room and started again: same renderer, new game');

    p.box.children[0].main.children.find((c) => c.tag === 'canvas').on.click({ clientX: 160 });
    p.run(200, 60);
    p.r.init(p.box); // play again: only the host used to throw the saved box away
    assert.equal(show('three'), 0);
  } finally { p.restore(); }
});
