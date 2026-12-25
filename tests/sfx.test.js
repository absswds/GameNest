'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function loadSfxSandbox(opts = {}) {
  const storage = new Map(Object.entries(opts.initialStorage || {}));
  let now = opts.startTime !== undefined ? opts.startTime : 1000;
  const docListeners = {};
  const acInstances = [];

  class FakeParam {
    constructor(val = 0) {
      this.value = val;
      this.calls = [];
    }
    setValueAtTime(v, t) { this.value = v; this.calls.push(['set', v, t]); }
    linearRampToValueAtTime(v, t) { this.value = v; this.calls.push(['linear', v, t]); }
    exponentialRampToValueAtTime(v, t) {
      if (v <= 0) throw new RangeError('exponentialRamp target must be > 0');
      this.value = v;
      this.calls.push(['exp', v, t]);
    }
  }

  class FakeAudioContext {
    constructor() {
      this.state = opts.initialState || 'running';
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = { kind: 'destination' };
      this.oscillators = [];
      this.gains = [];
      this.filters = [];
      this.bufferSources = [];
      this.resumed = 0;
      acInstances.push(this);
    }
    resume() {
      this.resumed++;
      this.state = 'running';
      return Promise.resolve();
    }
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: new FakeParam(440),
        connected: [],
        startedAt: null,
        stoppedAt: null,
        connect(dest) { this.connected.push(dest); },
        start(t) { this.startedAt = t; },
        stop(t) { this.stoppedAt = t; },
      };
      this.oscillators.push(osc);
      return osc;
    }
    createGain() {
      const g = {
        gain: new FakeParam(1),
        connected: [],
        connect(dest) { this.connected.push(dest); },
      };
      this.gains.push(g);
      return g;
    }
    createBiquadFilter() {
      const f = {
        type: 'lowpass',
        frequency: new FakeParam(350),
        Q: new FakeParam(1),
        connected: [],
        connect(dest) { this.connected.push(dest); },
      };
      this.filters.push(f);
      return f;
    }
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData() { return data; },
      };
    }
    createBufferSource() {
      const src = {
        buffer: null,
        connected: [],
        startedAt: null,
        stoppedAt: null,
        connect(dest) { this.connected.push(dest); },
        start(t) { this.startedAt = t; },
        stop(t) { this.stoppedAt = t; },
      };
      this.bufferSources.push(src);
      return src;
    }
  }

  const sandbox = {
    console,
    Math,
    Number,
    Object,
    Array,
    String,
    Boolean,
    Promise,
    Date: { now: () => now },
    performance: { now: () => now },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    localStorage: {
      getItem(k) { return storage.has(k) ? storage.get(k) : null; },
      setItem(k, v) { storage.set(k, String(v)); },
      removeItem(k) { storage.delete(k); },
    },
    document: {
      addEventListener(ev, fn) {
        docListeners[ev] = docListeners[ev] || [];
        docListeners[ev].push(fn);
      },
    },
  };
  if (opts.withAudioContext !== false) {
    sandbox.AudioContext = FakeAudioContext;
  }
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const code = fs.readFileSync(path.join(ROOT, 'public/js/ui/sfx.js'), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: 'public/js/ui/sfx.js' });

  return {
    GNSfx: sandbox.GNSfx,
    acInstances,
    docListeners,
    storage,
    setTime(t) { now = t; },
    advance(dt) { now += dt; },
    triggerGesture(ev = 'pointerdown') {
      for (const fn of docListeners[ev] || []) fn();
    },
  };
}

test('GNSfx preset table has ~10 short presets under 250ms except win/lose and low default volume', () => {
  const { GNSfx } = loadSfxSandbox();
  assert.ok(GNSfx && typeof GNSfx.play === 'function');
  const expected = ['tap', 'hit', 'wall', 'score', 'goal', 'win', 'lose', 'dice', 'tick', 'pop', 'whoosh', 'wrong'];
  for (const name of expected) {
    const p = GNSfx.PRESETS[name];
    assert.ok(p, `preset ${name} exists`);
    assert.ok(p.durationMs > 0, `${name} has positive duration`);
    assert.ok(p.minIntervalMs > 0, `${name} has positive rate-limit interval`);
    if (name !== 'win' && name !== 'lose') {
      assert.ok(p.durationMs <= 250, `${name} duration (${p.durationMs}ms) <= 250ms`);
    }
  }
  const vol = GNSfx.getVolume();
  assert.ok(vol > 0 && vol <= 0.35, `default master volume (${vol}) is low`);
});

