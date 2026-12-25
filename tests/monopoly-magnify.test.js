// Tests for Monopoly press-and-hold / right-click magnified space card
// (runs the real renderer file in a vm sandbox, mirroring tests/monopoly-renderer.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const monopolyGame = require('../games/monopoly');

function createMockEnv() {
  let now = 10000;
  let nextTimerId = 1;
  const rafQueue = [];
  const timers = new Map();
  const winListeners = {};
  const injectedStyles = new Map();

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
        const clsMatch = attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/);
        if (clsMatch) node.className = clsMatch[1] ?? clsMatch[2];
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
      style: { cssText: '' },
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
      dispatch(ev, eventObj) {
        const payload = eventObj || {};
        if (payload.target === undefined) payload.target = this;
        for (const fn of (this.listeners[ev] || []).slice()) fn(payload);
      },
      closest() { return null; },
      setAttribute() {},
      getContext() { return ctx; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 510, height: 510 }; },
      animate() {
        const animObj = { onfinish: null };
        const id = nextTimerId++;
        timers.set(id, {
          at: now + 160,
          fn: () => { if (animObj.onfinish) animObj.onfinish(); },
        });
        return animObj;
      },
    };
    return el;
  }

  const byId = new Map();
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
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    measureText(t) { return { width: String(t).length * 8 }; },
    createRadialGradient() { return { addColorStop() {} }; },
    fillText() {},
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
    gamePlayers: [{ name: 'P1' }, { name: '<img src=x>' }],
    _players: [{ name: 'P1' }, { name: '<img src=x>' }],
    __ACTIVE_LANG: 'en',
    Motion: { reduced: () => false, announce() {} },
    injectStylesOnce(id, css) {
      if (!injectedStyles.has(id)) injectedStyles.set(id, css);
    },
    addEventListener(ev, fn) {
      if (!winListeners[ev]) winListeners[ev] = [];
      winListeners[ev].push(fn);
    },
    removeEventListener(ev, fn) {
      if (!winListeners[ev]) return;
      winListeners[ev] = winListeners[ev].filter((f) => f !== fn);
    },
    dispatch(ev, eventObj) {
      for (const fn of (winListeners[ev] || []).slice()) fn(eventObj || {});
    },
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

  return { sandbox, windowObj, document, body, stepMs, makeEl, injectedStyles, winListeners };
}

function loadMonopoly(env) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/renderers/monopoly.js'), 'utf8');
  vm.runInNewContext(require('./util-source'), env.sandbox);
  vm.runInNewContext(src, env.sandbox);
}

function allNodes(root) {
  return [root].concat(...root.children.map(allNodes));
}

function setupBoard() {
  const env = createMockEnv();
  loadMonopoly(env);
  const renderer = env.windowObj.gameRenderers.get('monopoly');
  const container = env.makeEl('div');
  renderer.init(container);
  const s = monopolyGame.createState();
  monopolyGame.initGame(s, 2);
  s.properties = { 1: { owner: 1, houses: 2 } };
  renderer.render(s, container, 0, null);
  const canvas = allNodes(container).find((e) => e.tagName === 'CANVAS');
  const w = parseFloat(canvas.style.width);
  const h = parseFloat(canvas.style.height);
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h });
  const magEl = () => allNodes(env.body).find((e) => /\bmonomag-backdrop\b/.test(e.className));
  const deedEl = () => allNodes(container).find((e) => /\bmono-deed\b/.test(e.className));
  // Space 1 sits immediately left of bottom-right corner (cell 0).
  const cs = w / 8.6;
  const co = cs * 1.3;
  const cell1 = { x: w - co - cs * 0.5, y: h - co * 0.5 };
  return { env, renderer, container, s, canvas, cell1, magEl, deedEl, w, h };
}

