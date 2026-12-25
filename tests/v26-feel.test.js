'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function makeDom() {
  const VOID_TAGS = new Set(['br', 'img', 'input', 'hr']);

  class Text {
    constructor(text) {
      this.nodeType = 3;
      this.textContent = text;
      this.parentNode = null;
    }
  }

  class El {
    constructor(doc, tag) {
      this.ownerDocument = doc;
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.id = '';
      this.className = '';
      this.attrs = {};
      this.dataset = {};
      this.style = { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } };
      this.value = '';
      this.disabled = false;
      this.hidden = false;
      this.width = 300;
      this.height = 300;
      this.listeners = {};
      this.captured = new Set();
      this.drawCalls = [];
      const self = this;
      this.classList = {
        add(...names) {
          const set = new Set(self.className.split(/\s+/).filter(Boolean));
          names.forEach((n) => set.add(n));
          self.className = [...set].join(' ');
        },
        remove(...names) {
          const set = new Set(self.className.split(/\s+/).filter(Boolean));
          names.forEach((n) => set.delete(n));
          self.className = [...set].join(' ');
        },
        toggle(c, on) {
          const set = new Set(self.className.split(/\s+/).filter(Boolean));
          if (on === undefined ? !set.has(c) : on) set.add(c);
          else set.delete(c);
          self.className = [...set].join(' ');
        },
        contains(c) {
          return self.className.split(/\s+/).includes(c);
        },
      };
    }
    get children() {
      return this.childNodes.filter((n) => n.nodeType === 1);
    }
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get lastElementChild() {
      const ch = this.children;
      return ch[ch.length - 1] || null;
    }
    get textContent() {
      return this.childNodes.map((n) => n.textContent).join('');
    }
    set textContent(v) {
      this._clear();
      if (v !== '' && v !== null && v !== undefined) this.appendChild(new Text(String(v)));
    }
    get innerHTML() {
      return this.childNodes.map((n) => (n.nodeType === 3 ? n.textContent : `<${n.tagName.toLowerCase()}>${n.innerHTML}</${n.tagName.toLowerCase()}>`)).join('');
    }
    set innerHTML(html) {
      this._clear();
      parseInto(this, String(html));
    }
    _clear() {
      this.childNodes.forEach((n) => { n.parentNode = null; });
      this.childNodes = [];
    }
    appendChild(n) {
      if (n.parentNode) n.parentNode.removeChild(n);
      n.parentNode = this;
      this.childNodes.push(n);
      return n;
    }
    removeChild(n) {
      this.childNodes = this.childNodes.filter((c) => c !== n);
      n.parentNode = null;
      return n;
    }
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    }
    contains(n) {
      for (let p = n; p; p = p.parentNode) if (p === this) return true;
      return false;
    }
    setAttribute(k, v) {
      const val = String(v);
      this.attrs[k] = val;
      if (k === 'id') this.id = val;
      if (k === 'class') this.className = val;
      if (k === 'disabled') this.disabled = true;
      if (k.startsWith('data-')) {
        const key = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[key] = val;
      }
    }
    getAttribute(k) {
      if (k === 'id') return this.id || null;
      if (k === 'class') return this.className || null;
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    }
    removeAttribute(k) {
      delete this.attrs[k];
      if (k === 'disabled') this.disabled = false;
    }
    addEventListener(type, fn) {
      (this.listeners[type] = this.listeners[type] || []).push(fn);
    }
    removeEventListener(type, fn) {
      if (!this.listeners[type]) return;
      this.listeners[type] = this.listeners[type].filter((f) => f !== fn);
    }
    dispatch(type, props = {}) {
      if (this.disabled && (type === 'click' || type === 'pointerdown')) return;
      let stopped = false;
      const event = Object.assign({
        type,
        target: this,
        currentTarget: this,
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { stopped = true; },
      }, props);
      for (let cur = this; cur && !stopped; cur = cur.parentNode) {
        if (cur.disabled && (type === 'click' || type === 'pointerdown')) break;
        event.currentTarget = cur;
        if (type === 'click' && typeof cur.onclick === 'function') cur.onclick(event);
        (cur.listeners[type] || []).slice().forEach((fn) => fn.call(cur, event));
      }
      return event;
    }
    click(ev) {
      return this.dispatch('click', ev);
    }
    setPointerCapture(id) { this.captured.add(id); }
    releasePointerCapture(id) { this.captured.delete(id); }
    hasPointerCapture(id) { return this.captured.has(id); }
    getClientRects() { return [this.getBoundingClientRect()]; }
    getBoundingClientRect() {
      const w = parseFloat(this.style.width) || this.width || 360;
      const h = parseFloat(this.style.height) || this.height || 360;
      return { left: 0, top: 0, width: w, height: h };
    }
    getContext() {
      const calls = this.drawCalls;
      return {
        setTransform() {},
        scale() {},
        translate() {},
        rotate() {},
        clearRect() {},
        fillRect(...a) { calls.push({ op: 'fillRect', args: a, fillStyle: this.fillStyle }); },
        strokeRect(...a) { calls.push({ op: 'strokeRect', args: a, strokeStyle: this.strokeStyle }); },
        beginPath() {},
        closePath() {},
        moveTo() {},
        lineTo() {},
        arc(...a) { calls.push({ op: 'arc', args: a, strokeStyle: this.strokeStyle, fillStyle: this.fillStyle }); },
        arcTo() {},
        roundRect() {},
        rect() {},
        clip() {},
        fill() {},
        stroke() { calls.push({ op: 'stroke', strokeStyle: this.strokeStyle }); },
        fillText() {},
        strokeText() {},
        measureText(t) { return { width: String(t || '').length * 7 }; },
        save() {},
        restore() {},
        setLineDash() {},
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; },
      };
    }
    closest(sel) {
      for (let p = this; p && p.nodeType === 1; p = p.parentNode) {
        if (p._matches(sel)) return p;
      }
      return null;
    }
    _matches(sel) {
      if (!sel) return false;
      const parts = sel.match(/(?:#[^.#[\]:,\s]+|\.[^.#[\]:,\s]+|\[[^\]]+\]|[a-zA-Z0-9-]+)/g);
      if (!parts || parts.join('') !== sel) return false;
      return parts.every((part) => {
        if (part.startsWith('#')) return this.id === part.slice(1);
        if (part.startsWith('.')) return this.classList.contains(part.slice(1));
        const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(part);
        if (attrMatch) {
          const val = this.getAttribute(attrMatch[1]);
          if (attrMatch[2] !== undefined) return val === attrMatch[2];
          return val !== null;
        }
        return this.tagName === part.toUpperCase();
      });
    }
    _matchesSelector(sel) {
      const tokens = String(sel).trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
      let cur = this;
      for (let i = tokens.length - 1; i >= 0; i--) {
        const tok = tokens[i];
        if (tok === '>') {
          const parentTok = tokens[--i];
          cur = cur.parentNode;
          if (!cur || cur.nodeType !== 1 || !cur._matches(parentTok)) return false;
        } else if (i === tokens.length - 1) {
          if (!cur._matches(tok)) return false;
        } else {
          let found = null;
          for (let p = cur.parentNode; p && p.nodeType === 1; p = p.parentNode) {
            if (p._matches(tok)) { found = p; break; }
          }
          if (!found) return false;
          cur = found;
        }
      }
      return true;
    }
    querySelectorAll(sel) {
      const out = [];
      const selectors = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      (function walk(el) {
        el.children.forEach((c) => {
          if (selectors.some((s) => c._matchesSelector(s))) out.push(c);
          walk(c);
        });
      })(this);
      return out;
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  }

  function parseInto(rootEl, html) {
    const doc = rootEl.ownerDocument;
    const stack = [rootEl];
    const re = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
    let m;
    while ((m = re.exec(html))) {
      const top = stack[stack.length - 1];
      if (m[4] !== undefined) {
        top.appendChild(new Text(m[4]));
        continue;
      }
      if (m[1]) {
        stack.pop();
        continue;
      }
      const tag = m[2].toLowerCase();
      const el = new El(doc, tag);
      const attrsStr = m[3] || '';
      const attrRe = /([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g;
      let am;
      while ((am = attrRe.exec(attrsStr))) {
        const k = am[1];
        const v = am[2] !== undefined ? am[2] : '';
        if (k === 'id') el.id = v;
        else if (k === 'class') el.className = v;
        else if (k === 'disabled') el.disabled = true;
        else {
          el.attrs[k] = v;
          if (k.startsWith('data-')) {
            const key = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
            el.dataset[key] = v;
          }
        }
      }
      top.appendChild(el);
      if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(attrsStr)) stack.push(el);
    }
  }

  const doc = {
    createElement(tag) { return new El(doc, tag); },
    getElementById(id) { return doc.body.querySelector('#' + id) || doc.head.querySelector('#' + id); },
    querySelector(sel) { return doc.body.querySelector(sel) || doc.head.querySelector(sel); },
    querySelectorAll(sel) { return doc.body.querySelectorAll(sel); },
    addEventListener() {},
    removeEventListener() {},
  };
  doc.body = new El(doc, 'body');
  doc.head = new El(doc, 'head');
  doc.documentElement = doc.body;
  return { doc };
}

function createEnv({ width = 390, height = 844, maxTouchPoints = 5 } = {}) {
  const { doc } = makeDom();
  const moves = [];
  const winListeners = {};
  let nowMs = 100000;
  let timerId = 1;
  let rafCallback = null;
  const timeouts = new Map();

  const win = {
    document: doc,
    navigator: { maxTouchPoints, userAgent: 'test' },
    gameRenderers: new Map(),
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 1,
    __ACTIVE_LANG: 'en',
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => '0', setItem() {} },
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (!winListeners[type]) return;
      winListeners[type] = winListeners[type].filter((f) => f !== fn);
    },
    dispatchWindow(type, ev) {
      (winListeners[type] || []).slice().forEach((fn) => fn(ev));
    },
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0', paddingTop: '0', paddingBottom: '0', columnGap: '0', gap: '0' }),
    injectStylesOnce() {},
    boardFit() { return { w: width - 24, h: height - 180 }; },
    makeGameMove(data) { moves.push(JSON.parse(JSON.stringify(data))); },
    getPlayerName(i) { return 'P' + (i + 1); },
    _players: [{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }],
    _t: (k) => k,
    performance: { now: () => nowMs },
    Date: { now: () => nowMs },
    setTimeout(fn, ms) {
      const id = timerId++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) { timeouts.delete(id); },
    setInterval() { return timerId++; },
    clearInterval() {},
    requestAnimationFrame(cb) { rafCallback = cb; return 0; },
    cancelAnimationFrame() { rafCallback = null; },
  };
  win.window = win;

  function loadScript(rel) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInNewContext(require('./util-source'), win);
    vm.runInNewContext(code, win, { filename: rel });
  }

  return {
    win,
    doc,
    moves,
    advanceMs(delta) { nowMs += delta; },
    flushTimeouts() {
      for (const [id, rec] of [...timeouts.entries()]) {
        timeouts.delete(id);
        rec.fn();
      }
    },
    runRaf() {
      const cb = rafCallback;
      rafCallback = null;
      if (cb) cb(nowMs);
    },
    loadScript,
  };
}

