// Renderer tests for Monopoly & Flight Chess animation queuing, card-draw ordering,
// and whenIdle() completion hooks (runs the real renderer files in a vm sandbox).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const monopolyGame = require('../games/monopoly');
const flightchessGame = require('../games/flightchess');

function createMockEnv() {
  let now = 10000;
  let nextTimerId = 1;
  const rafQueue = [];
  const timers = new Map();

  function unregisterTree(node) {
    for (const child of node.children) {
      if (child.id && byId.get(child.id) === child) byId.delete(child.id);
      unregisterTree(child);
      child.parentNode = null;
    }
  }

  const voidTags = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']);
  function parseHtmlInto(parent, html) {
    const stack = [parent];
    const tagRe = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
    let m;
    while ((m = tagRe.exec(html)) !== null) {
      const raw = m[0];
      const tag = m[1].toLowerCase();
      const attrs = m[2] || '';
      if (raw.startsWith('</')) {
        if (stack.length > 1) stack.pop();
      } else {
        const node = makeEl(tag);
        const idMatch = attrs.match(/\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/);
        if (idMatch) node.id = idMatch[1] ?? idMatch[2];
        stack[stack.length - 1].appendChild(node);
        if (!raw.endsWith('/>') && !voidTags.has(tag)) stack.push(node);
      }
    }
  }

  function makeEl(tag) {
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      id: '',
      className: '',
      style: {},
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      children: [],
      parentNode: null,
      listeners: {},
      _innerHTML: '',
      _textContent: '',
      set innerHTML(v) {
        const str = String(v);
        this._innerHTML = str;
        unregisterTree(this);
        this.children = [];
        if (str.includes('<')) parseHtmlInto(this, str);
      },
      get innerHTML() { return this._innerHTML; },
      set textContent(v) { this._textContent = String(v); },
      get textContent() { return this._textContent; },
      get firstChild() { return this.children[0] || null; },
      get firstElementChild() { return this.children[0] || null; },
      appendChild(child) {
        if (child.parentNode) child.remove();
        child.parentNode = this;
        this.children.push(child);
        if (child.id) byId.set(child.id, child);
        return child;
      },
      insertBefore(child, ref) {
        if (child.parentNode) child.remove();
        child.parentNode = this;
        const idx = ref ? this.children.indexOf(ref) : -1;
        if (idx >= 0) this.children.splice(idx, 0, child);
        else this.children.push(child);
        if (child.id) byId.set(child.id, child);
        return child;
      },
      remove() {
        if (this.parentNode) {
          this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
          this.parentNode = null;
        }
      },
      addEventListener(ev, fn) {
        if (!this.listeners[ev]) this.listeners[ev] = [];
        this.listeners[ev].push(fn);
      },
      dispatchClick() {
        for (const fn of (this.listeners.click || [])) fn({});
      },
      setAttribute() {},
      getContext() { return ctx; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 600, height: 600 }; },
      animate() {
        const animObj = { onfinish: null };
        const id = nextTimerId++;
        timers.set(id, {
          at: now + 200,
          fn: () => { if (animObj.onfinish) animObj.onfinish(); },
        });
        return animObj;
      },
    };
    return el;
  }

  const byId = new Map();
  const drawnArcs = [];
  const drawnTexts = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
    lineCap: 'round',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    clearRect() { drawnArcs.length = 0; drawnTexts.length = 0; },
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc(x, y, r) { drawnArcs.push({ x, y, r, fill: this.fillStyle }); },
    fill() {},
    stroke() {},
    setLineDash() {},
    measureText(t) { return { width: String(t).length * 8 }; },
    createRadialGradient() { return { addColorStop() {} }; },
    fillText(txt, x, y) { drawnTexts.push({ txt: String(txt), x, y }); },
  };

  const head = makeEl('head');
  const body = makeEl('body');
  const document = {
    head,
    body,
    createElement(tag) { return makeEl(tag); },
    getElementById(id) { return byId.get(id) || null; },
  };

  const FakeDate = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  };

  const windowObj = {
    innerWidth: 900,
    innerHeight: 900,
    devicePixelRatio: 1,
    gameRenderers: new Map(),
    gamePlayers: [{ name: 'P1' }, { name: 'P2' }],
    _players: [{ name: 'P1' }, { name: 'P2' }],
    __ACTIVE_LANG: 'en',
    Motion: { reduced: () => false, announce() {} },
    addEventListener() {},
    removeEventListener() {},
    makeGameMove() {},
  };

  const sandbox = {
    window: windowObj,
    document,
    Date: FakeDate,
    performance: { now: () => now },
    sessionStorage: { getItem: () => '0' },
    _t: (k) => k,
    _tf: (k, ...a) => k + ':' + a.join(','),
    requestAnimationFrame: (fn) => {
      const id = nextTimerId++;
      rafQueue.push({ id, fn });
      return id;
    },
    cancelAnimationFrame: (id) => {
      const idx = rafQueue.findIndex((r) => r.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    },
    setTimeout: (fn, ms) => {
      const id = nextTimerId++;
      timers.set(id, { at: now + Math.max(0, ms || 0), fn });
      return id;
    },
    clearTimeout: (id) => { timers.delete(id); },
    Math,
    Object,
    Array,
    Number,
    String,
    JSON,
    Map,
  };

  function stepMs(ms) {
    const target = now + ms;
    while (now < target) {
      now = Math.min(target, now + 16);
      for (const [id, t] of Array.from(timers.entries())) {
        if (t.at <= now) {
          timers.delete(id);
          t.fn();
        }
      }
      const batch = rafQueue.splice(0, rafQueue.length);
      for (const item of batch) item.fn(now);
    }
  }

  return { sandbox, document, drawnArcs, drawnTexts, stepMs, makeEl, byId };
}