test('GNSfx never throws without AudioContext and returns false', () => {
  const { GNSfx, triggerGesture } = loadSfxSandbox({ withAudioContext: false });
  assert.doesNotThrow(() => {
    triggerGesture('pointerdown');
    assert.equal(GNSfx.unlock(), false);
    assert.equal(GNSfx.play('tap'), false);
    assert.equal(GNSfx.play('hit', { volume: 0.7, pitch: 1.2 }), false);
    assert.equal(GNSfx.play('nonexistent'), false);
    GNSfx.setVolume(0.5);
  });
});

test('GNSfx lazily creates one AudioContext on first user gesture and respects gn_muted', () => {
  const env = loadSfxSandbox({ initialState: 'suspended' });
  const { GNSfx, acInstances } = env;

  assert.equal(acInstances.length, 0, 'no AudioContext before user gesture');
  assert.equal(GNSfx.play('hit'), false, 'does not play before first gesture');
  assert.equal(acInstances.length, 0, 'still no AudioContext before gesture');

  env.triggerGesture('pointerdown');
  assert.equal(acInstances.length, 1, 'creates AudioContext on first user gesture');
  assert.equal(acInstances[0].resumed, 1);
  assert.equal(acInstances[0].gains[0].gain.value, GNSfx.getVolume());

  env.triggerGesture('keydown');
  assert.equal(acInstances.length, 1, 'reuses the single AudioContext');

  assert.equal(GNSfx.play('hit', { volume: 0.6, pitch: 1.1 }), true);
  assert.equal(acInstances[0].oscillators.length, 1);
  assert.equal(acInstances[0].bufferSources.length, 1);

  env.storage.set('gn_muted', '1');
  assert.equal(GNSfx.isMuted(), true);
  env.advance(500);
  assert.equal(GNSfx.play('score'), false, 'muted blocks playback');
  assert.equal(acInstances[0].oscillators.length, 1, 'no oscillators created while muted');

  env.storage.set('gn_muted', '0');
  assert.equal(GNSfx.isMuted(), false);
  assert.equal(GNSfx.play('score'), true, 'unmuting restores playback');
  assert.ok(acInstances[0].oscillators.length > 1);
});

test('GNSfx rate-limits per sound and resets cleanly', () => {
  const env = loadSfxSandbox({ startTime: 2000 });
  const { GNSfx, acInstances } = env;
  env.triggerGesture('pointerdown');

  assert.equal(GNSfx.play('hit'), true);
  const countAfterFirst = acInstances[0].oscillators.length;

  env.advance(30);
  assert.equal(GNSfx.play('hit'), false, 'second hit within 60ms is rate-limited');
  assert.equal(acInstances[0].oscillators.length, countAfterFirst);

  assert.equal(GNSfx.play('wall'), true, 'different sound is not blocked by hit cooldown');
  const countAfterWall = acInstances[0].oscillators.length;

  env.advance(40); // 70ms since first hit
  assert.equal(GNSfx.play('hit'), true, 'hit allowed again after cooldown');
  assert.ok(acInstances[0].oscillators.length > countAfterWall);

  assert.equal(GNSfx.play('hit', { minIntervalMs: 0 }), true, 'custom minIntervalMs=0 bypasses cooldown');
  GNSfx.reset();
  assert.equal(GNSfx.play('hit'), true, 'reset clears cooldowns');
});