test('all modified renderer files parse cleanly', () => {
  const files = [
    'public/js/renderers/snakebattle.js',
    'public/js/renderers/reflexparty.js',
    'public/js/renderers/airhockey.js',
    'public/js/renderers/bubblegulp.js',
  ];
  for (const rel of files) {
    new vm.Script(fs.readFileSync(path.join(root, rel), 'utf8'), { filename: rel });
  }
});

test('snakebattle: swipeToDirection, reverse filter, and continuous multi-turn swipe', () => {
  const env = createEnv();
  env.loadScript('public/js/renderers/snakebattle.js');
  const sbControls = env.win._sbControls;

  // Pure helper: swipeToDirection threshold & axes
  assert.equal(sbControls.swipeToDirection(23, 0), null);
  assert.equal(sbControls.swipeToDirection(0, -23), null);
  assert.equal(sbControls.swipeToDirection(16, 16), null); // hypot ~= 22.6 < 24
  assert.equal(sbControls.swipeToDirection(24, 0), 'right');
  assert.equal(sbControls.swipeToDirection(-24, 5), 'left');
  assert.equal(sbControls.swipeToDirection(5, 25), 'down');
  assert.equal(sbControls.swipeToDirection(-4, -24), 'up');

  // Pure helper: reverse filter & heading inference
  assert.equal(sbControls.isReverseDirection('left', 'right'), true);
  assert.equal(sbControls.isReverseDirection('right', 'left'), true);
  assert.equal(sbControls.isReverseDirection('up', 'down'), true);
  assert.equal(sbControls.isReverseDirection('down', 'up'), true);
  assert.equal(sbControls.isReverseDirection('up', 'right'), false);
  assert.equal(sbControls.isReverseDirection('right', 'right'), false);
  assert.equal(sbControls.inferSnakeHeading({ direction: 'down', body: [{ x: 3, y: 3 }, { x: 2, y: 3 }] }), 'down');
  assert.equal(sbControls.inferSnakeHeading({ body: [{ x: 4, y: 3 }, { x: 3, y: 3 }] }), 'right');

  // Pure helper: stepSwipe anchors & deduplicates same-direction steps
  const swipe = { id: 1, x: 100, y: 100, lastDir: null };
  assert.equal(sbControls.stepSwipe(swipe, 115, 100), null);
  assert.equal(sbControls.stepSwipe(swipe, 125, 100), 'right');
  swipe.lastDir = 'right';
  assert.deepEqual(plain({ x: swipe.x, y: swipe.y }), { x: 125, y: 100 });
  assert.equal(sbControls.stepSwipe(swipe, 150, 100), null); // same dir still updates anchor
  assert.deepEqual(plain({ x: swipe.x, y: swipe.y }), { x: 150, y: 100 });
  assert.equal(sbControls.stepSwipe(swipe, 150, 126), 'down');

  // Integration with renderer: continuous swipe + reverse ignored locally + keyboard/D-pad still work
  const renderer = env.win.gameRenderers.get('snakebattle');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  renderer.init(box);

  const makeState = (tick, dir) => ({
    tick,
    width: 28,
    height: 20,
    food: { x: 10, y: 10 },
    winner: null,
    snakes: [
      { player: 0, alive: true, score: 0, direction: dir, body: [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 3, y: 5 }] },
      { player: 1, alive: true, score: 0, direction: 'left', body: [{ x: 20, y: 15 }, { x: 21, y: 15 }, { x: 22, y: 15 }] },
    ],
  });
  renderer.render(makeState(1, 'right'), box, 0);

  const canvas = box.querySelector('#sbCanvas');
  canvas.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
  // Swiping exact reverse ('left' when heading 'right') is ignored locally and not sent
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 70, clientY: 100 });
  assert.deepEqual(plain(env.moves), []);

  // Continuing the same finger down -> 'up' triggers turn without lifting
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 70, clientY: 74 });
  assert.deepEqual(plain(env.moves), [{ direction: 'up' }]);

  // Next tick commits heading 'up'; continuing the same finger left turns 'left' without lifting
  renderer.render(makeState(2, 'up'), box, 0);
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 44, clientY: 74 });
  assert.deepEqual(plain(env.moves), [{ direction: 'up' }, { direction: 'left' }]);
  canvas.dispatch('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 44, clientY: 74 });

  // D-pad ignores exact reverse ('right' when heading 'left') and allows 'down'
  renderer.render(makeState(3, 'left'), box, 0);
  box.querySelector('[data-direction="right"]').dispatch('pointerdown', { pointerType: 'touch' });
  assert.equal(env.moves.length, 2);
  box.querySelector('[data-direction="down"]').dispatch('pointerdown', { pointerType: 'touch' });
  assert.deepEqual(plain(env.moves[2]), { direction: 'down' });

  // Right after 'down', 'right' is the second half of doubling back and is sent
  env.win.dispatchWindow('keydown', { key: 'ArrowRight', preventDefault() {} });
  assert.deepEqual(plain(env.moves[3]), { direction: 'right' });

  // Keyboard ignores exact reverse ('right' when heading 'left') and allows 'w' ('up')
  renderer.render(makeState(6, 'left'), box, 0);
  env.win.dispatchWindow('keydown', { key: 'ArrowRight', preventDefault() {} });
  assert.equal(env.moves.length, 4);
  env.win.dispatchWindow('keydown', { key: 'w', preventDefault() {} });
  assert.deepEqual(plain(env.moves[4]), { direction: 'up' });
});

