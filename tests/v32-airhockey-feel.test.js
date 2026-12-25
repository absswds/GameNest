'use strict';
// How the table feels under a finger: the real renderer on a fake canvas, the real physics behind a
// delay, and one clock for both.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const game = require('../games/airhockey');

const root = path.join(__dirname, '..');
const FRAME = 16.67, TICK = 33;

// w x h is the room for the table; wider than high = phone held sideways
function phone(w, h, delay = 15) {
  let now = 1000, seq = 1, last = null;
  const frames = new Map(), later = [], on = {}, drawn = { pucks: [] };
  const after = (ms, f) => later.push([now + ms, f]);
  const ctx = new Proxy({
    beginPath() { last = null; },
    arc(x, y, r) { last = { x, y, r }; },
    clearRect() { drawn.pucks = []; drawn.mallet = null; },
    fill() {
      if (!last) return;
      if (ctx.fillStyle === '#263238') drawn.pucks.push(last);
      if (ctx.fillStyle === '#ef5350' && last.r >= 40) drawn.mallet = last;
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 20 }),
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const canvas = {
    style: {}, classList: { add() {}, remove() {} }, getContext: () => ctx, setPointerCapture() {},
    addEventListener: (type, f) => { on[type] = f; }, getClientRects: () => [1], getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  const box = { querySelector: () => canvas, closest: () => null };
  const state = game.createState();
  state._options = {};
  game.initGame(state, 2);
  state.pause = 0;
  const side = w > h;
  const win = {
    innerWidth: side ? 844 : 390, innerHeight: side ? 390 : 844, devicePixelRatio: 1, gameRenderers: new Map(), __ACTIVE_LANG: 'zh',
    addEventListener() {}, removeEventListener() {}, injectStylesOnce() {}, boardFit: () => ({ w, h }),
    makeGameMove: (m) => after(delay, () => game.handleMove(m, state, 0)),
  };
  const sb = {
    window: win, console, Math, performance: { now: () => now }, _t: (k) => k, _tf: (k) => k,
    document: { body: { contains: () => true }, documentElement: { getAttribute: () => null }, head: {}, createElement: () => ({ style: {} }), getElementById: () => null },
    requestAnimationFrame: (f) => { frames.set(seq, f); return seq++; }, cancelAnimationFrame: (i) => frames.delete(i),
    setTimeout: (f, ms) => { after(ms || 0, f); return seq++; }, clearTimeout() {},
  };
  vm.createContext(sb);
  vm.runInContext(require('./util-source'), sb);
  vm.runInContext(fs.readFileSync(path.join(root, 'public/js/renderers/airhockey.js'), 'utf8'), sb);
  const r = win.gameRenderers.get('airhockey');
  const show = () => r.render(JSON.parse(JSON.stringify(state)), box, 0, null);
  r.init(box);
  show();
  const px = Math.min(w / ((side ? 1000 : 600) + 68), h / ((side ? 600 : 1000) + 68)); // px per table unit
  const lift = win._ahControls.TOUCH_OFFSET_PX;
  const touch = (type, x, y) => on[type](Object.assign({ type, pointerId: 1, pointerType: 'touch', button: 0, preventDefault() {} },
    side ? { clientX: (1034 - y) * px - lift, clientY: (34 + x) * px } : { clientX: (34 + x) * px, clientY: (34 + y) * px + lift }));
  let tickAt = now + TICK, frameAt = now + FRAME;
  // finger(t) = where the mallet should be; each(drawn, t) after every frame
  const run = (ms, finger, each) => {
    for (let t = 0; t < ms; t++) {
      now++;
      if (t % 8 === 0) { const p = finger(t); touch('pointermove', p.x, p.y); }
      for (let i = 0; i < later.length; i++) if (later[i][0] <= now) later.splice(i--, 1)[0][1]();
      if (now >= tickAt) { tickAt += TICK; game.tick(state); after(delay, show); }
      if (now >= frameAt) {
        frameAt += FRAME;
        const q = [...frames.values()];
        frames.clear();
        q.forEach((f) => f(now));
        if (each) each(drawn, t);
      }
    }
  };
  return { state, px, touch, run, drawn };
}

const gap = (d) => Math.hypot(d.mallet.x - d.pucks[0].x, d.mallet.y - d.pucks[0].y) - 66;

for (const [name, w, h] of [['upright', 356, 569], ['sideways', 390, 246]]) {
  test(name + ' phone: the mallet stays under a finger that flicks', () => {
    const p = phone(w, h);
    Object.assign(p.state.puck, { x: 60, y: 100, vx: 0, vy: 0 });
    const at = (t) => ({ x: 300, y: 900 - 340 * Math.min(1, t / 120) });
    p.touch('pointerdown', 300, 900);
    p.run(200, () => at(0));
    let worst = 0;
    p.run(400, at, (d, t) => { worst = Math.max(worst, Math.abs(d.mallet.y - at(t).y) * p.px); });
    assert.ok(worst < 12, `the mallet trailed by ${Math.round(worst)} px`);
  });
}

test('the mallet never slides over the puck, and the picture ends where the server has it', () => {
  for (const delay of [5, 40]) for (const speed of [0, 15, 34]) for (const ms of [90, 250]) for (const off of [-25, 0, 40]) {
    const p = phone(390, 246, delay);
    const label = JSON.stringify({ delay, speed, ms, off });
    Object.assign(p.state.puck, { x: 300 + off, y: 560, vx: 0, vy: speed });
    p.touch('pointerdown', 300, 860);
    p.run(60, () => ({ x: 300, y: 860 }));
    let deepest = 0;
    p.run(600, (t) => ({ x: 300, y: Math.max(545, 860 - 315 * t / ms) }), (d) => { deepest = Math.max(deepest, -gap(d)); });
    assert.ok(deepest < 1, `${label}: ${Math.round(deepest)} units into the puck`);
    const seen = p.drawn.pucks[0], real = p.state.puck;
    assert.ok(Math.hypot(seen.x - real.x, seen.y - real.y) < 90 + 38 * delay / 10, label + ': the puck drifted off');
  }
});

test('a puck against the rail or waiting to be served stops the mallet at its edge', () => {
  for (const wait of [false, true]) {
    const p = phone(356, 569);
    Object.assign(p.state.puck, { x: wait ? 300 : 26, y: 800, vx: 0, vy: 0 });
    if (wait) p.state.pause = 60;
    const to = p.state.puck.x;
    p.touch('pointerdown', 450, 800);
    p.run(100, () => ({ x: 450, y: 800 }));
    let deepest = 0;
    p.run(500, (t) => ({ x: Math.max(to, 450 - t), y: 800 }), (d) => { deepest = Math.max(deepest, -gap(d)); });
    assert.ok(deepest < 1, `${wait ? 'serve' : 'rail'}: ${Math.round(deepest)} units into the puck`);
  }
});