test('public/game.html loads /js/ui/sfx.js before renderers and room-client.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/game.html'), 'utf8');
  const idxSfx = html.indexOf('/js/ui/sfx.js');
  const idxRenderer = html.indexOf('/js/renderers/airhockey.js');
  const idxRoom = html.indexOf('/js/room-client.js');
  assert.ok(idxSfx > 0, 'game.html includes /js/ui/sfx.js');
  assert.ok(idxRenderer > idxSfx, 'sfx.js loads before renderers');
  assert.ok(idxRoom > idxSfx, 'sfx.js loads before room-client.js');
});

function createRendererEnv(rendererRelPath) {
  const sfxCalls = [];
  const hapticCalls = [];
  const moves = [];

  class FakeEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.childNodes = [];
      this.style = { setProperty() {}, removeProperty() {} };
      this.dataset = {};
      this.attrs = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this.disabled = false;
      this.textContent = '';
      const self = this;
      this.classList = {
        add(...cs) {
          const s = new Set(self.className.split(/\s+/).filter(Boolean));
          cs.forEach((c) => s.add(c));
          self.className = [...s].join(' ');
        },
        remove(...cs) {
          const s = new Set(self.className.split(/\s+/).filter(Boolean));
          cs.forEach((c) => s.delete(c));
          self.className = [...s].join(' ');
        },
        toggle(c, on) {
          const s = new Set(self.className.split(/\s+/).filter(Boolean));
          if (on === undefined ? !s.has(c) : on) s.add(c);
          else s.delete(c);
          self.className = [...s].join(' ');
        },
        contains(c) { return self.className.split(/\s+/).includes(c); },
      };
    }
    set innerHTML(_v) { this.children = []; this.childNodes = []; }
    get innerHTML() { return ''; }
    appendChild(c) { this.children.push(c); this.childNodes.push(c); c.parentElement = this; return c; }
    insertBefore(c) { return this.appendChild(c); }
    remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((x) => x !== this); }
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    removeEventListener() {}
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] || null; }
    closest() { return null; }
    contains() { return true; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 320, height: 320 }; }
    querySelector() { return new FakeEl('div'); }
    querySelectorAll() { return []; }
    getContext() {
      return {
        setTransform() {}, clearRect() {}, fillRect() {}, strokeRect() {},
        beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, arcTo() {},
        roundRect() {}, fill() {}, stroke() {}, save() {}, restore() {}, clip() {},
        translate() {}, scale() {}, rotate() {}, setLineDash() {}, drawImage() {}, rect() {}, quadraticCurveTo() {},
        fillText() {}, strokeText() {}, measureText(s) { return { width: String(s).length * 8 }; },
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; },
      };
    }
  }

  const body = new FakeEl('body');
  const head = new FakeEl('head');
  const sandbox = {
    navigator: { userAgent: 'node', vibrate() { return false; } },
    console,
    Math,
    Number,
    Object,
    Array,
    String,
    Boolean,
    Set,
    Map,
    JSON,
    Date,
    performance: { now: () => 1000 },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    innerWidth: 800,
    innerHeight: 600,
    devicePixelRatio: 1,
    injectStylesOnce() {},
    boardFit() { return { w: 400, h: 400 }; },
    makeGameMove(m) { moves.push(m); },
    _t(k) { return k; },
    _tf(k) { return k; },
    getPlayerName(i) { return 'P' + i; },
    GNSfx: {
      play(name, opts) { sfxCalls.push({ name, opts: opts || null }); return true; },
      unlock() { return true; },
    },
    GNHaptics: {
      play(name) { hapticCalls.push(name); },
    },
    document: {
      body,
      head,
      documentElement: new FakeEl('html'),
      createElement(tag) { return new FakeEl(tag); },
      getElementById() { return null; },
      querySelector() { return null; },
      addEventListener() {},
      removeEventListener() {},
    },
    addEventListener() {},
    removeEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const code = fs.readFileSync(path.join(ROOT, rendererRelPath), 'utf8');
  vm.runInNewContext(require('./util-source'), sandbox);
  vm.runInNewContext(code, sandbox, { filename: rendererRelPath });

  return { sandbox, sfxCalls, hapticCalls, moves, container: new FakeEl('div') };
}

