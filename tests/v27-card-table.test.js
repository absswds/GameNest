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
      return this.childNodes.map((n) => (n.nodeType === 3 ? n.textContent : `<${n.tagName.toLowerCase()}>${n.innerHTML}</${n.tagName.toLowerCase()}>`)).join('');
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

function createEnv({ lang = 'zh', width = 375, height = 812 } = {}) {
  const { doc } = makeDom();
  const styles = {};
  const moves = [];
  const sheets = [];
  const win = {
    document: doc,
    gameRenderers: new Map(),
    innerWidth: width,
    innerHeight: height,
    __ACTIVE_LANG: lang,
    sessionStorage: { getItem: () => '0', setItem() {} },
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false }),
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
    showToast() {},
    Motion: {
      announce() {},
      showDrawn() {},
      refreshGlow() {},
      hideModal(el, cb) { if (cb) cb(); },
      handTracker() { return { reset() {}, diff() { return []; } }; },
      reduced() { return true; },
    },
    GNUI: {
      sheet(opts) {
        const s = {
          opts, openFlag: false, el: doc.createElement('div'),
          setContent() {}, open() { this.openFlag = true; }, close() { this.openFlag = false; }, isOpen() { return this.openFlag; },
        };
        s.el.innerHTML = '<h2 class="ui-sheet-title"></h2>';
        sheets.push(s);
        return s;
      },
    },
    performance: { now: () => 1000 },
    Date: { now: () => 1000 },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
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
  loadScript('public/js/ui/confirm-tap.js');
  loadScript('public/js/ui/cards.js');
  loadScript('public/js/ui/card-table.js');

  return { win, doc, styles, moves, sheets, loadScript };
}

test('all modified JS files parse cleanly and new lang keys match between zh and en', () => {
  const files = [
    'public/js/ui/card-table.js',
    'public/js/renderers/hearts.js',
    'public/js/renderers/oldmaid.js',
    'public/js/renderers/liarsbar.js',
    'public/js/renderers/davinci.js',
    'public/js/renderers/exploding-kittens.js',
    'public/js/renderers/uno.js',
    'public/js/lang/zh.js',
    'public/js/lang/en.js',
  ];
  for (const rel of files) {
    new vm.Script(fs.readFileSync(path.join(root, rel), 'utf8'), { filename: rel });
  }

  const load = (f) => {
    const win = {};
    const ls = { getItem: () => null, setItem() {} };
    new Function('window', 'localStorage', fs.readFileSync(path.join(root, 'public/js/lang/' + f + '.js'), 'utf8'))(win, ls);
    return win.__LANG[f];
  };
  const zh = load('zh');
  const en = load('en');
  const keys = [
    'ht_my_score',
    'om_log_all',
    'om_pick_tag',
    'om_loser_tag',
    'lb_my_shots',
    'dv_player_wins',
    'uno_dir_cw',
    'uno_dir_ccw',
    'uno_you_win',
    'uno_player_wins',
  ];
  for (const k of keys) {
    assert.ok(zh[k], 'zh missing ' + k);
    assert.ok(en[k], 'en missing ' + k);
    assert.equal(en[k].includes("'"), false, k + ' must not contain apostrophes');
    assert.equal((zh[k].match(/%s/g) || []).length, (en[k].match(/%s/g) || []).length, k + ' placeholder mismatch');
  }
});

test('CardTable.order returns clockwise opponent order for players and spectators', () => {
  const env = createEnv();
  const CT = env.win.CardTable;
  assert.deepEqual(plain(CT.order(4, 0)), [1, 2, 3]);
  assert.deepEqual(plain(CT.order(4, 2)), [3, 0, 1]);
  assert.deepEqual(plain(CT.order(3, -1)), [0, 1, 2]);
  assert.deepEqual(plain(CT.order(4, undefined)), [0, 1, 2, 3]);
});