function loadRenderer(env, relPath) {
  const src = fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');
  vm.runInNewContext(require('./util-source'), env.sandbox);
  vm.runInNewContext(src, env.sandbox);
}

test('monopoly renderer: no-event broadcast during running animation does not teleport token', () => {
  const env = createMockEnv();
  loadRenderer(env, 'public/js/renderers/monopoly.js');
  const renderer = env.sandbox.window.gameRenderers.get('monopoly');
  const container = env.makeEl('div');
  renderer.init(container);

  const s0 = monopolyGame.createState();
  monopolyGame.initGame(s0, 2);
  renderer.render(s0, container, 0, null);

  const token0Before = env.drawnTexts.find((t) => t.txt === '1');
  assert.ok(token0Before, 'player 1 token drawn initially');
  const startX = token0Before.x;
  const startY = token0Before.y;

  // Roll (1, 2) -> move from 0 to 3 (property)
  const s1 = JSON.parse(JSON.stringify(s0));
  const origRandom = Math.random;
  const vals = [0.01, 0.25]; // ceil -> 1 and 2
  let vi = 0;
  Math.random = () => vals[vi++];
  try { monopolyGame.handleMove({ type: 'roll' }, s1, 0); } finally { Math.random = origRandom; }
  assert.equal(s1.positions[0], 3);

  renderer.render(s1, container, 0, null);

  // Advance 200ms: dice roll is still active; token must still be at start (cell 0)
  env.stepMs(200);
  const duringDice = env.drawnTexts.find((t) => t.txt === '1');
  assert.ok(Math.abs(duringDice.x - startX) < 1 && Math.abs(duringDice.y - startY) < 1, 'token stays at cell 0 while dice roll');

  // Broadcast with NO new events arrives mid-animation (e.g. timer tick / trade state)
  const s2 = JSON.parse(JSON.stringify(s1));
  renderer.render(s2, container, 0, null);

  const afterNoOpBroadcast = env.drawnTexts.find((t) => t.txt === '1');
  assert.ok(
    Math.abs(afterNoOpBroadcast.x - startX) < 1 && Math.abs(afterNoOpBroadcast.y - startY) < 1,
    'no-event broadcast must not teleport token to destination before move finishes'
  );

  // Advance past dice (1100ms) + wait (650ms) + walk 3 cells (720ms) + total fade (2600ms)
  env.stepMs(4200);
  const afterFinish = env.drawnTexts.find((t) => t.txt === '1');
  assert.ok(afterFinish.x < startX - 50, 'token arrives at cell 3 after animation completes');
});