test('airhockey renderer triggers hit, wall, goal on snapshot diffs and skips first render', () => {
  const env = createRendererEnv('public/js/renderers/airhockey.js');
  const r = env.sandbox.gameRenderers.get('airhockey');
  env.container.querySelector = () => {
    const c = new (env.container.constructor)('canvas');
    env.container._canvas = c;
    return c;
  };
  env.container.contains = () => true;

  r.init(env.container);
  const base = {
    tick: 10,
    puck: { x: 300, y: 500, vx: 0, vy: 0 },
    mallets: [{ x: 300, y: 800 }, { x: 300, y: 200 }],
    scores: [0, 0],
    pause: 0,
    target: 7,
    winner: null,
  };
  r.render(base, env.container, 0);
  assert.equal(env.sfxCalls.length, 0, 'first render plays no sfx');

  // Paddle hit near mallet 0
  r.render({
    tick: 11,
    puck: { x: 300, y: 740, vx: 0, vy: -22 },
    mallets: [{ x: 300, y: 790 }, { x: 300, y: 200 }],
    scores: [0, 0],
    pause: 0,
    target: 7,
    winner: null,
  }, env.container, 0);
  assert.deepEqual(
    JSON.parse(JSON.stringify(env.sfxCalls.map((c) => c.name))),
    ['hit']
  );
  assert.ok(env.sfxCalls[0].opts.volume > 0 && env.sfxCalls[0].opts.volume <= 1);
  assert.deepEqual(JSON.parse(JSON.stringify(env.hapticCalls)), ['tick']);

  // Wall bounce at left rail: one ordinary frame away from the mallet first (ticks are continuous)
  r.render({
    tick: 12,
    puck: { x: 60, y: 500, vx: -18, vy: -10 },
    mallets: [{ x: 300, y: 790 }, { x: 300, y: 200 }],
    scores: [0, 0],
    pause: 0,
    target: 7,
    winner: null,
  }, env.container, 0);
  env.sfxCalls.length = 0;
  env.hapticCalls.length = 0;
  r.render({
    tick: 13,
    puck: { x: 26, y: 500, vx: 18, vy: -10 },
    mallets: [{ x: 300, y: 790 }, { x: 300, y: 200 }],
    scores: [0, 0],
    pause: 0,
    target: 7,
    winner: null,
  }, env.container, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(env.sfxCalls.map((c) => c.name))), ['wall']);

  // Goal scored by player 0
  env.sfxCalls.length = 0;
  env.hapticCalls.length = 0;
  r.render({
    tick: 14,
    puck: { x: 300, y: 270, vx: 0, vy: 0 },
    mallets: [{ x: 300, y: 790 }, { x: 300, y: 200 }],
    scores: [1, 0],
    pause: 30,
    target: 7,
    winner: null,
    lastGoal: { by: 0, tick: 14 },
  }, env.container, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(env.sfxCalls.map((c) => c.name))), ['goal']);
  assert.deepEqual(JSON.parse(JSON.stringify(env.hapticCalls)), ['card']);
});