test('reflexparty: speed-race challenges answer on pointerdown and suppress trailing click', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/clock.js');
  env.loadScript('public/js/renderers/reflexparty.js');
  const renderer = env.win.gameRenderers.get('reflexparty');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  renderer.init(box);

  const baseState = (round, challengeType, challenge) => ({
    phase: 'play',
    playerCount: 2,
    totalRounds: 10,
    roundIndex: round - 1,
    currentRound: round,
    challengeType,
    challenge,
    playDurationMs: 5000,
    deadline: env.win.Date.now() + 5000,
    submitted: [false, false],
    scores: [0, 0],
    ranking: [{ player: 0, score: 0 }, { player: 1, score: 0 }],
    winner: null,
  });

  // 1. oddout: pointerdown sends immediately; trailing click does not double-send
  renderer.render(baseState(1, 'oddout', { type: 'oddout', size: 5, grid: Array(25).fill('🍎') }), box, 0);
  const oddBtn = box.querySelectorAll('.rp-odd-btn')[7];
  oddBtn.dispatch('pointerdown', { pointerType: 'touch' });
  assert.equal(env.moves.length, 1);
  assert.deepEqual(plain(env.moves[0].value), 7);
  oddBtn.click();
  assert.equal(env.moves.length, 1);

  // 2. quickcount: pointerdown on option sends immediately; trailing click suppressed
  renderer.render(baseState(2, 'quickcount', { type: 'quickcount', showMs: 0, options: [8, 10, 12, 14] }), box, 0);
  const qcBtn = box.querySelectorAll('.rp-opt-btn')[2];
  qcBtn.dispatch('pointerdown', { pointerType: 'touch' });
  assert.equal(env.moves.length, 2);
  assert.equal(env.moves[1].value, 2);
  qcBtn.click();
  assert.equal(env.moves.length, 2);

  // 3. mentalmaths: pointerdown sends immediately; trailing click suppressed
  renderer.render(baseState(3, 'mentalmaths', { type: 'mentalmaths', prompt: '3 + 4 = ?', options: [6, 7, 8, 9] }), box, 0);
  const mmBtn = box.querySelectorAll('.rp-opt-btn')[1];
  mmBtn.dispatch('pointerdown', { pointerType: 'touch' });
  assert.equal(env.moves.length, 3);
  assert.equal(env.moves[2].value, 1);
  mmBtn.click();
  assert.equal(env.moves.length, 3);

  // 4. arrow: pointerdown sends immediately; trailing click suppressed
  renderer.render(baseState(4, 'arrow', { type: 'arrow', dir: 'up', reverse: false }), box, 0);
  const arrowBtn = box.querySelector('.rp-dir-btn.is-up');
  arrowBtn.dispatch('pointerdown', { pointerType: 'touch' });
  assert.equal(env.moves.length, 4);
  assert.equal(env.moves[3].value, 'up');
  arrowBtn.click();
  assert.equal(env.moves.length, 4);

  // 5. numberorder: pointerdown + trailing click does not trigger wrong-tap or double-advance
  renderer.render(baseState(5, 'numberorder', { type: 'numberorder', numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9] }), box, 0);
  const noBtns = box.querySelectorAll('.rp-no-btn');
  for (let i = 0; i < 9; i++) {
    noBtns[i].dispatch('pointerdown', { pointerType: 'touch' });
    noBtns[i].click();
    assert.equal(noBtns[i].classList.contains('is-wrong'), false);
  }
  assert.equal(env.moves.length, 5);
  assert.deepEqual(plain(env.moves[4].value), [1, 2, 3, 4, 5, 6, 7, 8, 9]);

  // 6. colourmemory: rapid consecutive taps on same colour via pointerdown + suppressed clicks
  renderer.render(baseState(6, 'colourmemory', { type: 'colourmemory', length: 2, showMs: 0, colours: ['red', 'blue'] }), box, 0);
  const redBtn = box.querySelectorAll('.rp-cm-btn')[0];
  redBtn.dispatch('pointerdown', { pointerType: 'touch' });
  redBtn.click();
  assert.equal(env.moves.length, 5); // still 1 picked, not 2!
  env.advanceMs(50);
  redBtn.dispatch('pointerdown', { pointerType: 'touch' });
  redBtn.click();
  assert.equal(env.moves.length, 6);
  assert.deepEqual(plain(env.moves[5].value), ['red', 'red']);
});