test('monopoly renderer: Chance card draw plays after walk and before follow-up card move, and whenIdle waits', () => {
  const env = createMockEnv();
  loadRenderer(env, 'public/js/renderers/monopoly.js');
  const renderer = env.sandbox.window.gameRenderers.get('monopoly');
  const container = env.makeEl('div');
  renderer.init(container);

  let idleNow = false;
  renderer.whenIdle(() => { idleNow = true; });
  assert.equal(idleNow, true, 'whenIdle runs immediately when nothing is animating');

  const s0 = monopolyGame.createState();
  monopolyGame.initGame(s0, 2);
  renderer.render(s0, container, 0, null);

  // Roll (1, 1) -> lands on Chance (pos 2); pick card index 16 ("Advance 3 spaces" -> pos 5)
  const s1 = JSON.parse(JSON.stringify(s0));
  const origRandom = Math.random;
  const vals = [0.01, 0.01, 16.5 / 20];
  let vi = 0;
  Math.random = () => vals[vi++];
  try { monopolyGame.handleMove({ type: 'roll' }, s1, 0); } finally { Math.random = origRandom; }
  assert.equal(s1.positions[0], 5);
  assert.equal(s1.lastMoves.length, 2);
  assert.equal(s1.lastMoves[0].to, 2);
  assert.equal(s1.lastMoves[1].from, 2);
  assert.equal(s1.lastMoves[1].to, 5);

  renderer.render(s1, container, 0, null);

  let idleCalled = false;
  renderer.whenIdle(() => { idleCalled = true; });
  assert.equal(idleCalled, false, 'whenIdle must wait while animation is queued');

  // After dice (1100) + wait (650) + first walk (500) + inter-event RAF ticks (~66ms): card overlay must be shown before second move
  env.stepMs(1100 + 650 + 600);
  const stageEl = container.children[0].children[0];
  const cardLayer = stageEl.children[1];
  assert.equal(cardLayer.children.length, 1, 'card draw overlay appears after landing on Chance');
  assert.equal(cardLayer.children[0].className, 'mo-card-wrap');

  // Tap card to dismiss early -> card shrinks away, then follow-up walk moves token to pos 5
  cardLayer.children[0].dispatchClick();
  env.stepMs(400);
  assert.equal(cardLayer.children.length, 0, 'card overlay removed after dismiss');

  // Finish remaining animations + 500ms whenIdle buffer
  env.stepMs(3500);
  assert.equal(idleCalled, true, 'whenIdle fires after queued animations finish + ~500ms');
});

test('flightchess renderer: queues dice roll before move, blocks teleport on no-event broadcast, and supports whenIdle', () => {
  const env = createMockEnv();
  loadRenderer(env, 'public/js/renderers/flightchess.js');
  const renderer = env.sandbox.window.gameRenderers.get('flightchess');
  const container = env.makeEl('div');
  renderer.init(container);

  let immediateIdle = false;
  renderer.whenIdle(() => { immediateIdle = true; });
  assert.equal(immediateIdle, true);

  const s0 = flightchessGame.createState();
  flightchessGame.initGame(s0, 2);
  // Start plane 0 at cell 4; roll 4 -> moves 4 to 8 -> flies +24 to 32!
  s0.players[0].planes = [4, -1, -1, -1];
  renderer.render(s0, container, 0, null);
  const s1 = JSON.parse(JSON.stringify(s0));
  const origRandom = Math.random;
  Math.random = () => 0.55; // floor(0.55*6)+1 = 4
  try { flightchessGame.handleMove({ action: 'roll' }, s1, 0); } finally { Math.random = origRandom; }
  flightchessGame.handleMove({ action: 'move', planeIndex: 0 }, s1, 0);
  assert.equal(s1.players[0].planes[0], 32);
  assert.ok(s1.lastMove && s1.lastMove.flight);

  renderer.render(s1, container, 0, null);

  let delayedIdle = false;
  renderer.whenIdle(() => { delayedIdle = true; });
  assert.equal(delayedIdle, false);

  // Send a no-event broadcast mid-dice-roll; should not flush idle or teleport
  const s2 = JSON.parse(JSON.stringify(s1));
  renderer.render(s2, container, 0, null);
  assert.equal(delayedIdle, false);

  // Run through dice (700) + walk 4 cells (560) + squash (100) + flight (440) + squash (130) + 500ms idle wait
  env.stepMs(2600);
  assert.equal(delayedIdle, true, 'flightchess whenIdle fires after queued animations + 500ms');
});

