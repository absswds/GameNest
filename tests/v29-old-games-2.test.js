'use strict';
// Fixes for older games (v2.9 part 2): spectator view in sanguo, ServerClock countdowns,
// swipeSelect listener cleanup, accessibility (cards, buttons, canvases), and pre-init playerView.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// ---- 1. playerView msLeft (sanguo, werewolf, undercover) ----
test('sanguo/werewolf/undercover playerView exposes msLeft before initGame, with deadline, and without deadline', () => {
  const sg = require('../games/sanguo');
  const ww = require('../games/werewolf');
  const uc = require('../games/undercover');

  // Before initGame
  for (const mod of [sg, ww, uc]) {
    const raw = mod.createState();
    const view = mod.playerView(raw, 0);
    assert.equal(view.msLeft, 0, mod.name + ' before initGame');
    assert.equal('msLeft' in raw, false, mod.name + ' does not mutate source state');
  }

  // Active deadline
  const sgState = sg.createState();
  sg.initGame(sgState, 4);
  sgState.ask = { seq: 1, to: 0, type: 'play', deadline: Date.now() + 12000 };
  const sgView = sg.playerView(sgState, 0);
  assert.ok(sgView.msLeft > 10000 && sgView.msLeft <= 12500, 'sanguo active msLeft: ' + sgView.msLeft);
  assert.equal(sgView.ask.deadline, sgState.ask.deadline, 'sanguo preserves ask.deadline');
  assert.equal('msLeft' in sgState, false, 'sanguo does not mutate source state');

  const wwState = ww.createState();
  ww.initGame(wwState, 6);
  wwState.deadline = Date.now() + 20000;
  const wwView = ww.playerView(wwState, 0);
  assert.ok(wwView.msLeft > 18000 && wwView.msLeft <= 20500, 'werewolf active msLeft: ' + wwView.msLeft);
  assert.equal(wwView.deadline, wwState.deadline, 'werewolf preserves deadline');
  assert.equal('msLeft' in wwState, false, 'werewolf does not mutate source state');

  const ucState = uc.createState();
  uc.initGame(ucState, 4);
  ucState.phaseEndsAt = Date.now() + 15000;
  const ucView = uc.playerView(ucState, 0);
  assert.ok(ucView.msLeft > 13000 && ucView.msLeft <= 15500, 'undercover active msLeft: ' + ucView.msLeft);
  assert.equal(ucView.phaseEndsAt, ucState.phaseEndsAt, 'undercover preserves phaseEndsAt');
  assert.equal('msLeft' in ucState, false, 'undercover does not mutate source state');

  // No deadline / expired / game over -> msLeft === 0
  sgState.ask = null;
  assert.equal(sg.playerView(sgState, 0).msLeft, 0);
  sgState.ask = { seq: 2, to: 0, type: 'play', deadline: Date.now() - 4000 };
  assert.equal(sg.playerView(sgState, 0).msLeft, 0);
  sgState.ask = { seq: 3, to: 0, type: 'play', deadline: Date.now() + 10000 };
  sgState.winner = -2;
  assert.equal(sg.playerView(sgState, 0).msLeft, 0);

  wwState.deadline = 0;
  assert.equal(ww.playerView(wwState, 0).msLeft, 0);
  wwState.deadline = Date.now() - 4000;
  assert.equal(ww.playerView(wwState, 0).msLeft, 0);
  wwState.deadline = Date.now() + 10000;
  wwState.winner = -3;
  assert.equal(ww.playerView(wwState, 0).msLeft, 0);

  ucState.phaseEndsAt = 0;
  assert.equal(uc.playerView(ucState, 0).msLeft, 0);
  ucState.phaseEndsAt = Date.now() - 4000;
  assert.equal(uc.playerView(ucState, 0).msLeft, 0);
  ucState.phaseEndsAt = Date.now() + 10000;
  ucState.winner = -2;
  assert.equal(uc.playerView(ucState, 0).msLeft, 0);
});

// ---- 2. reversi / connect4 pre-init playerView ----
test('reversi and connect4 playerView do not throw before initGame and keep their view shape', () => {
  for (const mod of [require('../games/reversi'), require('../games/connect4')]) {
    const pre = mod.createState();
    const preView = mod.playerView(pre, 0);
    assert.equal(preView.board, null);
    assert.deepEqual(preView.legalMoves, []);

    const post = mod.createState();
    mod.initGame(post, 2);
    const postView = mod.playerView(post, 0);
    assert.deepEqual(Object.keys(preView).sort(), Object.keys(postView).sort(), mod.name + ' keys match');
    assert.ok(postView.legalMoves.length > 0, mod.name + ' has legal moves after initGame');
  }
});