test('airhockey: touch 48px offset, half clamp, per-frame preview cap, and mouse unchanged', () => {
  const env = createEnv({ width: 390, height: 844 });
  env.loadScript('public/js/renderers/airhockey.js');
  const ah = env.win._ahControls;

  // Pure helper: applyTouchOffset
  assert.deepEqual(plain(ah.applyTouchOffset(150, 400, true, false)), { x: 150, y: 352 });
  assert.deepEqual(plain(ah.applyTouchOffset(150, 400, true, true)), { x: 198, y: 400 });
  assert.deepEqual(plain(ah.applyTouchOffset(150, 400, false, false)), { x: 150, y: 400 });

  // Pure helper: pointerToClampedTable clamps offset point to player half & rails
  // Matrix with scale=0.5, o=17 (seat 0 portrait) -> screen y=267 corresponds to table y=500 (center line)
  const mat0 = { a: 0.5, b: 0, c: 0, d: 0.5, e: 17, f: 17 };
  const clampedCenter = ah.pointerToClampedTable(167, 267, 0, true, false, 48, mat0);
  assert.deepEqual(plain(clampedCenter), { x: 300, y: 540 }); // clamped to HALF + MR (540)
  const clampedRail = ah.pointerToClampedTable(0, 497, 0, true, false, 48, mat0);
  assert.equal(clampedRail.x, 40); // clamped to MR
  assert.equal(clampedRail.y, 864); // (497 - 48 - 17) / 0.5 = 864

  // Seat 1 flipped portrait: screen y=267 -> table y=500; offset 48px up pushes toward seat 0 half, clamped to 460
  const mat1 = { a: -0.5, b: 0, c: 0, d: -0.5, e: 317, f: 517 };
  const clampedSeat1 = ah.pointerToClampedTable(167, 267, 1, true, false, 48, mat1);
  assert.deepEqual(plain(clampedSeat1), { x: 300, y: 460 });

  // Pure helper: stepPaddlePreview caps step distance
  const stepped = ah.stepPaddlePreview({ x: 300, y: 900 }, { x: 300, y: 600 }, 22.5);
  assert.deepEqual(plain(stepped), { x: 300, y: 877.5 });
  const snapped = ah.stepPaddlePreview({ x: 300, y: 610 }, { x: 300, y: 600 }, 22.5);
  assert.deepEqual(plain(snapped), { x: 300, y: 600 });

  // Integration: touch applies offset while mouse is unchanged
  const renderer = env.win.gameRenderers.get('airhockey');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  renderer.init(box);
  renderer.render({
    tick: 1,
    puck: { x: 300, y: 500, vx: 0, vy: 0 },
    mallets: [{ x: 300, y: 880 }, { x: 300, y: 120 }],
    scores: [0, 0],
    pause: 0,
    target: 7,
    winner: null,
  }, box, 0);

  const canvas = box.querySelector('canvas');
  canvas.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 400 });
  env.advanceMs(16);
  env.runRaf();
  canvas.dispatch('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 400 });
  const touchMove = env.moves[0];

  env.advanceMs(50);
  canvas.dispatch('pointerdown', { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 150, clientY: 400 });
  canvas.dispatch('pointerup', { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 150, clientY: 400 });
  const mouseMove = env.moves[1];

  assert.equal(touchMove.x, mouseMove.x);
  assert.ok(touchMove.y < mouseMove.y, 'touch paddle should be placed higher (closer to opponent) than mouse at same screen Y');
});