test('snakebattle and bubblegulp trigger eat/death/split on diffs and skip first render', () => {
  // snakebattle
  const sbEnv = createRendererEnv('public/js/renderers/snakebattle.js');
  const sbCanvas = new (sbEnv.container.constructor)('canvas');
  sbEnv.sandbox.document.getElementById = (id) => (id === 'sbCanvas' ? sbCanvas : null);
  const sbR = sbEnv.sandbox.gameRenderers.get('snakebattle');
  sbR.init(sbEnv.container);

  sbR.render({
    tick: 5,
    width: 20,
    height: 20,
    food: { x: 5, y: 5 },
    winner: null,
    snakes: [
      { player: 0, alive: true, score: 1, body: [{ x: 4, y: 5 }] },
      { player: 1, alive: true, score: 0, body: [{ x: 10, y: 10 }] },
    ],
  }, sbEnv.container, 0);
  assert.equal(sbEnv.sfxCalls.length, 0, 'snakebattle skips first render');

  sbR.render({
    tick: 6,
    width: 20,
    height: 20,
    food: { x: 8, y: 8 },
    winner: null,
    snakes: [
      { player: 0, alive: true, score: 2, body: [{ x: 5, y: 5 }, { x: 4, y: 5 }] },
      { player: 1, alive: false, score: 0, body: [{ x: 10, y: 10 }] },
    ],
  }, sbEnv.container, 0);
  assert.deepEqual(
    JSON.parse(JSON.stringify(sbEnv.sfxCalls.map((c) => c.name))),
    ['pop', 'hit']
  );

  // Own death -> lose
  sbEnv.sfxCalls.length = 0;
  sbEnv.hapticCalls.length = 0;
  sbR.render({
    tick: 7,
    width: 20,
    height: 20,
    food: { x: 8, y: 8 },
    winner: 1,
    snakes: [
      { player: 0, alive: false, score: 2, body: [{ x: 5, y: 5 }] },
      { player: 1, alive: false, score: 0, body: [{ x: 10, y: 10 }] },
    ],
  }, sbEnv.container, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(sbEnv.sfxCalls.map((c) => c.name))), ['lose']);
  assert.deepEqual(JSON.parse(JSON.stringify(sbEnv.hapticCalls)), ['lose']);

  // bubblegulp
  const bgEnv = createRendererEnv('public/js/renderers/bubblegulp.js');
  const bgCanvas = new (bgEnv.container.constructor)('canvas');
  const bgWrap = new (bgEnv.container.constructor)('div');
  bgEnv.container.querySelector = (sel) => (sel === '.bg-canvas' ? bgCanvas : sel === '.bg-wrap' ? bgWrap : new (bgEnv.container.constructor)('div'));
  const bgR = bgEnv.sandbox.gameRenderers.get('bubblegulp');
  bgR.init(bgEnv.container);

  bgR.render({
    tick: 1,
    players: [
      { alive: true, mass: 1200, eats: 0, cells: [{ id: 1, x: 500, y: 500, r: Math.sqrt(1200), mass: 1200 }] },
      { alive: true, mass: 400, eats: 0, cells: [{ id: 2, x: 900, y: 900, r: 20, mass: 400 }] },
    ],
  }, bgEnv.container, 0);
  assert.equal(bgEnv.sfxCalls.length, 0, 'bubblegulp skips first render');

  // Local split via Space keydown
  bgEnv.sandbox._bgKeyDown({ code: 'Space', key: ' ', repeat: false, preventDefault() {}, target: {} });
  assert.deepEqual(JSON.parse(JSON.stringify(bgEnv.sfxCalls.map((c) => c.name))), ['whoosh']);
  assert.equal(bgEnv.moves.length, 1);

  // Eating another player
  bgEnv.sfxCalls.length = 0;
  bgEnv.hapticCalls.length = 0;
  bgR.render({
    tick: 2,
    players: [
      { alive: true, mass: 1600, eats: 1, cells: [{ id: 1, x: 505, y: 500, r: 40, mass: 1600 }] },
      { alive: false, mass: 0, eats: 0, cells: [] },
    ],
  }, bgEnv.container, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(bgEnv.sfxCalls.map((c) => c.name))), ['pop']);
  assert.deepEqual(JSON.parse(JSON.stringify(bgEnv.hapticCalls)), ['card']);
});

test('all modified renderers load cleanly in vm without syntax or runtime errors', () => {
  const files = [
    'public/js/renderers/airhockey.js',
    'public/js/renderers/minigolf.js',
    'public/js/renderers/reflexparty.js',
    'public/js/renderers/snakebattle.js',
    'public/js/renderers/pool.js',
    'public/js/renderers/liarsdice.js',
    'public/js/renderers/quizrace.js',
    'public/js/renderers/bubblegulp.js',
  ];
  for (const rel of files) {
    const env = createRendererEnv(rel);
    const id = path.basename(rel, '.js');
    const r = env.sandbox.gameRenderers && env.sandbox.gameRenderers.get(id);
    assert.ok(r, `${id} registered in gameRenderers`);
    assert.equal(typeof r.init, 'function', `${id}.init is a function`);
    assert.equal(typeof r.render, 'function', `${id}.render is a function`);
  }
});
