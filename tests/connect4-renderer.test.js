const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const game = require('../games/connect4');

function setup() {
  const raf = [];
  const arcs = [];
  const moves = [];
  const listeners = {};
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient') return () => gradient;
      if (k === 'clearRect') return () => { arcs.length = 0; };
      if (k === 'arc') return (x, y, r) => { arcs.push({ x, y, r }); };
      return () => {};
    },
  });
  const canvas = {
    style: {}, getContext: () => ctx,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: parseFloat(canvas.style.width), bottom: parseFloat(canvas.style.height) }),
  };
  let now = 1000;
  const window = {
    innerWidth: 390, innerHeight: 844, devicePixelRatio: 1,
    boardFit: () => ({ w: 360, h: 520 }), Motion: { reduced: () => false },
    addEventListener() {}, removeEventListener() {},
    makeGameMove: (m) => moves.push(m),
  };
  const sandbox = {
    window, performance: { now: () => now }, _t: (k) => k,
    document: { createElement: () => canvas },
    sessionStorage: { getItem: () => '0' },
    requestAnimationFrame: (fn) => raf.push(fn), cancelAnimationFrame: () => { raf.length = 0; },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/renderers/connect4.js'), 'utf8'), sandbox);
  const r = window.gameRenderers.get('connect4');
  r.init({ appendChild() {} });
  const frame = (ms) => { now += ms; raf.splice(0).forEach((fn) => fn(now)); };
  const W = parseFloat(canvas.style.width);
  const cs = (W - 4) / 7.32;
  const cell = (row, col) => ({ x: (W - 7 * cs) / 2 + (col + 0.5) * cs, y: (0.98 + 0.16 + row + 0.5) * cs });
  // A disc is the only thing drawn with radius 0.45 cells
  const discs = () => arcs.filter((a) => Math.abs(a.r - cs * 0.45) < 0.01);
  const discAt = (row, col) => discs().some((d) => Math.abs(d.x - cell(row, col).x) < 1 && Math.abs(d.y - cell(row, col).y) < 1);
  return { r, raf, frame, moves, cell, listeners, discs, discAt };
}

function newState() {
  const s = game.createState();
  if (game.initGame) game.initGame(s, 2);
  return s;
}
const play = (s, col) => assert.equal(game.handleMove({ col }, s, s.currentPlayer), null);
const copy = (s) => JSON.parse(JSON.stringify(game.playerView ? game.playerView(s, 0) : s));

test('connect4 renderer: the opponent\'s disc falls to the row it lands in, also on a stacked column and on the first move', () => {
  const env = setup();
  const s = newState();
  s.currentPlayer = 1;
  env.r.render(copy(s), null, 0, null);
  play(s, 3);
  env.r.render(copy(s), null, 0, null);
  assert.equal(env.raf.length, 1, 'the very first move is animated');
  env.frame(5000);
  play(s, 3);
  env.r.render(copy(s), null, 0, null);
  env.frame(5000);
  play(s, 3);
  env.r.render(copy(s), null, 0, null);
  env.frame(16);
  assert.ok(env.discAt(5, 3) && env.discAt(4, 3), 'discs already in the column stay put');
  assert.ok(!env.discAt(3, 3), 'the new one is still in the air');
  for (let i = 0; i < 200 && env.raf.length; i++) {
    env.frame(16);
    assert.ok(env.discs().every((d) => d.y <= env.cell(5, 3).y + 1));
  }
  assert.ok(env.discAt(3, 3), 'and lands on top of the stack');
  assert.equal(env.raf.length, 0, 'no animation frames are requested once it has landed');
});

test('connect4 renderer: your own disc is dropped once, and not again when the server confirms it', () => {
  const env = setup();
  const s = newState();
  env.r.render(copy(s), null, 0, null);
  env.listeners.click({ clientX: env.cell(0, 2).x });
  assert.deepEqual(env.moves.map((m) => m.col), [2]);
  env.listeners.click({ clientX: env.cell(0, 2).x });
  assert.equal(env.moves.length, 1, 'a second tap before the answer sends nothing');
  env.frame(5000);
  assert.ok(env.discAt(5, 2), 'it stays on the board while waiting for a slow server');
  play(s, 2);
  env.r.render(copy(s), null, 0, null);
  assert.equal(env.raf.length, 0);
  assert.ok(env.discAt(5, 2));
});