test('bubblegulp: threat/edible relation and minimap layout + render pass', () => {
  const env = createEnv({ width: 390, height: 844 });
  env.loadScript('public/js/renderers/bubblegulp.js');
  const bg = env.win._bgHelpers;

  // Pure helper: bubbleRelation matches EAT_RATIO = 0.85
  assert.equal(bg.bubbleRelation(20, 20, 25), 'threat');  // 20 < 25 * 0.85 (21.25)
  assert.equal(bg.bubbleRelation(20, 20, 22), null);      // neither can eat
  assert.equal(bg.bubbleRelation(20, 20, 16), 'edible');  // 16 < 20 * 0.85 (17)
  assert.equal(bg.bubbleRelation(20, 40, 30), 'threat');  // split: small cell can be eaten
  assert.equal(bg.bubbleRelation(0, 0, 20), null);

  // Pure helper: minimap fits inside canvas bounds on touch & desktop
  const touchBox = bg.computeMinimapLayout(390, 620, 2000, 2000, true);
  assert.ok(touchBox.x >= 0 && touchBox.y >= 0);
  assert.ok(touchBox.x + touchBox.w <= 390 && touchBox.y + touchBox.h <= 620);
  const deskBox = bg.computeMinimapLayout(1280, 720, 2000, 2000, false);
  assert.ok(deskBox.x >= 0 && deskBox.y >= 0);
  assert.ok(deskBox.x + deskBox.w <= 1280 && deskBox.y + deskBox.h <= 720);

  // Integration render check: draws threat/edible rings and minimap view rect + player dots
  const renderer = env.win.gameRenderers.get('bubblegulp');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  renderer.init(box);
  renderer.render({
    tick: 10,
    tickMs: 33,
    timeLimitTicks: 5400,
    arena: { w: 2000, h: 2000 },
    food: [480, 480],
    pellets: [],
    winner: null,
    players: [
      { cells: [{ id: 1, x: 500, y: 500, r: 30, mass: 900 }], mass: 900, best: 900, eats: 1, alive: true, shieldTicks: 0 },
      { cells: [{ id: 2, x: 600, y: 500, r: 50, mass: 2500 }], mass: 2500, best: 2500, eats: 2, alive: true, shieldTicks: 0 },
      { cells: [{ id: 3, x: 420, y: 520, r: 18, mass: 324 }], mass: 324, best: 400, eats: 0, alive: true, shieldTicks: 0 },
    ],
  }, box, 0);
  env.runRaf();

  const canvas = box.querySelector('canvas');
  const strokes = canvas.drawCalls.filter((c) => c.op === 'stroke').map((c) => c.strokeStyle);
  assert.ok(strokes.some((s) => String(s).includes('220, 38, 38')), 'draws red-ish threat ring');
  assert.ok(strokes.some((s) => String(s).includes('22, 163, 74')), 'draws green-ish edible ring');
  const viewRects = canvas.drawCalls.filter((c) => c.op === 'strokeRect' && String(c.strokeStyle).includes('166,124,46'));
  // one view rectangle per drawn frame (the arena border is also drawn once per frame)
  const frames = canvas.drawCalls.filter((c) => c.op === 'strokeRect' && String(c.strokeStyle).includes('28,27,25')).length;
  assert.ok(viewRects.length >= 1, 'draws minimap view rectangle');
  assert.equal(viewRects.length, frames, 'one minimap view rectangle per frame');
  const miniDots = canvas.drawCalls.filter((c) => c.op === 'arc' && (c.args[2] === 2.4 || c.args[2] === 3.4));
  assert.equal(miniDots.length, 3 * frames, 'draws all 3 player dots on minimap each frame');
});
