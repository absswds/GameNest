'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pdk = require('../games/paodekuai');
const gd = require('../games/guandan');
const go9 = require('../games/go9');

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
      this.open = false;
      this.listeners = {};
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
        for (const [k, v] of Object.entries(n.attrs)) {
          attrParts.push(k + '="' + v + '"');
        }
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
      if (k === 'open') this.open = true;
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
      if (k === 'open') this.open = false;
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
    closest(sel) {
      for (let p = this; p && p.nodeType === 1; p = p.parentNode) {
        if (p._matches(sel)) return p;
      }
      return null;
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
        else if (k === 'open') el.open = true;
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
  return { doc, El };
}

function createEnv({ lang = 'zh', width = 375, height = 812, reduced = true } = {}) {
  const { doc } = makeDom();
  const styles = {};
  const moves = [];
  const toasts = [];
  const listeners = {};
  let now = 1000;
  let nextRafId = 1;
  const rafQueue = [];

  const win = {
    document: doc,
    gameRenderers: new Map(),
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 1,
    __ACTIVE_LANG: lang,
    sessionStorage: { getItem: () => '0', setItem() {} },
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener(ev, fn) {
      if (!listeners[ev]) return;
      listeners[ev] = listeners[ev].filter((f) => f !== fn);
    },
    dispatchEvent(ev) {
      const list = listeners[ev.type] || [];
      list.forEach((fn) => fn(ev));
    },
    matchMedia: () => ({ matches: false }),
    boardFit: () => ({ w: 340, h: 480 }),
    injectStylesOnce(id, css) { styles[id] = css; },
    makeGameMove(data) { moves.push(plain(data)); },
    _players: [
      { index: 0, name: 'Alice', avatar: '🦊' },
      { index: 1, name: '<img src=x>', avatar: '🐼' },
      { index: 2, name: 'Carol', isBot: true },
      { index: 3, name: 'Dave', avatar: '🐸' },
    ],
    getPlayerName(i) {
      return (win._players && win._players[i] && win._players[i].name) || ('P' + (i + 1));
    },
    showToast(m) { toasts.push(m); },
    GNSfx: { play() {} },
    GNHaptics: { play() {} },
    Motion: {
      announce() {},
      urgentTick() {},
      reduced() { return reduced; },
    },
    performance: { now: () => now },
    Date: { now: () => now },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame(fn) {
      const id = nextRafId++;
      rafQueue.push({ id, fn });
      return id;
    },
    cancelAnimationFrame(id) {
      const i = rafQueue.findIndex((x) => x.id === id);
      if (i >= 0) rafQueue.splice(i, 1);
    },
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
  loadScript('public/js/ui/cards.js');
  loadScript('public/js/ui/card-table.js');

  return {
    win, doc, styles, moves, toasts, rafQueue,
    setNow(v) { now = v; },
    advanceNow(dt) { now += dt; },
    stepRaf() {
      const batch = rafQueue.splice(0, rafQueue.length);
      batch.forEach((item) => item.fn(now));
      return batch.length;
    },
    loadScript,
  };
}

function makeCanvasBox(doc) {
  const box = doc.createElement('div');
  const noop = () => {};
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    save: noop, restore: noop, translate: noop, scale: noop, setTransform: noop,
    clearRect: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    arcTo: noop, arc: noop, fill: noop, stroke: noop, setLineDash: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
  };
  const origCreate = doc.createElement.bind(doc);
  doc.createElement = function (tag) {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === 'canvas') {
      el.getContext = () => ctx;
      el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 340, height: 340 });
    }
    return el;
  };
  const origSetHtml = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'innerHTML').set;
  Object.defineProperty(box, 'innerHTML', {
    set(html) {
      origSetHtml.call(this, html);
      const cv = this.querySelector('#goCanvas');
      if (cv) {
        cv.getContext = () => ctx;
        cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: 340, height: 340 });
      }
    },
    get() {
      return Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'innerHTML').get.call(this);
    },
  });
  doc.body.appendChild(box);
  return box;
}

