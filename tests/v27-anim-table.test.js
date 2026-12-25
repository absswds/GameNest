'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function createEnv({ lang = 'zh', reducedMotion = false } = {}) {
  const VOID_TAGS = new Set(['br', 'img', 'input', 'hr', 'meta', 'link']);
  let now = 10000;
  let nextTimerId = 1;
  const rafQueue = [];
  const timers = new Map();
  const intervals = new Map();
  const animCalls = [];
  const motionCalls = [];
  const moves = [];
  const drawnTexts = [];
  const drawnArcs = [];
  let reduced = reducedMotion;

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
      this.width = 400;
      this.height = 400;
      this.clientWidth = 400;
      this.clientHeight = 400;
      this.scrollHeight = 400;
      this.scrollTop = 0;
      this.offsetWidth = 400;
      this.listeners = {};
      this._rect = null;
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
    get firstElementChild() {
      return this.children[0] || null;
    }
    get lastElementChild() {
      const ch = this.children;
      return ch[ch.length - 1] || null;
    }
    get isConnected() {
      for (let p = this; p; p = p.parentNode) {
        if (p === this.ownerDocument.body || p === this.ownerDocument.head) return true;
      }
      return false;
    }
    get textContent() {
      return this.childNodes.map((n) => n.textContent).join('');
    }
    set textContent(v) {
      this._clear();
      if (v !== '' && v !== null && v !== undefined) this.appendChild(new Text(String(v)));
    }
    get innerHTML() {
      return this.childNodes.map((n) => {
        if (n.nodeType === 3) return n.textContent;
        const tag = n.tagName.toLowerCase();
        const attrParts = [];
        if (n.id) attrParts.push('id="' + n.id + '"');
        if (n.className) attrParts.push('class="' + n.className + '"');
        for (const [k, v] of Object.entries(n.attrs)) attrParts.push(k + '="' + v + '"');
        if (n.disabled) attrParts.push('disabled');
        const open = '<' + tag + (attrParts.length ? ' ' + attrParts.join(' ') : '') + '>';
        return VOID_TAGS.has(tag) ? open : open + n.innerHTML + '</' + tag + '>';
      }).join('');
    }
    set innerHTML(html) {
      this._clear();
      parseInto(this, String(html));
    }
    set outerHTML(html) {
      if (!this.parentNode) return;
      const tmp = new El(this.ownerDocument, 'div');
      parseInto(tmp, String(html));
      const nodes = tmp.childNodes.slice();
      for (const n of nodes) this.parentNode.insertBefore(n, this);
      this.parentNode.removeChild(this);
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
    insertBefore(n, ref) {
      if (n.parentNode) n.parentNode.removeChild(n);
      n.parentNode = this;
      const i = this.childNodes.indexOf(ref);
      this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n);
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
    click(ev) {
      if (this.disabled) return;
      let stopped = false;
      const event = ev || {
        target: this,
        currentTarget: this,
        stopPropagation() { stopped = true; },
        preventDefault() {},
      };
      if (!event.target) event.target = this;
      for (let cur = this; cur && !stopped; cur = cur.parentNode) {
        if (cur.disabled) break;
        event.currentTarget = cur;
        if (typeof cur.onclick === 'function') cur.onclick(event);
        (cur.listeners.click || []).slice().forEach((fn) => fn.call(cur, event));
      }
    }
    getBoundingClientRect() {
      if (this._rect) return this._rect;
      return { left: 10, top: 20, width: 80, height: 40 };
    }
    getContext() {
      return ctx;
    }
    animate(keyframes, options) {
      const rec = {
        el: this,
        id: this.id,
        className: this.className,
        keyframes: plain(keyframes),
        options: plain(options || {}),
      };
      animCalls.push(rec);
      const animObj = { onfinish: null, oncancel: null, currentTime: 0, cancel() {} };
      const dur = (options && options.duration) ? options.duration : 200;
      const tid = nextTimerId++;
      timers.set(tid, {
        at: now + dur + (options && options.delay ? options.delay : 0),
        fn: () => { if (typeof animObj.onfinish === 'function') animObj.onfinish(); },
      });
      return animObj;
    }
    _matches(sel) {
      if (!sel) return false;
      const parts = sel.match(/(?:#[^.#[\]:,\s]+|\.[^.#[\]:,\s]+|\[[^\]]+\]|[a-zA-Z0-9-]+|\*)/g);
      if (!parts || parts.join('') !== sel) return false;
      return parts.every((part) => {
        if (part === '*') return true;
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
    querySelectorAll(sel) {
      const out = [];
      const selectors = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      const matchSelector = (el, s) => {
        if (s.includes('>')) {
          const parts = s.split('>').map((p) => p.trim());
          if (parts.length !== 2) return false;
          return el._matches(parts[1]) && el.parentNode && el.parentNode.nodeType === 1 && el.parentNode._matches(parts[0]);
        }
        const tokens = s.split(/\s+/).filter(Boolean);
        if (tokens.length === 1) return el._matches(tokens[0]);
        if (!el._matches(tokens[tokens.length - 1])) return false;
        let idx = tokens.length - 2;
        for (let p = el.parentNode; p && p.nodeType === 1 && idx >= 0; p = p.parentNode) {
          if (p._matches(tokens[idx])) idx--;
        }
        return idx < 0;
      };
      (function walk(el) {
        el.children.forEach((c) => {
          if (selectors.some((s) => matchSelector(c, s))) out.push(c);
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
        if (stack.length > 1) stack.pop();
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

  const FakeDate = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  };

  const win = {
    document: doc,
    gameRenderers: new Map(),
    innerWidth: 420,
    innerHeight: 820,
    devicePixelRatio: 1,
    __ACTIVE_LANG: lang,
    sessionStorage: { getItem: () => '0', setItem() {} },
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: reduced }),
    injectStylesOnce() {},
    boardFit: () => ({ w: 400, h: 640 }),
    makeGameMove(data) { moves.push(plain(data)); },
    _players: [
      { index: 0, name: 'Alice', avatar: '🦊' },
      { index: 1, name: 'Bob', avatar: '🐼' },
      { index: 2, name: 'Carol', avatar: '🐸' },
      { index: 3, name: 'Dave', avatar: '🦉' },
    ],
    getPlayerName(i) {
      return (win._players && win._players[i] && win._players[i].name) || ('P' + (i + 1));
    },
    showToast() {},
    GNSfx: { play() {} },
    GNHaptics: { play() {} },
    Date: FakeDate,
    performance: { now: () => now },
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      timers.set(id, { at: now + Math.max(0, ms || 0), fn });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    setInterval(fn, ms) {
      const id = nextTimerId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
    requestAnimationFrame(fn) {
      const id = nextTimerId++;
      rafQueue.push({ id, fn });
      return id;
    },
    cancelAnimationFrame(id) {
      const idx = rafQueue.findIndex((r) => r.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    },
    Math,
    Object,
    Array,
    Number,
    String,
    JSON,
    Map,
    Set,
  };
  win.window = win;

  function loadScript(rel) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInNewContext(require('./util-source'), win);
    vm.runInNewContext(code, win, { filename: rel });
  }

  loadScript('public/js/lang/zh.js');
  loadScript('public/js/lang/en.js');
  win.__ACTIVE_LANG = lang;
  loadScript('public/js/ui/motion.js');
  // Spy on Motion.pop/announce while keeping Motion.reduced synced with test flag
  const origPop = win.Motion.pop;
  const origAnnounce = win.Motion.announce;
  win.Motion.reduced = () => reduced;
  win.Motion.pop = (el) => { motionCalls.push(['pop', el && el.className]); return origPop(el); };
  win.Motion.announce = (title, opts) => { motionCalls.push(['announce', title]); return origAnnounce(title, opts); };
  loadScript('public/js/ui/cards.js');
  loadScript('public/js/ui/card-table.js');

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

  return {
    win,
    doc,
    animCalls,
    motionCalls,
    moves,
    drawnTexts,
    drawnArcs,
    loadScript,
    stepMs,
    get rafCount() { return rafQueue.length; },
    setReduced(v) { reduced = !!v; },
    clearCalls() { animCalls.length = 0; motionCalls.length = 0; },
  };
}

test('all modified renderer and UI files parse cleanly', () => {
  const files = [
    'public/js/ui/card-table.js',
    'public/js/renderers/texas.js',
    'public/js/renderers/blackjack.js',
    'public/js/renderers/liarsdice.js',
    'public/js/renderers/monopoly.js',
    'public/js/renderers/flightchess.js',
    'public/js/renderers/liarsbar.js',
    'public/js/renderers/exploding-kittens.js',
    'public/js/renderers/undercover.js',
    'public/js/renderers/werewolf.js',
  ];
  for (const rel of files) {
    new vm.Script(fs.readFileSync(path.join(root, rel), 'utf8'), { filename: rel });
  }
});

test('CardTable seats: is-out animates once on transition, never on first render, seat redraw, or reduced motion', () => {
  for (const spec of [
    {
      name: 'liarsbar',
      file: 'public/js/renderers/liarsbar.js',
      makeState: (out1, cnt2) => ({
        phase: 'playing',
        currentPlayer: out1 ? 2 : 1,
        themeRank: 'Q',
        alive: [true, !out1, true],
        firedShots: [0, out1 ? 3 : 1, 0],
        hands: [[{ id: 'Qs', rank: 'Q', suit: 's' }], Array(out1 ? 0 : 2).fill(null), Array(cnt2).fill(null)],
        pileCards: [],
        pileClaims: [],
        lastClaimant: -1,
      }),
    },
    {
      name: 'exploding-kittens',
      file: 'public/js/renderers/exploding-kittens.js',
      makeState: (out1, cnt2) => ({
        phase: 'play',
        currentPlayer: out1 ? 2 : 1,
        winner: null,
        alive: [true, !out1, true],
        extraTurns: [0, 0, 0],
        deck: [null, null],
        discard: [],
        hands: [[{ id: 'skip-0', type: 'skip' }], Array(out1 ? 0 : 2).fill(null), Array(cnt2).fill(null)],
      }),
    },
    {
      name: 'liarsdice',
      file: 'public/js/renderers/liarsdice.js',
      makeState: (out1, cnt2) => ({
        phase: 'playing',
        round: 1,
        currentPlayer: out1 ? 2 : 1,
        diceCounts: [5, out1 ? 0 : 3, cnt2],
        dice: [[2, 3, 4, 5, 6], [], []],
        currentBid: null,
        bidHistory: [],
        onesWild: true,
        onesWildNow: true,
        winner: null,
      }),
    },
  ]) {
    const env = createEnv({ reducedMotion: false });
    env.loadScript(spec.file);
    const r = env.win.gameRenderers.get(spec.name);
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    r.init(box);

    // 1. First render with seat 1 already out must NOT animate is-out
    r.render(spec.makeState(true, 3), box, 0, null);
    assert.equal(env.animCalls.filter((c) => c.className.includes('ct-ava')).length, 0, spec.name + ': no is-out anim on first render');

    // 2. Fresh init: seat 1 starts alive -> first render silent, then transitions to is-out -> animates once
    r.init(box);
    r.render(spec.makeState(false, 3), box, 0, null);
    env.clearCalls();

    r.render(spec.makeState(true, 3), box, 0, null);
    const outAnims = env.animCalls.filter((c) => c.className.includes('ct-ava'));
    assert.equal(outAnims.length, 1, spec.name + ': is-out animates once on elimination');
    assert.ok(outAnims[0].options.duration <= 320);

    // 3. Same state re-rendered -> no replay
    env.clearCalls();
    r.render(spec.makeState(true, 3), box, 0, null);
    assert.equal(env.animCalls.filter((c) => c.className.includes('ct-ava')).length, 0, spec.name + ': same state does not replay');

    // 4. Another seat's count changes (forces .ct-seats innerHTML rebuild) -> is-out must NOT replay
    env.clearCalls();
    r.render(spec.makeState(true, 2), box, 0, null);
    assert.ok(box.querySelector('.ct-seat[data-seat="1"]').classList.contains('is-out'));
    assert.equal(env.animCalls.filter((c) => c.className.includes('ct-ava')).length, 0, spec.name + ': seat redraw does not repeat is-out anim');

    // 5. Reduced motion -> no animation on transition
    env.setReduced(true);
    r.init(box);
    r.render(spec.makeState(false, 3), box, 0, null);
    env.clearCalls();
    r.render(spec.makeState(true, 3), box, 0, null);
    assert.equal(env.animCalls.length, 0, spec.name + ': reduced motion skips is-out anim');
  }
});

test('texas: raise chips fly to pot, pot splits to winner, numbers roll, silent on first/same/reduced', () => {
  const env = createEnv({ reducedMotion: false });
  env.loadScript('public/js/renderers/texas.js');
  const tx = env.win.gameRenderers.get('texas');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  tx.init(box);

  const base = {
    handNumber: 1,
    phase: 'preflop',
    pot: 30,
    currentBet: 20,
    lastRaise: 20,
    chips: [990, 980, 1000],
    bets: [10, 20, 0],
    allIn: [false, false, false],
    folded: [false, false, false],
    out: [false, false, false],
    currentPlayer: 2,
    dealer: 0,
    smallBlind: 0,
    bigBlind: 1,
    communityCards: [],
    holeCards: [{ id: 'As', rank: 'A', suit: 's' }, { id: 'Kh', rank: 'K', suit: 'h' }],
    winner: null,
  };

  // First render: no fly chips, no RAF number tween
  tx.render(plain(base), box, 0, null);
  assert.equal(env.animCalls.length, 0);
  assert.equal(env.rafCount, 0);

  // Same state re-render: silent
  tx.render(plain(base), box, 0, null);
  assert.equal(env.animCalls.length, 0);
  assert.equal(env.rafCount, 0);

  // Seat 2 raises to 60 -> pot increases to 90, seat 2 chips drop to 940
  const raised = plain(base);
  raised.currentBet = 60;
  raised.bets = [10, 20, 60];
  raised.chips = [990, 980, 940];
  raised.pot = 90;
  tx.render(raised, box, 0, null);

  const flyIn = env.animCalls.filter((c) => c.className.includes('tx-fly-chip'));
  assert.equal(flyIn.length, 1, 'raise spawns 1 flying chip to pot');
  assert.ok(flyIn[0].options.duration >= 260 && flyIn[0].options.duration <= 380);
  assert.ok(env.rafCount > 0, 'chip/pot numbers roll');
  env.stepMs(420);
  assert.equal(env.doc.getElementById('txPotVal').textContent, '90');
  assert.equal(env.doc.getElementById('txOppChips2').textContent, '940');
  assert.equal(env.rafCount, 0, 'RAF stops after rolling finishes');

  // Same raised state again -> no replay
  env.clearCalls();
  tx.render(raised, box, 0, null);
  assert.equal(env.animCalls.length, 0);

  // Winner receives pot -> chip flies from pot to winner
  const won = plain(raised);
  won.winner = 2;
  won.chips = [990, 980, 1030];
  tx.render(won, box, 0, 2);
  const flyOut = env.animCalls.filter((c) => c.className.includes('tx-fly-chip'));
  assert.equal(flyOut.length, 1, 'win spawns flying chip from pot to winner');
  assert.ok(flyOut[0].options.duration >= 260 && flyOut[0].options.duration <= 380);
  env.stepMs(420);
  assert.equal(env.doc.getElementById('txOppChips2').textContent, '1030');

  // Reduced motion: no flying chips, no RAF tween
  env.setReduced(true);
  tx.init(box);
  env.clearCalls();
  tx.render(plain(base), box, 0, null);
  tx.render(raised, box, 0, null);
  assert.equal(env.animCalls.length, 0);
  assert.equal(env.rafCount, 0);
  assert.equal(env.doc.getElementById('txPotVal').textContent, '90');
});

test('blackjack: chip flies from seat to bet tag on bet, flies back on win, silent on first/same/reduced', () => {
  const env = createEnv({ reducedMotion: false });
  env.loadScript('public/js/renderers/blackjack.js');
  const bj = env.win.gameRenderers.get('blackjack');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  bj.init(box);

  const s0 = {
    playerCount: 2,
    round: 1,
    phase: 'bet',
    currentPlayer: -1,
    chips: [950, 1000],
    bets: [50, 0],
    status: ['ready', 'betting'],
    hands: [[], []],
    dealerHand: [],
    dealerRevealed: false,
    winner: null,
  };

  // First render even with bet > 0 -> no animation
  bj.render(plain(s0), box, 0, null);
  assert.equal(env.animCalls.filter((c) => c.className.includes('bj-fly-chip')).length, 0);
  assert.equal(env.motionCalls.length, 0);

  // Opponent bets $50 -> chip flies from seat to bet tag once
  const s1 = plain(s0);
  s1.bets = [50, 50];
  s1.chips = [950, 950];
  s1.status = ['ready', 'ready'];
  bj.render(s1, box, 0, null);
  assert.equal(env.animCalls.filter((c) => c.className.includes('bj-fly-chip')).length, 1);

  // Same state re-render -> no replay
  env.clearCalls();
  bj.render(s1, box, 0, null);
  assert.equal(env.animCalls.length, 0);

  // Settle: both win -> chips fly back from bet tags to seats
  const sWin = {
    playerCount: 2,
    round: 1,
    phase: 'settle',
    currentPlayer: -1,
    chips: [1050, 1050],
    bets: [50, 50],
    status: ['stand', 'stand'],
    hands: [[{ id: '10s', rank: '10', suit: 's' }, { id: 'Kh', rank: 'K', suit: 'h' }], [{ id: '9c', rank: '9', suit: 'c' }, { id: 'Jd', rank: 'J', suit: 'd' }]],
    handTotals: [{ label: '20', blackjack: false, bust: false }, { label: '19', blackjack: false, bust: false }],
    dealerHand: [{ id: '8s', rank: '8', suit: 's' }, { id: '9d', rank: '9', suit: 'd' }],
    dealerRevealed: true,
    dealerTotal: 17,
    dealerLabel: '17',
    lastResults: [{ outcome: 'win', bet: 50, payout: 100, net: 50 }, { outcome: 'win', bet: 50, payout: 100, net: 50 }],
    continueReady: [false, false],
    winner: null,
  };
  env.clearCalls();
  bj.render(sWin, box, 0, null);
  assert.equal(env.animCalls.filter((c) => c.className.includes('bj-fly-chip')).length, 2);

  // Reduced motion -> no animations
  env.setReduced(true);
  bj.init(box);
  env.clearCalls();
  bj.render(plain(s0), box, 0, null);
  bj.render(s1, box, 0, null);
  bj.render(sWin, box, 0, null);
  assert.equal(env.animCalls.length, 0);
  assert.equal(env.motionCalls.length, 0);
});

test('liarsdice: own dice jitter-flip once on new round re-roll, silent on first/same/reduced', () => {
  const env = createEnv({ reducedMotion: false });
  env.loadScript('public/js/renderers/liarsdice.js');
  const ld = env.win.gameRenderers.get('liarsdice');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  ld.init(box);

  const r1 = {
    phase: 'playing',
    round: 1,
    currentPlayer: 0,
    diceCounts: [5, 5],
    dice: [[2, 3, 4, 5, 6], [null, null, null, null, null]],
    currentBid: null,
    bidHistory: [],
    onesWild: true,
    onesWildNow: true,
    winner: null,
  };

  // First render: no dice flip
  ld.render(plain(r1), box, 0, null);
  assert.equal(env.animCalls.length, 0);

  // Same round re-render: no dice flip
  ld.render(plain(r1), box, 0, null);
  assert.equal(env.animCalls.length, 0);

  // Round 2 re-roll: all 5 own dice jitter & flip once
  const r2 = plain(r1);
  r2.round = 2;
  r2.dice = [[1, 3, 3, 4, 6], [null, null, null, null, null]];
  ld.render(r2, box, 0, null);
  const diceAnims = env.animCalls.filter((c) => c.className.includes('ld-die'));
  assert.equal(diceAnims.length, 5);
  assert.ok(diceAnims[0].options.duration <= 400);

  // Re-render round 2 same state -> no replay
  env.clearCalls();
  ld.render(plain(r2), box, 0, null);
  assert.equal(env.animCalls.length, 0);

  // A bid right after the roll must not rebuild the dice (it would cut the roll short)
  const dieBefore = box.querySelector('.ld-my-dice .ld-die');
  const r2bid = plain(r2);
  r2bid.currentPlayer = 1;
  r2bid.currentBid = { qty: 2, face: 3, player: 0 };
  r2bid.bidHistory = [{ qty: 2, face: 3, player: 0 }];
  ld.render(r2bid, box, 0, null);
  assert.ok(dieBefore && box.querySelector('.ld-my-dice .ld-die') === dieBefore, 'dice element kept');

  // Reduced motion -> no dice flip
  env.setReduced(true);
  ld.init(box);
  env.clearCalls();
  ld.render(plain(r1), box, 0, null);
  ld.render(r2, box, 0, null);
  assert.equal(env.animCalls.length, 0);
});

test('monopoly & flightchess: dice animation ~400ms lands on server face, stops RAF, stops on remove, skips reduced', () => {
  const monopolyGame = require('../games/monopoly');
  const flightchessGame = require('../games/flightchess');

  // Monopoly
  {
    const env = createEnv({ reducedMotion: false });
    env.loadScript('public/js/renderers/monopoly.js');
    const mp = env.win.gameRenderers.get('monopoly');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    mp.init(box);

    const s0 = monopolyGame.createState();
    monopolyGame.initGame(s0, 2);
    mp.render(s0, box, 0, null);
    assert.equal(env.rafCount, 0, 'monopoly: no RAF on first render');

    const s1 = plain(s0);
    const origRand = Math.random;
    const vals = [0.18, 0.72]; // ceil -> 2 and 5
    let vi = 0;
    Math.random = () => vals[vi++];
    try { monopolyGame.handleMove({ type: 'roll' }, s1, 0); } finally { Math.random = origRand; }
    assert.deepEqual(s1.dice, [2, 5]);

    mp.render(s1, box, 0, null);
    assert.ok(env.rafCount > 0, 'monopoly: RAF runs during dice roll');

    // Step 450ms -> dice (~400ms) has landed on [2, 5] (total 7) and wait/walk proceeds
    env.stepMs(450);
    assert.ok(env.drawnTexts.some((t) => t.txt.includes('7')), 'monopoly: dice total 7 drawn after 400ms roll');
    // Advance through remaining animations + total fade
    env.stepMs(4000);
    assert.equal(env.rafCount, 0, 'monopoly: RAF stops after animation finishes');

    // Removing container stops RAF immediately
    const s2 = plain(s1);
    s2.rollCount = (s1.rollCount || 1) + 1;
    s2.dice = [1, 3];
    s2.lastMoves = [{ player: 0, from: s1.positions[0], to: (s1.positions[0] + 4) % 28, steps: 4, kind: 'walk', passedGo: false }];
    s2.positions[0] = (s1.positions[0] + 4) % 28;
    mp.render(s2, box, 0, null);
    assert.ok(env.rafCount > 0);
    box.remove();
    env.stepMs(32);
    assert.equal(env.rafCount, 0, 'monopoly: RAF stops when container removed');

    // Reduced motion -> direct switch, zero RAF
    env.setReduced(true);
    const box2 = env.doc.createElement('div');
    env.doc.body.appendChild(box2);
    mp.init(box2);
    mp.render(s0, box2, 0, null);
    mp.render(s1, box2, 0, null);
    env.stepMs(4000);
    assert.equal(env.rafCount, 0, 'monopoly: only a short hold under reduced motion');
  }

  // FlightChess
  {
    const env = createEnv({ reducedMotion: false });
    env.loadScript('public/js/renderers/flightchess.js');
    const fc = env.win.gameRenderers.get('flightchess');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    fc.init(box);

    const s0 = flightchessGame.createState();
    flightchessGame.initGame(s0, 2);
    fc.render(s0, box, 0, null);
    assert.equal(env.rafCount, 0, 'flightchess: no RAF on first render');

    const s1 = plain(s0);
    const origRand = Math.random;
    Math.random = () => 0.72; // floor(0.72*6)+1 = 5
    try { flightchessGame.handleMove({ action: 'roll' }, s1, 0); } finally { Math.random = origRand; }
    assert.equal(s1.dice, 5);

    fc.render(s1, box, 0, null);
    assert.ok(env.rafCount > 0, 'flightchess: RAF runs during dice roll');

    // After 450ms (>400ms dice duration), #fcDice must display final rolled face 5 and RAF stops
    env.stepMs(450);
    assert.ok(box.querySelector('#fcDice').textContent.includes('5'), 'flightchess: dice settles on server face 5');
    assert.equal(env.rafCount, 0, 'flightchess: RAF stops after dice roll completes');

    // Two quick rolls: the second waits its turn instead of cutting the first one off
    const s2 = plain(s1);
    s2.rollCount = (s1.rollCount || 1) + 1;
    s2.dice = 6;
    fc.render(s2, box, 0, null);
    env.stepMs(100);
    const s3 = plain(s2);
    s3.rollCount = s2.rollCount + 1;
    s3.dice = 2;
    fc.render(s3, box, 0, null);
    env.stepMs(550);
    assert.ok(env.rafCount > 0, 'flightchess: both rolls play in full (400 + 400 ms)');
    env.stepMs(400);
    assert.equal(env.rafCount, 0);
    assert.ok(box.querySelector('#fcDice').textContent.includes('2'));

    // Removing container stops RAF immediately
    const s4 = plain(s3);
    s4.rollCount = s3.rollCount + 1;
    s4.dice = 4;
    fc.render(s4, box, 0, null);
    assert.ok(env.rafCount > 0);
    box.remove();
    env.stepMs(32);
    assert.equal(env.rafCount, 0, 'flightchess: RAF stops when container removed');

    // Reduced motion -> direct switch to face 5, zero RAF
    env.setReduced(true);
    const box2 = env.doc.createElement('div');
    env.doc.body.appendChild(box2);
    fc.init(box2);
    fc.render(s0, box2, 0, null);
    fc.render(s1, box2, 0, null);
    env.stepMs(200);
    assert.equal(env.rafCount, 0, 'flightchess: only a short hold under reduced motion');
    assert.ok(box2.querySelector('#fcDice').textContent.includes('5'));
  }
});

test('undercover: hidden word & unrevealed role not in HTML, 3D flip once on view/reveal, silent on reduced motion', () => {
  const env = createEnv({ lang: 'zh', reducedMotion: false });
  env.loadScript('public/js/renderers/undercover.js');
  const uc = env.win.gameRenderers.get('undercover');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  uc.init(box);

  const s0 = {
    numPlayers: 4,
    round: 1,
    phase: 'speech',
    talkMode: 'face',
    speakers: [0, 1, 2, 3],
    speakerPos: 0,
    alive: [true, true, true, true],
    roles: [null, null, null, null],
    myWord: '香蕉',
    isBlank: false,
    log: [],
    winner: null,
  };

  // First render: word shown straight away, no role yet, no flip animation
  uc.render(plain(s0), box, 0, null);
  assert.equal(box.innerHTML.includes('香蕉'), true);
  // (the hint under the word mentions 卧底 for everyone, so look at the seats)
  const seatText = () => box.querySelector('.uc-seats').innerHTML;
  assert.equal(seatText().includes('卧底'), false, 'undercover: role must not be on a seat before reveal');
  assert.equal(env.animCalls.length, 0);

  // Hide it, then tap the eye again -> '香蕉' is back and the 3D flip plays once
  box.querySelector('#ucEyeBtn').click();
  assert.equal(box.innerHTML.includes('香蕉'), false, 'undercover: hidden word must not be in HTML');
  env.clearCalls();
  box.querySelector('#ucEyeBtn').click();
  assert.equal(box.innerHTML.includes('香蕉'), true);
  const wordFlips = env.animCalls.filter((c) => c.className.includes('uc-word-banner'));
  assert.equal(wordFlips.length, 1);
  assert.ok(wordFlips[0].options.duration >= 240 && wordFlips[0].options.duration <= 320);

  // Re-render same state -> no replay
  env.clearCalls();
  uc.render(plain(s0), box, 0, null);
  assert.equal(env.animCalls.length, 0);

  // Exile reveals seat 1 role -> seat 1 flips once, re-render does not repeat
  const s1 = plain(s0);
  s1.alive = [true, false, true, true];
  s1.roles = [null, 'undercover', null, null];
  uc.render(s1, box, 0, null);
  assert.equal(seatText().includes('卧底'), true);
  const roleFlips = env.animCalls.filter((c) => c.className.includes('uc-seat'));
  assert.equal(roleFlips.length, 1);
  assert.ok(roleFlips[0].options.duration >= 240 && roleFlips[0].options.duration <= 320);

  env.clearCalls();
  uc.render(plain(s1), box, 0, null);
  assert.equal(env.animCalls.length, 0);

  // Reduced motion: no flip animations
  env.setReduced(true);
  uc.init(box);
  env.clearCalls();
  uc.render(plain(s0), box, 0, null);
  box.querySelector('#ucEyeBtn').click();
  uc.render(s1, box, 0, null);
  assert.equal(env.animCalls.length, 0);
});

test('werewolf: role text absent before flip, flips once on reveal/dawn, seat death animates once, silent on reduced motion', () => {
  const env = createEnv({ lang: 'zh', reducedMotion: false });
  env.loadScript('public/js/renderers/werewolf.js');
  const ww = env.win.gameRenderers.get('werewolf');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  ww.init(box);

  const sNight = {
    talkMode: 'face',
    n: 4,
    day: 1,
    night: 1,
    phase: 'night_wolf',
    alive: [true, true, true, true],
    roles: [null, null, null, null],
    myRole: 'seer',
    checks: [],
    log: [],
    lastNight: [],
    voters: [],
    votes: {},
    winner: null,
  };

  // First render: role card face-down -> '预言家' must NOT be in HTML, no animations
  ww.render(plain(sNight), box, 0, null);
  // (the public night line also names the seer, so look at the role card itself)
  const roleCard = () => box.querySelector('.ww-role').innerHTML;
  assert.equal(roleCard().includes('预言家'), false, 'werewolf: role text must not be in the card before flip');
  assert.equal(env.animCalls.length, 0);

  // Tap to reveal role card -> '预言家' appears and .in flips 3D once
  env.win._wwToggleRole();
  assert.equal(roleCard().includes('预言家'), true);
  assert.equal(env.animCalls.filter((c) => c.className === 'in').length, 1);

  // Re-render same state -> no replay
  env.clearCalls();
  ww.render(plain(sNight), box, 0, null);
  assert.equal(env.animCalls.length, 0);

  // Dawn arrives with seat 2 dead -> core flips once & seat 2 avatar sinks once
  const sDawn = plain(sNight);
  sDawn.phase = 'dawn';
  sDawn.alive = [true, true, false, true];
  sDawn.lastNight = [2];
  sDawn.log = [{ t: 'deaths', day: 1, list: [2] }];
  ww.render(sDawn, box, 0, null);

  assert.equal(env.animCalls.filter((c) => c.className.includes('ww-core')).length, 1, 'dawn flips center once');
  const deadAnims = env.animCalls.filter((c) => c.className.includes('ww-av'));
  assert.equal(deadAnims.length, 1, 'dead seat avatar animates once');
  assert.ok(deadAnims[0].options.duration <= 320);

  // Re-render same dawn state (or toggle log) -> neither dawn flip nor seat death repeats
  env.clearCalls();
  ww.render(plain(sDawn), box, 0, null);
  env.win._wwToggleLog();
  assert.equal(env.animCalls.length, 0);

  // Reduced motion: no animations and no .die class
  env.setReduced(true);
  ww.init(box);
  env.clearCalls();
  ww.render(plain(sNight), box, 0, null);
  env.win._wwToggleRole();
  ww.render(sDawn, box, 0, null);
  assert.equal(env.animCalls.length, 0);
  assert.equal(box.querySelectorAll('.ww-seat.die').length, 0);
});