// ---- 3. swipeSelect listener cleanup ----
test('CardUI.swipeSelect cleans disconnected hands and does not leak window listeners across 5 replacements', () => {
  const winListeners = {};
  const docListeners = {};
  const win = {
    addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
    removeEventListener(t, fn) {
      if (winListeners[t]) winListeners[t] = winListeners[t].filter((f) => f !== fn);
    },
    requestAnimationFrame() { return 0; },
  };
  const doc = {
    documentElement: {},
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
    querySelectorAll: () => [],
  };
  const sandbox = { window: win, document: doc, self: null, setTimeout, clearTimeout };
  sandbox.self = sandbox;
  vm.runInNewContext(require('./util-source'), sandbox);
  vm.runInNewContext(read('public/js/ui/cards.js'), sandbox, { filename: 'public/js/ui/cards.js' });
  const CardUI = sandbox.CardUI;

  const makeHand = () => ({
    isConnected: true,
    style: {},
    attrs: {},
    listeners: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener(t, fn) {
      if (this.listeners[t]) this.listeners[t] = this.listeners[t].filter((f) => f !== fn);
    },
    querySelectorAll: () => [],
    contains: () => false,
  });
  const winPtrCount = () => ['pointermove', 'pointerup', 'pointercancel']
    .reduce((n, k) => n + (winListeners[k] ? winListeners[k].length : 0), 0);

  let cur = makeHand();
  CardUI.swipeSelect(cur, {});
  const baseline = winPtrCount();
  assert.equal(baseline, 3);

  for (let i = 0; i < 5; i++) {
    cur.isConnected = false;
    const next = makeHand();
    CardUI.swipeSelect(next, {});
    assert.equal(winPtrCount(), baseline, 'after replacement #' + (i + 1));
    assert.equal((cur.listeners.pointerdown || []).length, 0, 'old hand pointerdown removed');
    assert.equal((cur.listeners.click || []).length, 0, 'old hand click removed');
    cur = next;
  }

  // Two simultaneously connected hands must NOT clear each other
  const second = makeHand();
  CardUI.swipeSelect(second, {});
  assert.equal(winPtrCount(), 6);
  assert.equal((cur.listeners.pointerdown || []).length, 1);
  assert.equal((second.listeners.pointerdown || []).length, 1);

  // Disconnecting one removes only that one on next bind
  cur.isConnected = false;
  const third = makeHand();
  CardUI.swipeSelect(third, {});
  assert.equal(winPtrCount(), 6);
  assert.equal((cur.listeners.pointerdown || []).length, 0);
  assert.equal((second.listeners.pointerdown || []).length, 1);
  assert.equal((third.listeners.pointerdown || []).length, 1);
});