test('v27-tables2: modified JS parses cleanly and new zh/en keys match without apostrophes', () => {
  const files = [
    'public/js/ui/card-table.js',
    'public/js/renderers/paodekuai.js',
    'public/js/renderers/guandan.js',
    'public/js/renderers/go9.js',
    'public/js/lang/zh.js',
    'public/js/lang/en.js',
  ];
  for (const rel of files) {
    new vm.Script(fs.readFileSync(path.join(root, rel), 'utf8'), { filename: rel });
  }

  const loadLang = (f) => {
    const win = {};
    const ls = { getItem: () => null, setItem() {} };
    new Function('window', 'localStorage', fs.readFileSync(path.join(root, 'public/js/lang/' + f + '.js'), 'utf8'))(win, ls);
    return win.__LANG[f];
  };
  const zh = loadLang('zh');
  const en = loadLang('en');
  const keys = ['pdk_rule_must', 'pdk_rule_free', 'gd_team_a', 'gd_team_b', 'gd_waiting_ready'];
  for (const k of keys) {
    assert.ok(zh[k], 'zh missing ' + k);
    assert.ok(en[k], 'en missing ' + k);
    assert.equal(en[k].includes("'"), false, k + ' must not contain apostrophes');
    assert.equal((zh[k].match(/%s/g) || []).length, (en[k].match(/%s/g) || []).length, k + ' placeholder mismatch');
  }
});