test('monopoly magnify: hold ~450ms opens enlarged card, release closes, and tap action is suppressed', () => {
  const { env, canvas, cell1, magEl, deedEl } = setupBoard();

  canvas.dispatch('pointerdown', { pointerId: 1, button: 0, clientX: cell1.x, clientY: cell1.y });
  env.stepMs(300);
  assert.equal(magEl(), undefined, 'must not open before 450ms');

  env.stepMs(200);
  const overlay = magEl();
  assert.ok(overlay, 'magnified card opens after ~450ms hold');
  assert.ok(overlay.innerHTML.includes('Low-rent Housing'), 'shows full space name');
  assert.ok(overlay.innerHTML.includes('&lt;img src=x&gt;'), 'owner name is escaped');
  assert.ok(!overlay.innerHTML.includes('<img'), 'no raw injected img tag');
  assert.ok(overlay.innerHTML.includes('$60'), 'shows purchase price');
  assert.ok(overlay.innerHTML.includes('$30'), 'shows house cost');
  assert.ok(overlay.innerHTML.includes('mp_mag_house_n:2'), 'shows house count');

  // Release anywhere closes the card, and the trailing click must not open mono-deed.
  env.windowObj.dispatch('pointerup', { pointerId: 1 });
  assert.equal(magEl(), undefined, 'release closes magnified card');

  canvas.dispatch('click', { clientX: cell1.x, clientY: cell1.y });
  assert.equal(deedEl(), undefined, 'trailing click after hold must not trigger short-tap deed');

  // A subsequent short tap still opens mono-deed as before.
  canvas.dispatch('pointerdown', { pointerId: 2, button: 0, clientX: cell1.x, clientY: cell1.y });
  env.stepMs(100);
  env.windowObj.dispatch('pointerup', { pointerId: 2 });
  assert.equal(magEl(), undefined, 'short tap does not open magnified card');
  canvas.dispatch('click', { clientX: cell1.x, clientY: cell1.y });
  assert.ok(deedEl(), 'short tap keeps existing deed behavior');
});

test('monopoly magnify: moving more than 10px cancels the hold', () => {
  const { env, canvas, cell1, magEl } = setupBoard();

  canvas.dispatch('pointerdown', { pointerId: 1, button: 0, clientX: cell1.x, clientY: cell1.y });
  env.stepMs(150);
  canvas.dispatch('pointermove', { pointerId: 1, clientX: cell1.x + 12, clientY: cell1.y });
  env.stepMs(500);
  assert.equal(magEl(), undefined, 'move >10px cancels hold timer');

  env.windowObj.dispatch('pointerup', { pointerId: 1 });

  // Moving within 10px still opens the card.
  canvas.dispatch('pointerdown', { pointerId: 2, button: 0, clientX: cell1.x, clientY: cell1.y });
  env.stepMs(150);
  canvas.dispatch('pointermove', { pointerId: 2, clientX: cell1.x + 6, clientY: cell1.y + 4 });
  env.stepMs(400);
  assert.ok(magEl(), 'move <=10px keeps hold active');
});