test('CardTable.hand skips DOM rebuild on identical hand, swaps only changed card, rebuilds when count changes', () => {
  const env = createEnv();
  const CT = env.win.CardTable;
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  const t = CT.mount(box, { theme: 'green' });

  const cards = [
    { id: '2c', rank: '2', suit: 'c' },
    { id: '5d', rank: '5', suit: 'd' },
    { id: 'Ah', rank: 'A', suit: 'h' },
  ];

  // Initial render
  CT.hand(t, cards, { cardOpts: () => ({ selected: false }) });
  const row0 = t.handEl.querySelector('.ct-row');
  const els0 = t.handEl.querySelectorAll('.ct-row > *');
  assert.equal(els0.length, 3);

  // Same hand again -> no DOM nodes replaced
  CT.hand(t, cards, { cardOpts: () => ({ selected: false }) });
  assert.equal(t.handEl.querySelector('.ct-row'), row0);
  const els1 = t.handEl.querySelectorAll('.ct-row > *');
  assert.equal(els1[0], els0[0]);
  assert.equal(els1[1], els0[1]);
  assert.equal(els1[2], els0[2]);

  // Select one card -> row kept, only that card replaced
  CT.hand(t, cards, { cardOpts: (c) => ({ selected: c.id === '5d' }) });
  assert.equal(t.handEl.querySelector('.ct-row'), row0);
  const els2 = t.handEl.querySelectorAll('.ct-row > *');
  assert.equal(els2[0], els0[0]);
  assert.notEqual(els2[1], els0[1]);
  assert.equal(els2[2], els0[2]);
  assert.ok(els2[1].classList.contains('is-selected'));

  // Remove one card -> row rebuilt
  CT.hand(t, [cards[0], cards[2]], { cardOpts: () => ({ selected: false }) });
  const row3 = t.handEl.querySelector('.ct-row');
  assert.notEqual(row3, row0);
  assert.equal(t.handEl.querySelectorAll('.ct-row > *').length, 2);
});

const GAMES = [
  { id: 'hearts', file: 'public/js/renderers/hearts.js', theme: 'th-wine' },
  { id: 'oldmaid', file: 'public/js/renderers/oldmaid.js', theme: 'th-plum' },
  { id: 'liarsbar', file: 'public/js/renderers/liarsbar.js', theme: 'th-wood' },
  { id: 'davinci', file: 'public/js/renderers/davinci.js', theme: 'th-slate' },
  { id: 'exploding-kittens', file: 'public/js/renderers/exploding-kittens.js', theme: 'th-navy' },
  { id: 'uno', file: 'public/js/renderers/uno.js', theme: 'th-green' },
];

for (const g of GAMES) {
  test(`${g.id}: renders real playerView for player and spectator without error and escapes player names`, () => {
    const env = createEnv();
    env.loadScript(g.file);
    const mod = require('../games/' + g.id);
    const state = mod.createState();
    mod.initGame(state, 4);

    const renderer = env.win.gameRenderers.get(g.id);
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    renderer.init(box);

    const root = box.querySelector('.ct');
    assert.ok(root, `${g.id} should mount .ct`);
    assert.ok(root.classList.contains(g.theme), `${g.id} should apply ${g.theme}`);

    // Render as seat 0 and re-render identical state
    const view0 = mod.playerView(state, 0);
    renderer.render(view0, box, 0, view0.winner);
    renderer.render(view0, box, 0, view0.winner);
    assert.equal(box.querySelectorAll('img').length, 0, `${g.id} must escape <img src=x> for player`);

    // Render as spectator (-1 and undefined, with _players missing)
    env.win._players = undefined;
    for (const specIdx of [-1, undefined]) {
      const specView = mod.playerView(state, specIdx);
      renderer.render(specView, box, specIdx, specView.winner);
      assert.equal(box.querySelectorAll('img').length, 0, `${g.id} must escape <img src=x> for spectator`);
      assert.equal(root.querySelector('.ct-hand').children.length, 0, `${g.id} spectator hand must be empty`);
      assert.equal(root.querySelector('.ct-actions').children.length, 0, `${g.id} spectator actions must be empty`);
    }
  });
}

