'use strict';
// Solo and race games: how a run alone ends, 24 with a timer, and what the renderers of
// sheeptile, twentyfour and pool tell the player.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sudoku = require('../games/sudoku');
const numberbomb = require('../games/numberbomb');
const twentyfour = require('../games/twentyfour');
const sheeptile = require('../games/sheeptile');
const physics = require('../games/lib/pool-physics');
const snooker = require('../games/lib/snooker');

const start = (mod, n, options) => {
  const s = mod.createState();
  s._options = options || {};
  mod.initGame(s, n);
  return s;
};
const source = (id) => fs.readFileSync(path.join(__dirname, '../public/js/renderers', id + '.js'), 'utf8');

// A page with just enough DOM for a renderer: elements by id, one canvas that notes its texts.
function page(id) {
  const els = {}, texts = [], keys = {};
  const ctx2d = new Proxy({}, { get: (t, k) => (k === 'fillText' ? (s) => texts.push(s) : k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const el = () => {
    const e = {
      style: { setProperty() {}, removeProperty() {} }, dataset: {}, children: [], innerHTML: '', textContent: '',
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener() {}, removeEventListener() {}, setAttribute() {},
      appendChild(c) { e.children.push(c); }, querySelector: () => el(), querySelectorAll: () => [],
      getContext: () => ctx2d, getClientRects: () => [{}], getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
      closest: () => null, focus() {},
    };
    return e;
  };
  const moves = [];
  const win = {
    _t: (k) => k, _tf: (k) => k, escapeHtml: String, injectStylesOnce() {}, addEventListener() {}, removeEventListener() {},
    makeGameMove: (m) => moves.push(m), innerWidth: 400, innerHeight: 800, matchMedia: () => ({ matches: false }), listOf: (l) => l.join(),
    getPlayerName: (i) => 'P' + i, performance, console,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    document: {
      createElement: el, body: el(), documentElement: el(), querySelector: () => null,
      getElementById: (i) => (els[i] = els[i] || el()),
      addEventListener: (type, fn) => { keys[type] = fn; }, removeEventListener() {},
    },
  };
  win.window = win;
  vm.runInNewContext(source(id), win);
  const renderer = win.gameRenderers.get(id), box = el();
  renderer.init(box);
  return {
    els, texts, moves,
    show(view, seat) { texts.length = 0; renderer.render(JSON.parse(JSON.stringify(view)), box, seat, view.winner); },
    press: (key) => keys.keydown({ key, preventDefault() {}, target: null }),
  };
}

test('sudoku and number bomb: running out of lives alone is a loss, not a draw', () => {
  const s = start(sudoku, 1);
  const [r, c] = [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((a) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((b) => [a, b])).find(([a, b]) => !s.given[a][b]);
  const wrong = (s.solution[r][c] % 9) + 1;
  for (let i = 0; i < 3; i++) sudoku.handleMove({ type: 'fill', row: r, col: c, val: wrong }, s, 0);
  assert.equal(s.winner, -2);

  const n = start(numberbomb, 1);
  for (let i = 0; i < 3; i++) assert.equal(numberbomb.handleMove({ guess: n.bomb }, n, 0), null);
  assert.equal(n.winner, -2);
});

test('24 with a timer: the round ends once everybody has solved it', () => {
  const s = start(twentyfour, 2, { roundTime: 60 });
  s.numbers = [1, 2, 3, 4];
  assert.equal(twentyfour.handleMove({ expression: '1*2*3*4' }, s, 1), null);
  assert.equal(s.phase, 'playing');
  assert.equal(twentyfour.handleMove({ expression: '4*3*2*1' }, s, 0), null);
  assert.equal(s.phase, 'round_end');
  assert.equal(s.roundsWon[0] + s.roundsWon[1], 1);
});

test('24: 10 to 13 can be typed on a keyboard, next to a 1 as well', () => {
  const p = page('twentyfour');
  const type = (numbers, keys) => {
    p.show({ numbers, phase: 'playing', roundsWon: [0], playerSubmissions: {}, winner: null }, 0);
    p.moves.length = 0;
    for (const k of keys) p.press(k);
    p.press('Enter');
    return p.moves[0] && p.moves[0].expression;
  };
  assert.equal(type([12, 1, 2, 11], '12*2+1-11'), '12*2+1-11');
  assert.equal(type([13, 11, 3, 1], '1*(13+11)'), '1*(13+11)');
  assert.equal(type([10, 10, 4, 4], '10*10-4'), '10*10-4');
});

test('sheeptile: the figures of level 2 leave out level 1, and only a triple is called a triple', () => {
  const s = start(sheeptile, 1);
  const me = s.players[0], ids = s.levelTileIds[1];
  const progress = (...pats) => {
    me.removed = Object.fromEntries(pats.map((_, i) => [ids[i], true]));
    me.slot = pats.map((pattern, i) => ({ pattern, fromId: ids[i] }));
  };
  // Does the banner come up when `change` follows a slot with two tiles?
  const banner = (change) => {
    progress(1, 2);
    const p = page('sheeptile');
    p.show(s, 0);
    change();
    p.show(s, 0);
    return p.texts.includes('st_triple_match');
  };
  assert.equal(banner(() => { me.removed[ids[2]] = true; me.slot = []; }), true, 'three of a kind');
  assert.equal(banner(() => sheeptile.handleMove({ type: 'power_undo' }, s, 0)), false, 'undo');
  assert.equal(banner(() => sheeptile.handleMove({ type: 'power_pop3' }, s, 0)), false, 'remove three');
  assert.equal(banner(() => progress()), false, 'restart');

  me.level = 2;
  me.slot = [];
  me.removed = Object.fromEntries(ids.map((id) => [id, true]));
  const p = page('sheeptile'), total = s.levelTileIds[2].length;
  p.show(s, 0);
  assert.match(p.els['sheep-left'].innerHTML, new RegExp('class="st-big">' + total + '<small> / ' + total));
});

test('pool: the aiming line is as long as the cue ball really rolls', () => {
  const src = source('pool');
  const k = Function('return ' + /ROLL_PER_V2 = (.*);/.exec(src)[1])();
  const [pool, sn] = [...src.matchAll(/ MAX_SPEED: (\d+),\s+BREAK_SPEED: (\d+)/g)].map((m) => [+m[1], +m[2]]);
  for (const [table, speeds] of [[physics.DEFAULT_TABLE, pool], [snooker.SNOOKER_TABLE, sn]]) {
    for (const isBreak of [false, true]) {
      const open = Object.assign({}, table, { W: 1e5, H: 1e5, POCKETS: [] }), power = 0.2;
      let x = 0;
      physics.simulateShot([{ id: 0, x: 5e4, y: 5e4 }], 0, power, { table: open, isBreak, recordFrames: false, onTick: (b) => { x = b[0].x; } });
      const shown = (power * speeds[isBreak ? 1 : 0]) ** 2 * k;
      assert.ok(Math.abs(x - 5e4 - shown) < 0.03 * shown, `${shown} shown, ${x - 5e4} rolled`);
    }
  }
});