test('paodekuai on CardTable: start, my turn, other turn, roundEnd, spectator, privacy & escaping', () => {
  const env = createEnv({ lang: 'zh', width: 375, height: 812 });
  env.loadScript('public/js/paodekuai-patterns.js');
  env.loadScript('public/js/renderers/paodekuai.js');
  const r = env.win.gameRenderers.get('paodekuai');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  r.init(box);

  const rootEl = box.querySelector('.ct');
  assert.ok(rootEl && rootEl.classList.contains('th-teal'));
  assert.equal(env.styles['pdk-styles'].includes('lb-'), false);
  assert.equal(env.styles['pdk-styles'].includes('transition: margin'), false);

  const s = pdk.createState();
  pdk.initGame(s, 3);
  const leader = s.currentPlayer;
  const other = (leader + 1) % 3;

  // 1. Opening / my turn
  const vLeader = pdk.playerView(s, leader);
  r.render(vLeader, box, leader, null);
  assert.equal(box.querySelectorAll('img').length, 0, 'must escape <img src=x>');
  assert.equal(rootEl.querySelectorAll('.ct-hand .pc-card').length, 16);
  assert.equal(rootEl.querySelectorAll('.ct-hand .ct-row').length, 2, '16 cards split into 2 rows on 375px portrait');
  assert.ok(rootEl.querySelectorAll('.ct-actions button').length >= 3);

  // Opponent hand card IDs must not appear in rendered HTML
  let renderedIds = new Set(box.querySelectorAll('[data-id]').map((el) => el.dataset.id));
  let html = box.innerHTML;
  for (let p = 0; p < 3; p++) {
    if (p === leader) continue;
    for (const c of s.hands[p]) {
      assert.equal(renderedIds.has(c.id), false, 'opponent card ' + c.id + ' rendered on my turn');
      assert.equal(html.includes('data-id="' + c.id + '"'), false, 'opponent card ' + c.id + ' leaked on my turn');
    }
  }

  // Hint & play work
  env.win._pdkHint();
  assert.ok(rootEl.querySelectorAll('.ct-hand .pc-card.is-selected').length >= 1);
  env.win._pdkPlay();
  assert.equal(env.moves.length, 1);
  assert.ok(Array.isArray(env.moves[0].cards) && env.moves[0].cards.length >= 1);

  // 2. Other player's turn (after leader plays 3s)
  assert.equal(pdk.handleMove({ cards: ['3s'] }, s, leader), null);
  const vOther = pdk.playerView(s, leader);
  r.render(vOther, box, leader, null);
  assert.equal(rootEl.querySelector('.ct-actions').children.length, 0, 'no action buttons on opponent turn');
  assert.ok(rootEl.querySelector('.ct-seat.is-active'), 'active opponent gets gold ring');
  renderedIds = new Set(box.querySelectorAll('[data-id]').map((el) => el.dataset.id));
  html = box.innerHTML;
  for (let p = 0; p < 3; p++) {
    if (p === leader) continue;
    for (const c of s.hands[p]) {
      assert.equal(renderedIds.has(c.id), false, 'opponent card ' + c.id + ' rendered on other turn');
      assert.equal(html.includes('data-id="' + c.id + '"'), false, 'opponent card ' + c.id + ' leaked on other turn');
    }
  }

  // 3. Round end
  const sEnd = pdk.createState();
  pdk.initGame(sEnd, 3);
  sEnd.hands = [[{ rank: '4', suit: 'd', id: '4d' }], [{ rank: '5', suit: 'h', id: '5h' }], [{ rank: '6', suit: 'c', id: '6c' }]];
  sEnd.firstCard = null;
  sEnd.currentPlayer = 0;
  assert.equal(pdk.handleMove({ cards: ['4d'] }, sEnd, 0), null);
  assert.equal(sEnd.phase, 'roundEnd');
  r.render(pdk.playerView(sEnd, 1), box, 1, null);
  assert.ok(rootEl.querySelector('.pdk-settle'), 'roundEnd renders settlement panel');
  assert.equal(rootEl.querySelectorAll('.ct-actions button').length, 1, 'roundEnd shows Next Round button');

  // 4. Spectator (-1 and undefined, missing _players)
  env.win._players = undefined;
  for (const spec of [-1, undefined]) {
    const vSpec = pdk.playerView(s, spec);
    r.render(vSpec, box, spec, vSpec.winner);
    assert.equal(rootEl.querySelector('.ct-hand').children.length, 0, 'spectator hand empty');
    assert.equal(rootEl.querySelector('.ct-actions').children.length, 0, 'spectator actions empty');
    const specIds = new Set(box.querySelectorAll('[data-id]').map((el) => el.dataset.id));
    const specHtml = box.innerHTML;
    for (let p = 0; p < 3; p++) {
      for (const c of s.hands[p]) {
        assert.equal(specIds.has(c.id), false, 'spectator rendered card ' + c.id);
        assert.equal(specHtml.includes('data-id="' + c.id + '"'), false, 'spectator leaked card ' + c.id);
      }
    }
  }
});