test('game-specific CardTable layouts: hearts trick cross, oldmaid draw, davinci target pick, ek center place, uno ring', () => {
  // 1. Hearts trick cross places self at bottom, next clockwise at left, across at top, prev at right
  {
    const env = createEnv();
    env.loadScript('public/js/renderers/hearts.js');
    const r = env.win.gameRenderers.get('hearts');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    r.init(box);
    r.render({
      phase: 'playing',
      round: 1,
      trickCount: 1,
      currentPlayer: 3,
      heartsBroken: false,
      scores: [10, 20, 30, 40],
      roundScores: [1, 2, 3, 4],
      handSizes: [12, 12, 12, 13],
      currentTrick: [
        { player: 0, card: { id: '2c', rank: '2', suit: 'c' } },
        { player: 1, card: { id: '5c', rank: '5', suit: 'c' } },
        { player: 2, card: { id: '9c', rank: '9', suit: 'c' } },
      ],
      myHand: [{ id: 'Ad', rank: 'A', suit: 'd' }],
    }, box, 0, null);
    assert.ok(box.querySelector('.ht-trick-slot.bottom'));
    assert.ok(box.querySelector('.ht-trick-slot.left'));
    assert.ok(box.querySelector('.ht-trick-slot.top'));
    assert.equal(box.querySelector('.ht-trick-slot.right'), null);
    assert.equal(box.querySelector('.ht-trick-empty'), null);
  }

  // 2. Old Maid renders opponent card backs & collapsible details log, clicking opponent card submits drawFrom/cardIndex
  {
    const env = createEnv();
    env.loadScript('public/js/renderers/oldmaid.js');
    const r = env.win.gameRenderers.get('oldmaid');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    r.init(box);
    r.render({
      hands: [[{ id: 'As', rank: 'A', suit: 's' }, { id: 'J1', rank: '👻', suit: '' }], [null, null], [null]],
      currentPlayer: 0,
      loser: null,
      messages: [
        { kind: 'open_pair', player: 0, rank: 'K' },
        { kind: 'draw', player: 1, from: 2 },
      ],
    }, box, 0, null);
    assert.ok(box.querySelector('.pc-ghost'), 'joker uses pc-ghost style');
    assert.ok(box.querySelector('details.om-log-details'), 'full log inside details');
    const oppCards = box.querySelectorAll('.om-opp-card');
    assert.equal(oppCards.length, 2);
    oppCards[1].click();
    assert.deepEqual(plain(env.moves), [{ drawFrom: 1, cardIndex: 1 }]);
  }

  // 3. DaVinci renders opponent tiles in seatsEl and guessing selects target
  {
    const env = createEnv();
    env.loadScript('public/js/renderers/davinci.js');
    const r = env.win.gameRenderers.get('davinci');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    r.init(box);
    r.render({
      phase: 'guess',
      currentPlayer: 0,
      winner: null,
      eliminated: [false, false],
      tiles: [
        [{ color: 'black', num: 3, id: 'b3' }],
        [{ color: 'white', num: null, numRevealed: false }, { color: 'black', num: 7, id: 'b7', numRevealed: true }],
      ],
      numRevealed: [[false], [false, true]],
      drawnTile: { color: 'white', num: 5, id: 'w5' },
    }, box, 0, null);
    assert.equal(box.querySelector('#dvGuessBtn').disabled, true);
    const pickable = box.querySelectorAll('.dv-tile-pick');
    assert.equal(pickable.length, 1);
    pickable[0].click();
    assert.equal(box.querySelector('#dvGuessBtn').disabled, false);
    box.querySelector('#dvGuessBtn').click();
    assert.deepEqual(plain(env.moves), [{ targetPlayer: 1, tileIndex: 0, guessNum: 0, continueGuess: true }]);
  }

  // 4. Exploding Kittens renders place picker inside .ct-center
  {
    const env = createEnv();
    env.loadScript('public/js/renderers/exploding-kittens.js');
    const r = env.win.gameRenderers.get('exploding-kittens');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    r.init(box);
    r.render({
      phase: 'place',
      currentPlayer: 0,
      winner: null,
      alive: [true, true],
      extraTurns: [0, 0],
      deck: [null, null, null],
      discard: [],
      hands: [[{ id: 'skip-0', type: 'skip' }], [null]],
    }, box, 0, null);
    const picker = box.querySelector('.ct-center #ekPlacePicker');
    assert.ok(picker);
    picker.querySelector('[data-pos="0"]').click();
    assert.deepEqual(plain(env.moves), [{ position: 0 }]);
  }

  // 5. LiarsBar renders face-down card backs on table and 6 shot dots on opponent seat
  {
    const env = createEnv();
    env.loadScript('public/js/renderers/liarsbar.js');
    const r = env.win.gameRenderers.get('liarsbar');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    r.init(box);
    r.render({
      phase: 'playing',
      currentPlayer: 0,
      themeRank: 'Q',
      alive: [true, true],
      firedShots: [1, 2],
      hands: [[{ id: 'Qs', rank: 'Q', suit: 's' }], [null, null]],
      pileCards: [null, null],
      pileClaims: [{ playerIndex: 1, count: 2, claimedRank: 'Q' }],
      lastClaimant: 1,
    }, box, 0, null);
    assert.equal(box.querySelectorAll('.lb-pile-backs .pc-back').length, 2);
    assert.equal(box.querySelectorAll('.ct-seat .lb-dot.is-fired').length, 2);
  }

  // 6. UNO renders color ring and red low-count badge when opponent has 1 card
  {
    const env = createEnv();
    env.loadScript('public/js/renderers/uno.js');
    const r = env.win.gameRenderers.get('uno');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    r.init(box);
    r.render({
      hands: [[{ id: 'red-3', color: 'red', value: '3' }, { id: 'blue-4', color: 'blue', value: '4' }], [null]],
      discard: [{ id: 'red-5', color: 'red', value: '5' }],
      deck: [null, null],
      currentColor: 'red',
      currentPlayer: 0,
      direction: -1,
      drawStack: 0,
      unoCalled: [true, false],
      winner: null,
    }, box, 0, null);
    assert.ok(box.querySelector('.uno-color-ring'));
    assert.ok(box.querySelector('.ct-seat .ct-count.is-low'));
  }
});