// The deed keeps its own copy of the rent rules, so check it against what the server really charges.
test('monopoly deed: the highlighted rent is the rent the server charges on landing', () => {
  const env = createMockEnv();
  loadRenderer(env, 'public/js/renderers/monopoly.js');
  const deedInfo = env.sandbox.window._monoDeedInfo;

  function land(idx, properties) {
    const s = monopolyGame.createState();
    monopolyGame.initGame(s, 2);
    s.properties = properties;
    s.cash = [5000, 5000];
    s.positions[0] = (idx - 3 + s.board.length) % s.board.length;
    const info = deedInfo(s, idx);
    const origRandom = Math.random;
    const vals = [0.01, 0.25]; // dice 1 + 2
    let vi = 0;
    Math.random = () => vals[vi++];
    try { assert.equal(monopolyGame.handleMove({ type: 'roll' }, s, 0), null); } finally { Math.random = origRandom; }
    assert.equal(s.positions[0], idx);
    return { shown: info.rows[info.now].v, charged: s.lastRent.amount };
  }

  const board = monopolyGame.createState().board;
  board.forEach((sp, idx) => {
    if (sp.type === 'property') {
      const group = board.map((b, i) => i).filter((i) => board[i].type === 'property' && board[i].group === sp.group);
      const alone = land(idx, { [idx]: { owner: 1, houses: 0 } });
      assert.equal(alone.shown, alone.charged, 'lone space ' + idx);
      for (let houses = 0; houses <= 5; houses++) {
        const props = {};
        group.forEach((i) => { props[i] = { owner: 1, houses: i === idx ? houses : 0 }; });
        const r = land(idx, props);
        assert.equal(r.shown, r.charged, 'space ' + idx + ' with ' + houses + ' houses');
      }
    } else if (sp.type === 'railroad') {
      const rails = board.map((b, i) => i).filter((i) => i !== idx && board[i].type === 'railroad');
      for (let n = 0; n <= rails.length; n++) {
        const props = { [idx]: { owner: 1, houses: 0 } };
        rails.forEach((i, k) => { props[i] = { owner: k < n ? 1 : 0, houses: 0 }; });
        const r = land(idx, props);
        assert.equal(r.shown, r.charged, 'station ' + idx + ' with ' + (n + 1));
      }
    }
  });

  const fresh = monopolyGame.createState();
  monopolyGame.initGame(fresh, 2);
  assert.equal(deedInfo(fresh, 1).now, -1, 'nothing is highlighted while nobody owns it');
  assert.equal(deedInfo(fresh, 0), null, 'GO has no deed');
});

test('monopoly deed: a tap opens it, a second tap closes it, and player names are escaped', () => {
  const env = createMockEnv();
  env.sandbox.window.injectStylesOnce = () => {};
  env.sandbox.window._players = [{ name: 'P1' }, { name: '<img src=x>' }];
  loadRenderer(env, 'public/js/renderers/monopoly.js');
  const renderer = env.sandbox.window.gameRenderers.get('monopoly');
  const container = env.makeEl('div');
  renderer.init(container);
  const s = monopolyGame.createState();
  monopolyGame.initGame(s, 2);
  s.properties = { 1: { owner: 1, houses: 0 } };
  renderer.render(s, container, 0, null);

  const all = (el) => [el].concat(...el.children.map(all));
  const canvas = all(container).find((e) => e.tagName === 'CANVAS');
  const deed = () => all(container).find((e) => /\bmono-deed\b/.test(e.className));
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: parseFloat(canvas.style.width), height: parseFloat(canvas.style.height) });
  const w = parseFloat(canvas.style.width), h = parseFloat(canvas.style.height);
  // Space 1 sits just left of the bottom-right corner; walk left along the bottom edge until a deed opens.
  let x = w - 2;
  while (!deed() && x > w / 2) { x -= 4; canvas.listeners.click.forEach((fn) => fn({ clientX: x, clientY: h - 5 })); }
  assert.ok(deed(), 'deed opened');
  assert.ok(deed().innerHTML.includes('&lt;img src=x&gt;'));
  assert.ok(!deed().innerHTML.includes('<img'));
  canvas.listeners.click.forEach((fn) => fn({ clientX: x, clientY: h - 5 }));
  assert.equal(deed(), undefined, 'same space again closes it');
});