test('guandan on CardTable: start, my turn, other turn, returnTribute, roundEnd, spectator, privacy & escaping', () => {
  const env = createEnv({ lang: 'zh', width: 375, height: 812 });
  env.loadScript('public/js/guandan-patterns.js');
  env.loadScript('public/js/renderers/guandan.js');
  const r = env.win.gameRenderers.get('guandan');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  r.init(box);

  const rootEl = box.querySelector('.ct');
  assert.ok(rootEl && rootEl.classList.contains('th-cobalt'));
  assert.equal(env.styles['gd-styles'].includes('lb-'), false);
  assert.equal(env.styles['gd-styles'].includes('transition: margin'), false);

  const s = gd.createState();
  gd.initGame(s, 4);

  // 1. Opening / my turn (seat 0, 27 cards -> 3 rows on 375px portrait)
  const v0 = gd.playerView(s, 0);
  r.render(v0, box, 0, null);
  assert.equal(box.querySelectorAll('img').length, 0, 'must escape <img src=x>');
  assert.equal(rootEl.querySelectorAll('.ct-hand .pc-card').length, 27);
  assert.equal(rootEl.querySelectorAll('.ct-hand .ct-row').length, 3, '27 cards split into 3 rows on 375px portrait');
  const topSeat = rootEl.querySelector('.ct-seat.at-top');
  assert.ok(topSeat && topSeat.dataset.seat === '2', 'partner sits across at top');
  assert.ok(topSeat.textContent.includes('搭档'), 'partner badge has text');
  assert.ok(rootEl.querySelector('.ct-seat.at-left').textContent.includes('对方'), 'left opponent badge has text');
  assert.ok(rootEl.textContent.includes('打 2') && rootEl.textContent.includes('逢人配'), 'center shows level & wild');

  // Sort button toggles label
  env.win._gdToggleSort();
  assert.ok(rootEl.querySelector('.gd-sort-btn').textContent.includes('按点数'));

  // Opponent hand card IDs must not appear in rendered HTML
  let html = box.innerHTML;
  for (let p = 1; p < 4; p++) {
    for (const c of s.hands[p]) {
      assert.equal(html.includes(c.id), false, 'opponent card ' + c.id + ' leaked on my turn');
    }
  }

  // Hint & reset work
  env.win._gdHint();
  assert.ok(rootEl.querySelectorAll('.ct-hand .pc-card.is-selected').length >= 1);
  env.win._gdReset();
  assert.equal(rootEl.querySelectorAll('.ct-hand .pc-card.is-selected').length, 0);

  // 2. Other player's turn (view from seat 1 while seat 0 acts)
  const v1 = gd.playerView(s, 1);
  r.render(v1, box, 1, null);
  assert.ok(rootEl.querySelector('.ct-seat.is-active[data-seat="0"]'), 'active seat 0 has gold ring');
  assert.equal(rootEl.querySelectorAll('.ct-actions button').length, 1, 'only sort button on opponent turn');
  html = box.innerHTML;
  for (let p = 0; p < 4; p++) {
    if (p === 1) continue;
    for (const c of s.hands[p]) {
      assert.equal(html.includes(c.id), false, 'opponent card ' + c.id + ' leaked on other turn');
    }
  }

  // 3. Return tribute phase
  const sTrib = gd.createState();
  gd.initGame(sTrib, 4);
  sTrib.phase = 'returnTribute';
  sTrib.currentPlayer = 0;
  sTrib.hands[0] = [
    { rank: '4', suit: 's', id: '4s-1' },
    { rank: 'K', suit: 's', id: 'Ks-1' },
  ];
  sTrib.pendingTribute = [{ from: 3, to: 0, card: { rank: 'A', suit: 's', id: 'As-1' }, back: null }];
  r.render(gd.playerView(sTrib, 0), box, 0, null);
  assert.ok(rootEl.querySelector('.gd-tribute-box'), 'shows return tribute prompt');
  assert.ok(rootEl.querySelector('.ct-hand .pc-card.is-disabled[data-id="Ks-1"]'), 'card > 10 marked disabled');

  // 4. Round end
  r.render({
    phase: 'roundEnd',
    currentRound: 1,
    gdLength: 'A',
    levelRank: '2',
    teamLevelRanks: ['5', '2'],
    activeTeam: 0,
    hands: [[], [], [], []],
    seatPlays: [null, null, null, null],
    finishedOrder: [0, 2, 1, 3],
    continueReady: [false, false, false, false],
    roundEndDeadline: 5000,
    roundEndMsLeft: 4000,
    roundResult: { round: 1, winningTeam: 0, delta: 3, finishOrder: [0, 2, 1, 3] },
    winner: null,
  }, box, 0, null);
  assert.ok(rootEl.querySelector('.gd-settle'), 'roundEnd renders settlement panel');
  assert.equal(rootEl.querySelectorAll('.ct-actions button').length, 1, 'roundEnd shows Next Round button');

  // 5. Spectator (-1 and undefined, missing _players)
  env.win._players = undefined;
  for (const spec of [-1, undefined]) {
    const vSpec = gd.playerView(s, spec);
    r.render(vSpec, box, spec, vSpec.winner);
    assert.equal(rootEl.querySelector('.ct-hand').children.length, 0, 'spectator hand empty');
    assert.equal(rootEl.querySelector('.ct-actions').children.length, 0, 'spectator actions empty');
    assert.ok(rootEl.textContent.includes('蓝队') && rootEl.textContent.includes('红队'), 'spectator sees named team badges');
    const specHtml = box.innerHTML;
    for (let p = 0; p < 4; p++) {
      for (const c of s.hands[p]) {
        assert.equal(specHtml.includes(c.id), false, 'spectator leaked card ' + c.id);
      }
    }
  }
});