test('a hand that is dealt again because the phone was turned can still be tapped', () => {
  const games = {
    uno: { hands: [[], [null]], discard: [{ id: 'top', color: 'red', value: '5' }], deck: [null], currentColor: 'red', currentPlayer: 0, direction: 1, drawStack: 0, unoCalled: [true, true], winner: null },
    'exploding-kittens': { hands: [[], [null]], alive: [true, true], phase: 'play', currentPlayer: 0, deck: [null], discard: [], winner: null },
  };
  for (const [id, state] of Object.entries(games)) {
    const env = createEnv({ width: 412, height: 906 }); // nine cards take two rows upright, one row sideways
    env.loadScript('public/js/renderers/' + id + '.js');
    const mount = env.win.CardTable.mount;
    let t;
    env.win.CardTable.mount = (...args) => (t = mount(...args));
    state.hands[0] = Array.from({ length: 9 }, (_, i) => ({ id: 'c' + i, color: 'red', value: String(i + 1), type: 'skip' }));
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    const r = env.win.gameRenderers.get(id);
    r.init(box);
    r.render(state, box, 0, null);
    const tapped = [];
    env.win[id === 'uno' ? '_unoPlayCard' : '_ekPlayCard'] = (card) => tapped.push(card);
    const before = t.handEl.querySelectorAll('.ct-row').length;
    env.win.innerWidth = 906; env.win.innerHeight = 412;
    env.win.CardTable.refreshHand(t);
    assert.deepEqual([before, t.handEl.querySelectorAll('.ct-row').length], [2, 1], id);
    t.handEl.querySelectorAll('.ct-row > *')[3].click();
    assert.deepEqual(tapped, ['c3'], id);
  }
});