test('monopoly magnify: right-click stays open across pointerup, closes on outside tap or Escape', () => {
  const { env, canvas, cell1, magEl } = setupBoard();

  let prevented = false;
  canvas.dispatch('contextmenu', {
    clientX: cell1.x,
    clientY: cell1.y,
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, true, 'contextmenu calls preventDefault on board space');
  const overlay = magEl();
  assert.ok(overlay, 'right-click opens magnified card');
  assert.ok(overlay.innerHTML.includes('monomag-close'), 'context-opened card has close button');

  // Mouse release after right-click must not immediately dismiss it.
  env.windowObj.dispatch('pointerup', { pointerId: 1 });
  assert.ok(magEl(), 'context-opened card stays open on pointerup');

  // Tap inside the card keeps it open.
  const card = overlay.firstElementChild;
  overlay.dispatch('click', { target: card, stopPropagation() {} });
  assert.ok(magEl(), 'tapping inside the card does not close it');

  // Tap outside (on backdrop) closes it.
  overlay.dispatch('click', { target: overlay, stopPropagation() {} });
  assert.equal(magEl(), undefined, 'tapping outside closes the card');

  // Re-open with right-click and close with Escape.
  canvas.dispatch('contextmenu', { clientX: cell1.x, clientY: cell1.y, preventDefault() {} });
  assert.ok(magEl(), 're-opened on right-click');
  env.windowObj.dispatch('keydown', { key: 'Escape' });
  assert.equal(magEl(), undefined, 'Escape closes magnified card');
});

test('monopoly magnify: survives re-render on broadcast and updates live state', () => {
  const { env, renderer, container, s, canvas, cell1, magEl } = setupBoard();

  canvas.dispatch('contextmenu', { clientX: cell1.x, clientY: cell1.y, preventDefault() {} });
  const before = magEl();
  assert.ok(before, 'card opened');
  assert.ok(before.innerHTML.includes('mp_mag_house_n:2'));

  // Broadcast upgrades space 1 to hotel (5 houses) and marks mortgaged for coverage.
  const sNext = JSON.parse(JSON.stringify(s));
  sNext.properties[1] = { owner: 0, houses: 5, mortgaged: true };
  renderer.render(sNext, container, 0, null);

  const after = magEl();
  assert.equal(after, before, 'open card element survives re-render');
  assert.ok(after.innerHTML.includes('P1'), 'owner updates after broadcast');
  assert.ok(after.innerHTML.includes('mp_mag_hotel'), 'buildings update to hotel');
  assert.ok(after.innerHTML.includes('mp_mag_mortgaged'), 'shows mortgage state when client state includes it');
});

test('monopoly magnify: pending hold timer does not leak across init', () => {
  const { env, renderer, container, s, canvas, cell1, magEl } = setupBoard();

  canvas.dispatch('pointerdown', { pointerId: 1, button: 0, clientX: cell1.x, clientY: cell1.y });
  env.stepMs(200);
  renderer.init(container);
  renderer.render(s, container, 0, null);
  env.stepMs(500);
  assert.equal(magEl(), undefined, 'timer started before init must not open card after re-init');
});

test('monopoly magnify: info helper covers all 28 spaces and matches deed rent rules', () => {
  const { env, s } = setupBoard();
  const magInfo = env.windowObj._monoMagnifyInfo;
  const deedInfo = env.windowObj._monoDeedInfo;

  assert.equal(s.board.length, 28);
  for (let i = 0; i < s.board.length; i++) {
    const info = magInfo(s, i);
    assert.ok(info, 'space ' + i + ' has magnify info');
    assert.ok(info.name, 'space ' + i + ' has a name');
    assert.ok(info.groupLabel, 'space ' + i + ' has a group/type label');
    const deed = deedInfo(s, i);
    if (deed) {
      assert.deepEqual(info.rows, deed.rows, 'space ' + i + ' reuses deed rent rows');
      assert.equal(info.now, deed.now, 'space ' + i + ' reuses highlighted rent index');
      assert.equal(info.buildCost, deed.build, 'space ' + i + ' matches build cost');
    } else {
      assert.equal(info.rows.length, 0, 'non-buyable space ' + i + ' has no rent rows');
      assert.ok(info.desc, 'non-buyable space ' + i + ' has description');
    }
  }
  assert.equal(magInfo(s, 1).mortgaged, null, 'no mortgage flag invented when server omits it');
});

test('monopoly magnify: styles cover touch callout, reduced motion, hover media, dark theme, and unique prefix', () => {
  const { env, canvas, cell1 } = setupBoard();
  assert.ok(canvas.style.cssText.includes('user-select:none'), 'canvas disables text selection');
  assert.ok(canvas.style.cssText.includes('-webkit-touch-callout:none'), 'canvas disables iOS callout');

  canvas.dispatch('contextmenu', { clientX: cell1.x, clientY: cell1.y, preventDefault() {} });
  const css = env.injectedStyles.get('monomag-styles') || '';
  assert.ok(css.includes('@media (hover:hover)'), 'hover rules gated by hover media query');
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce)'), 'respects reduced motion');
  assert.ok(css.includes(':root[data-theme="dark"]'), 'supports dark theme');
  assert.ok(css.includes('max-height:540px'), 'handles landscape phones');
  assert.ok(css.includes('min-width:40px') && css.includes('min-height:40px'), 'close button >= 40px touch target');
  assert.ok(!/\.lb-/.test(css), 'does not use lobby lb- class prefix');
});

test('monopoly magnify: a long press that reports contextmenu before our timer still closes on release', () => {
  const { env, canvas, cell1, magEl, deedEl } = setupBoard();

  canvas.dispatch('pointerdown', { pointerId: 1, button: 0, clientX: cell1.x, clientY: cell1.y });
  env.stepMs(400);
  canvas.dispatch('contextmenu', { clientX: cell1.x, clientY: cell1.y, preventDefault() {} });
  assert.ok(magEl(), 'opens with the long press');
  assert.ok(!magEl().innerHTML.includes('monomag-close'), 'hold card, not the sticky one');
  env.windowObj.dispatch('pointerup', { pointerId: 1 });
  assert.equal(magEl(), undefined, 'release closes it');
  canvas.dispatch('click', { clientX: cell1.x, clientY: cell1.y });
  assert.equal(deedEl(), undefined, 'no deed popup from the same press');
});