test('go9 animations: no anim on first render/scoring/reducedMotion, stops RAF after capture ends', () => {
  const env = createEnv({ lang: 'zh', reduced: false });
  env.loadScript('public/js/renderers/go9.js');
  const r = env.win.gameRenderers.get('go9');
  const box = makeCanvasBox(env.doc);
  r.init(box);

  // Setup: White at (0,0), Black at (0,1); Black plays (1,0) to capture (0,0)
  const s = go9.createState();
  go9.initGame(s, 2);
  s.board[0][0] = 2; // white
  s.board[0][1] = 1; // black
  s.moveHistory = [{ row: 0, col: 1, side: 0 }, { row: 0, col: 0, side: 1 }];
  s.currentPlayer = 0;

  // 1. First render must NOT start any animation
  r.render(plain(s), box, 0, null);
  assert.equal(env.rafQueue.length, 0, 'first render must not request animation frame');

  // 2. Capture move starts placement + capture animations and stops RAF once finished
  assert.equal(go9.handleMove({ row: 1, col: 0 }, s, 0), null);
  assert.equal(s.board[0][0], 0, 'white stone captured');
  r.render(plain(s), box, 0, null);
  assert.equal(env.rafQueue.length, 1, 'capture move schedules animation frame');

  env.advanceNow(100);
  env.stepRaf();
  assert.equal(env.rafQueue.length, 1, 'mid-animation keeps scheduling');

  env.advanceNow(120); // total 220ms > 200ms capture duration
  env.stepRaf();
  assert.equal(env.rafQueue.length, 0, 'stops requesting frames after capture animation finishes');

  // 3. Resize does not animate
  env.win.dispatchEvent({ type: 'resize' });
  env.stepRaf(); // the shared hand component asks for one frame of its own on resize
  assert.equal(env.rafQueue.length, 0, 'resize must not start animation');

  // 4. Scoring dead-mark removal does not animate as capture
  assert.equal(go9.handleMove({ pass: true }, s, 1), null);
  r.render(plain(s), box, 0, null);
  assert.equal(go9.handleMove({ pass: true }, s, 0), null);
  r.render(plain(s), box, 0, null);
  assert.equal(s.phase, 'scoring');
  assert.equal(go9.handleMove({ type: 'mark', row: 0, col: 1 }, s, 1), null);
  r.render(plain(s), box, 0, null);
  assert.equal(go9.handleMove({ type: 'accept' }, s, 0), null);
  r.render(plain(s), box, 0, null);
  assert.equal(go9.handleMove({ type: 'accept' }, s, 1), null);
  r.render(plain(s), box, 0, s.winner);
  assert.equal(env.rafQueue.length, 0, 'scoring dead-stone removal must not trigger capture animation');

  // 5. Reduced motion never animates
  const redEnv = createEnv({ lang: 'zh', reduced: true });
  redEnv.loadScript('public/js/renderers/go9.js');
  const redR = redEnv.win.gameRenderers.get('go9');
  const redBox = makeCanvasBox(redEnv.doc);
  redR.init(redBox);
  const sRed = go9.createState();
  go9.initGame(sRed, 2);
  redR.render(plain(sRed), redBox, 0, null);
  go9.handleMove({ row: 4, col: 4 }, sRed, 0);
  redR.render(plain(sRed), redBox, 0, null);
  assert.equal(redEnv.rafQueue.length, 0, 'reduced motion must not request animation frame');
});