// ---- Minimal DOM harness for renderer & CardTable checks ----
function makeDomEnv({ lang = 'zh', skewMs = 0 } = {}) {
  const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);
  class TextNode {
    constructor(t) { this.nodeType = 3; this.textContent = t; this.parentNode = null; }
  }
  class ClassList {
    constructor(el) { this.el = el; this.set = new Set(); }
    _sync(v) { this.set = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
    add(...xs) { xs.forEach((x) => this.set.add(x)); }
    remove(...xs) { xs.forEach((x) => this.set.delete(x)); }
    toggle(x, f) { const on = f === undefined ? !this.set.has(x) : !!f; on ? this.set.add(x) : this.set.delete(x); return on; }
    contains(x) { return this.set.has(x); }
  }
  class El {
    constructor(doc, tag) {
      this.ownerDocument = doc;
      this.nodeType = 1;
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.classList = new ClassList(this);
      this.style = { setProperty() {}, removeProperty() {} };
      this._id = '';
      this.disabled = false;
      this.clientWidth = 400;
      this.clientHeight = 600;
      this.offsetWidth = 60;
      this.offsetHeight = 30;
      this.offsetTop = 0;
      this.scrollWidth = 400;
      this.scrollHeight = 400;
      this.scrollTop = 0;
    }
    get parentElement() { return this.parentNode; }
    get id() { return this._id; }
    set id(v) { this._id = String(v); this.attrs.id = this._id; }
    get className() { return Array.from(this.classList.set).join(' '); }
    set className(v) { this.classList._sync(v); this.attrs.class = this.className; }
    get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
    get firstChild() { return this.children[0] || null; }
    get isConnected() {
      for (let p = this; p; p = p.parentNode) if (p === this.ownerDocument.body) return true;
      return false;
    }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = [new TextNode(String(v))]; }
    get innerHTML() {
      return this.childNodes.map((c) => c.nodeType === 3 ? c.textContent : c.outerHTML).join('');
    }
    get outerHTML() {
      const t = this.tagName.toLowerCase();
      return `<${t}>${this.innerHTML}</${t}>`;
    }
    set innerHTML(html) {
      this.childNodes = [];
      parseInto(this, String(html || ''));
    }
    set outerHTML(html) {
      if (!this.parentNode) return;
      const tmp = new El(this.ownerDocument, 'div');
      parseInto(tmp, String(html || ''));
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx < 0) return;
      const kids = tmp.childNodes.slice();
      kids.forEach((k) => { k.parentNode = this.parentNode; });
      this.parentNode.childNodes.splice(idx, 1, ...kids);
      this.parentNode = null;
    }
    appendChild(n) {
      if (n.parentNode) n.parentNode.childNodes = n.parentNode.childNodes.filter((c) => c !== n);
      n.parentNode = this;
      this.childNodes.push(n);
      return n;
    }
    contains(n) {
      for (let p = n; p; p = p.parentNode) if (p === this) return true;
      return false;
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') this._id = String(v);
      if (k === 'class') this.classList._sync(v);
    }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
    removeEventListener(type, fn) {
      if (this.listeners[type]) this.listeners[type] = this.listeners[type].filter((f) => f !== fn);
    }
    click() {
      if (this.disabled) return;
      const ev = { type: 'click', target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} };
      for (let cur = this; cur; cur = cur.parentNode) {
        if (cur.disabled) break;
        ev.currentTarget = cur;
        if (typeof cur.onclick === 'function') cur.onclick(ev);
        (cur.listeners.click || []).slice().forEach((fn) => fn.call(cur, ev));
      }
    }
    dispatch(type, props = {}) {
      const ev = Object.assign({ type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} }, props);
      for (let cur = this; cur; cur = cur.parentNode) {
        ev.currentTarget = cur;
        (cur.listeners[type] || []).slice().forEach((fn) => fn.call(cur, ev));
      }
    }
    closest(sel) {
      for (let p = this; p && p.nodeType === 1; p = p.parentNode) if (p._matches(sel)) return p;
      return null;
    }
    _matches(sel) {
      const parts = String(sel).match(/(?:#[^.#[\]:,\s]+|\.[^.#[\]:,\s]+|\[[^\]]+\]|[a-zA-Z0-9-]+|\*)/g);
      if (!parts || parts.join('') !== sel) return false;
      return parts.every((part) => {
        if (part === '*') return true;
        if (part.startsWith('#')) return this._id === part.slice(1);
        if (part.startsWith('.')) return this.classList.contains(part.slice(1));
        const am = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(part);
        if (am) {
          const val = this.getAttribute(am[1]);
          return am[2] !== undefined ? val === am[2] : val !== null;
        }
        return this.tagName === part.toUpperCase();
      });
    }
    querySelectorAll(sel) {
      const out = [];
      const sels = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      const matchSel = (el, s) => {
        if (s.includes('>')) {
          const [p, c] = s.split('>').map((x) => x.trim());
          return el._matches(c) && el.parentNode && el.parentNode.nodeType === 1 && el.parentNode._matches(p);
        }
        const toks = s.split(/\s+/).filter(Boolean);
        if (toks.length === 1) return el._matches(toks[0]);
        if (!el._matches(toks[toks.length - 1])) return false;
        let idx = toks.length - 2;
        for (let p = el.parentNode; p && p.nodeType === 1 && idx >= 0; p = p.parentNode) {
          if (p._matches(toks[idx])) idx--;
        }
        return idx < 0;
      };
      (function walk(node) {
        node.children.forEach((c) => {
          if (sels.some((s) => matchSel(c, s))) out.push(c);
          walk(c);
        });
      })(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 350, bottom: 600, width: 350, height: 600 }; }
    getClientRects() { return [{}]; }
    scrollIntoView() {}
    getContext() { return new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } }); }
  }
  function parseInto(rootEl, html) {
    const doc = rootEl.ownerDocument;
    const stack = [rootEl];
    const re = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
    let m;
    while ((m = re.exec(html))) {
      const top = stack[stack.length - 1];
      if (m[4] !== undefined) { top.appendChild(new TextNode(m[4])); continue; }
      if (m[1]) { stack.pop(); continue; }
      const tag = m[2].toLowerCase();
      const el = new El(doc, tag);
      const attrsStr = m[3] || '';
      const attrRe = /([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g;
      let am;
      while ((am = attrRe.exec(attrsStr))) {
        const k = am[1], v = am[2] !== undefined ? am[2] : '';
        if (k === 'id') el.id = v;
        else if (k === 'class') el.className = v;
        else if (k === 'disabled') el.disabled = true;
        else if (k === 'onclick' && doc._runInline) { el.attrs[k] = v; el.onclick = () => doc._runInline(v); }
        else {
          el.attrs[k] = v;
          if (k.startsWith('data-')) el.dataset[k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = v;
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
  };
  doc.body = new El(doc, 'body');
  doc.head = new El(doc, 'head');
  doc.documentElement = doc.body;

  let now = 1000;
  const win = {
    document: doc,
    navigator: { userAgent: 'node-test', maxTouchPoints: 5 },
    gameRenderers: new Map(),
    innerWidth: 375,
    innerHeight: 812,
    __ACTIVE_LANG: lang,
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => '0', setItem() {} },
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0', paddingTop: '0', paddingBottom: '0', transform: 'none' }),
    injectStylesOnce() {},
    boardFit() { return { w: 350, h: 640 }; },
    makeGameMove() {},
    _players: [0, 1, 2, 3, 4, 5].map((i) => ({ index: i, name: 'P' + i })),
    getPlayerName: (i) => 'P' + i,
    performance: { now: () => now },
    Date: { now: () => Date.now() + skewMs },
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    addEventListener() {},
    removeEventListener() {},
  };
  win.window = win;
  doc._runInline = (code) => vm.runInContext(code, ctx);
  const ctx = vm.createContext(win);
  const load = (rel) => vm.runInContext(read(rel), ctx, { filename: rel });
  load('public/js/util.js');
  load('public/js/lang/zh.js');
  load('public/js/lang/en.js');
  win.__ACTIVE_LANG = lang;
  load('public/js/lang/catalog-zh.js');
  load('public/js/lang/catalog-en.js');
  load('public/js/game-catalog.js');
  load('public/js/ui/clock.js');
  const box = doc.createElement('div');
  doc.body.appendChild(box);
  return { win, doc, box, load, advanceNow: (ms) => { now += ms; } };
}

// ---- 4. ServerClock immunity to skewed device clock in sanguo, werewolf, undercover ----
test('sanguo, werewolf, undercover countdowns ignore skewed Date.now() when ServerClock is present', () => {
  for (const spec of [
    {
      name: 'sanguo',
      file: 'public/js/renderers/sanguo.js',
      state: () => {
        const sg = require('../games/sanguo');
        const s = sg.createState();
        sg.initGame(s, 4);
        s.ask = { seq: 1, to: 1, type: 'play', deadline: 1 };
        const v = sg.playerView(s, 0);
        v.msLeft = 18000;
        return v;
      },
      readClock: (doc) => doc.getElementById('sgSec').textContent,
    },
    {
      name: 'werewolf',
      file: 'public/js/renderers/werewolf.js',
      state: () => {
        const ww = require('../games/werewolf');
        const s = ww.createState();
        ww.initGame(s, 6);
        s.deadline = 1;
        const v = ww.playerView(s, 0);
        v.msLeft = 18000;
        return v;
      },
      readClock: (doc) => doc.getElementById('wwTimerTxt').textContent,
    },
    {
      name: 'undercover',
      file: 'public/js/renderers/undercover.js',
      state: () => {
        const uc = require('../games/undercover');
        const s = uc.createState();
        uc.initGame(s, 4);
        s.phaseEndsAt = 1;
        const v = uc.playerView(s, 0);
        v.msLeft = 18000;
        return v;
      },
      readClock: (doc) => doc.getElementById('ucTimer').textContent,
    },
  ]) {
    // Device clock skewed 1 hour into the future, deadline in the past
    const env = makeDomEnv({ skewMs: 3600 * 1000 });
    env.load(spec.file);
    const r = env.win.gameRenderers.get(spec.name);
    r.init(env.box);
    r.render(spec.state(), env.box, 0);
    assert.equal(spec.readClock(env.doc), '18s', spec.name + ' uses msLeft, not Date.now()');
  }
});

// ---- 5. Sanguo spectator view ----
test('sanguo renders table for spectator (-1) with watching banner and no hand, skills, or buttons', () => {
  const sg = require('../games/sanguo');
  const s = sg.createState();
  sg.initGame(s, 4);
  s.ask = { seq: 1, to: 0, type: 'play', deadline: Date.now() + 20000 };
  const view = sg.playerView(s, -1);

  for (const lang of ['zh', 'en']) {
    const env = makeDomEnv({ lang });
    env.load('public/js/renderers/sanguo.js');
    const r = env.win.gameRenderers.get('sanguo');
    r.init(env.box);
    r.render(view, env.box, -1);

    const hint = env.box.querySelector('[data-r="hint"]').textContent;
    assert.ok(hint.includes(lang === 'zh' ? '观战中' : 'Spectating'), 'hint shows watching: ' + hint);
    assert.equal(env.box.querySelectorAll('.sg-seat').length, 4, 'all 4 seats rendered');
    assert.equal(env.box.querySelectorAll('.sg-hand .sg-card').length, 0, 'no hand cards shown');
    assert.equal(env.box.querySelectorAll('.sg-skills .sg-skill').length, 0, 'no skill buttons shown');
    assert.equal(env.box.querySelectorAll('.sg-btns button').length, 0, 'no play buttons shown');
  }

  // Also tolerates non-array hand shape on seat 0
  const weird = JSON.parse(JSON.stringify(view));
  weird.players[0].hand = null;
  const envWeird = makeDomEnv({ lang: 'zh' });
  envWeird.load('public/js/renderers/sanguo.js');
  const rWeird = envWeird.win.gameRenderers.get('sanguo');
  rWeird.init(envWeird.box);
  rWeird.render(weird, envWeird.box, -1);
  assert.equal(envWeird.box.querySelectorAll('.sg-seat').length, 4);
});

// ---- 6. BigTwo / CardTable keyboard accessibility ----
test('CardTable hand adds button role, tabindex, aria-label, aria-pressed, and Enter/Space toggle for bigtwo', () => {
  const env = makeDomEnv({ lang: 'zh' });
  env.load('public/js/ui/cards.js');
  env.load('public/js/ui/card-table.js');
  env.load('public/js/renderers/bigtwo.js');
  const bt = env.win.gameRenderers.get('bigtwo');
  bt.init(env.box);
  const state = {
    hands: [
      [{ id: '3s', rank: '3', suit: 's' }, { id: 'Ah', rank: 'A', suit: 'h' }],
      [null, null],
      [null, null],
      [null, null],
    ],
    currentPlayer: 0,
    lastPlay: null,
    lastPlayPlayer: -1,
    passed: [false, false, false, false],
    winner: null,
    roundNumber: 1,
  };
  bt.render(state, env.box, 0, null);

  const cards = env.box.querySelectorAll('.ct-hand .pc-selectable');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].getAttribute('role'), 'button');
  assert.equal(cards[0].getAttribute('tabindex'), '0');
  assert.equal(cards[0].getAttribute('aria-pressed'), 'false');
  assert.equal(cards[0].getAttribute('aria-label'), '黑桃3');
  assert.equal(cards[1].getAttribute('aria-label'), '红桃A');

  cards[0].dispatch('keydown', { key: 'Enter' });
  assert.equal(cards[0].classList.contains('is-selected'), true);
  assert.equal(cards[0].getAttribute('aria-pressed'), 'true');

  cards[0].dispatch('keydown', { key: ' ' });
  assert.equal(cards[0].classList.contains('is-selected'), false);
  assert.equal(cards[0].getAttribute('aria-pressed'), 'false');
});

// ---- 7. Canvas role="img" and aria-label on the 11 board/table renderers ----

// ---- 8. Language files & syntax checks ----
