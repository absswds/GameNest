'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rk = require('../games/rummikub');
const bj = require('../games/blackjack');
const ld = require('../games/liarsdice');
const gd = require('../games/guandan');
const serverZh = require('../lang/server-zh');
const serverEn = require('../lang/server-en');

const root = path.join(__dirname, '..');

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
    closest(sel) {
      for (let p = this; p && p.nodeType === 1; p = p.parentNode) {
        if (p._matches(sel)) return p;
      }
      return null;
    }
    _matches(sel) {
      const parts = sel.match(/(?:#[^.#[\]]+|\.[^.#[\]]+|\[[^\]]+\]|^[a-zA-Z0-9-]+)/g);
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
    querySelectorAll(sel) {
      const out = [];
      (function walk(el) {
        el.children.forEach((c) => {
          if (c._matches(sel)) out.push(c);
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
  };
  doc.body = new El(doc, 'body');
  doc.head = new El(doc, 'head');
  return { doc };
}

function createEnv(lang = 'zh') {
  const { doc } = makeDom();
  const moves = [];
  const intervals = new Map();
  let nextTimerId = 1;
  const win = {
    document: doc,
    gameRenderers: new Map(),
    innerWidth: 390,
    innerHeight: 844,
    __ACTIVE_LANG: lang,
    addEventListener() {},
    removeEventListener() {},
    injectStylesOnce() {},
    boardFit() { return { w: 360, h: 680 }; },
    makeGameMove(data) { moves.push(JSON.parse(JSON.stringify(data))); },
    getPlayerName(i) { return 'P' + (i + 1); },
    _t: (k) => k,
    _tf: (k, ...a) => k + ':' + a.join(','),
    CardUI: {
      render: (c) => '<div class="pc-card">' + (c ? c.id : 'back') + '</div>',
      group: (cards, opts) => (cards || []).map((c) => {
        const o = opts && opts.cardOpts ? opts.cardOpts(c) : {};
        return '<div class="' + (o.className || '') + '" data-id="' + c.id + '">' + c.id + '</div>';
      }).join(''),
    },
    Date: { now: () => 100000 },
    setTimeout,
    clearTimeout,
    setInterval(fn, ms) {
      const id = nextTimerId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
    requestAnimationFrame() { return 0; }, // animation frames are not run in this sandbox
    cancelAnimationFrame() {},
  };
  win.window = win;

  function loadScript(rel) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInNewContext(require('./util-source'), win);
    vm.runInNewContext(code, win, { filename: rel });
  }

  return { win, doc, moves, loadScript };
}

const rkTile = (color, num, suffix = 'a') => ({ color, num, id: `${color}-${num}-${suffix}` });

test('rummikub undo stack: push, step-by-step undo, cleared on turn end, stripped in playerView', () => {
  const s = rk.createState();
  rk.initGame(s, 3);
  s.hands[0] = [
    rkTile('red', 3), rkTile('red', 4), rkTile('red', 5),          // 12 pts
    rkTile('blue', 6), rkTile('orange', 6), rkTile('black', 6),    // 18 pts (sum 30)
    rkTile('red', 6, 'b'),
    rkTile('black', 1),
  ];
  s.table = [];
  s.currentPlayer = 0;
  s.hasBroken = [false, false, false];
  s.playedThisTurn = [false, false, false];

  // Empty undo stack returns valid i18n error key
  const emptyErr = rk.handleMove({ action: 'undo' }, s, 0);
  assert.equal(emptyErr, 'rk_nothing_to_undo');
  assert.ok(serverZh[emptyErr] && serverEn[emptyErr]);

  // Play 12 pts (pending meld)
  assert.equal(rk.handleMove({ tileIds: ['red-3-a', 'red-4-a', 'red-5-a'] }, s, 0), null);
  assert.equal(s.undoStack.length, 1);
  assert.equal(s.meldPending.score, 12);
  assert.equal(s.hasBroken[0], false);
  assert.equal(s.playedThisTurn[0], true);

  // playerView: current player sees undoStack, other players do not
  const vSelf = rk.playerView(s, 0);
  const vOther = rk.playerView(s, 1);
  assert.equal(vSelf.undoStack.length, 1);
  assert.equal(vOther.undoStack, undefined);
  assert.equal(JSON.stringify(vOther).includes('undoStack'), false);

  // Play 18 pts -> reaches 30 -> broken ice!
  assert.equal(rk.handleMove({ tileIds: ['blue-6-a', 'orange-6-a', 'black-6-a'] }, s, 0), null);
  assert.equal(s.undoStack.length, 2);
  assert.equal(s.hasBroken[0], true);
  assert.equal(s.meldPending, null);

  // Add 1 tile to table set 0 -> pushes 3rd snapshot
  assert.equal(rk.handleMove({ tileIds: ['red-6-b'], targetSet: 0 }, s, 0), null);
  assert.equal(s.undoStack.length, 3);
  assert.equal(s.hands[0].length, 1);
  assert.equal(s.winner, null);
});

test('rummikub undo stack: full turn lifecycle, manipulate submit undo, and endTurn/pass clear', () => {
  const s = rk.createState();
  rk.initGame(s, 2);
  s.hands[0] = [
    rkTile('red', 3), rkTile('red', 4), rkTile('red', 5),          // 12 pts
    rkTile('blue', 6), rkTile('orange', 6), rkTile('black', 6),    // 18 pts
    rkTile('red', 6, 'b'),
    rkTile('black', 1),
  ];
  s.table = [];
  s.currentPlayer = 0;
  s.hasBroken = [false, false];
  s.playedThisTurn = [false, false];

  assert.equal(rk.handleMove({ tileIds: ['red-3-a', 'red-4-a', 'red-5-a'] }, s, 0), null);
  assert.equal(rk.handleMove({ tileIds: ['blue-6-a', 'orange-6-a', 'black-6-a'] }, s, 0), null);
  assert.equal(rk.handleMove({ tileIds: ['red-6-b'], targetSet: 0 }, s, 0), null);
  assert.equal(s.undoStack.length, 3);
  assert.equal(s.table[0].length, 4);
  assert.equal(s.hands[0].length, 1);

  // Undo 3rd action (targetSet add)
  assert.equal(rk.handleMove({ action: 'undo' }, s, 0), null);
  assert.equal(s.undoStack.length, 2);
  assert.equal(s.table[0].length, 3);
  assert.equal(s.hands[0].length, 2);

  // Undo 2nd action (18 pts) -> reverts hasBroken to false and restores meldPending
  assert.equal(rk.handleMove({ action: 'undo' }, s, 0), null);
  assert.equal(s.undoStack.length, 1);
  assert.equal(s.hasBroken[0], false);
  assert.equal(s.meldPending.score, 12);
  assert.equal(s.table.length, 1);
  assert.equal(s.hands[0].length, 5);

  // Undo 1st action (12 pts) -> reverts to start of turn
  assert.equal(rk.handleMove({ action: 'undo' }, s, 0), null);
  assert.equal(s.undoStack.length, 0);
  assert.equal(s.meldPending, null);
  assert.equal(s.playedThisTurn[0], false);
  assert.equal(s.table.length, 0);
  assert.equal(s.hands[0].length, 8);

  // Play, break, manipulate submit, undo manipulate, then endTurn clears stack
  assert.equal(rk.handleMove({ tileIds: ['red-3-a', 'red-4-a', 'red-5-a'] }, s, 0), null);
  assert.equal(rk.handleMove({ tileIds: ['blue-6-a', 'orange-6-a', 'black-6-a'] }, s, 0), null);
  assert.equal(rk.handleMove({ action: 'start_manipulate' }, s, 0), null);
  assert.equal(rk.handleMove({
    action: 'submit',
    groups: [
      ['red-3-a', 'red-4-a', 'red-5-a', 'red-6-b'],
      ['blue-6-a', 'orange-6-a', 'black-6-a'],
    ],
  }, s, 0), null);
  assert.equal(s.undoStack.length, 3);
  assert.equal(s.table[0].length, 4);

  // Undo reverts manipulate submit
  assert.equal(rk.handleMove({ action: 'undo' }, s, 0), null);
  assert.equal(s.undoStack.length, 2);
  assert.equal(s.table[0].length, 3);
  assert.ok(s.hands[0].some((t) => t.id === 'red-6-b'));

  // Ending turn clears undoStack
  assert.equal(rk.handleMove({ endTurn: true }, s, 0), null);
  assert.equal(s.currentPlayer, 1);
  assert.equal(s.undoStack.length, 0);

  // Player 1 cannot undo player 0's turn
  assert.equal(rk.handleMove({ action: 'undo' }, s, 1), 'rk_nothing_to_undo');

  // Pending meld + pass clears undoStack
  s.currentPlayer = 0;
  s.hasBroken[0] = false;
  s.playedThisTurn[0] = false;
  s.hands[0] = [rkTile('red', 3), rkTile('red', 4), rkTile('red', 5)];
  s.table = [];
  assert.equal(rk.handleMove({ tileIds: ['red-3-a', 'red-4-a', 'red-5-a'] }, s, 0), null);
  assert.equal(s.undoStack.length, 1);
  assert.equal(rk.handleMove({ pass: true }, s, 0), null);
  assert.equal(s.undoStack.length, 0);
  assert.equal(s.currentPlayer, 1);
});

test('rummikub renderer: tile tap in table set picks targetSet, shows 破冰 12/30, and undo button works', () => {
  const env = createEnv('zh');
  env.loadScript('public/js/renderers/rummikub.js');
  const rkR = env.win.gameRenderers.get('rummikub');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  rkR.init(box);

  const state = {
    phase: 'play',
    currentPlayer: 0,
    winner: null,
    requireBreak: true,
    hasBroken: [false, false],
    playedThisTurn: [true, false],
    meldPending: { score: 12 },
    undoStack: [{ player: 0 }],
    pool: new Array(20).fill(null),
    table: [[rkTile('red', 3), rkTile('red', 4), rkTile('red', 5)]],
    hands: [
      [rkTile('red', 6), { color: 'joker', num: 0, id: 'joker-0', wild: true }],
      [null, null],
    ],
  };

  rkR.render(state, box, 0, null);

  // Break progress badge shows 破冰 12/30
  assert.equal(box.querySelector('#rkBreakBadge').textContent, '破冰 12/30');
  assert.equal(box.querySelector('#rkUndoBtn').disabled, false);

  // A joker on its own has no points yet: in the first meld it counts as the tile it stands for
  const handTiles = box.querySelector('#rkHand').querySelectorAll('.rk-tile');
  handTiles[1].click(); // select joker
  assert.ok(box.querySelector('#rkStatus').textContent.includes('0+★ 分'));
  handTiles[1].click(); // unselect joker
  handTiles[0].click(); // select red-6

  // Click a .rk-tile INSIDE the table set (was previously suppressed!)
  const tableSetEl = box.querySelector('.rk-table-set[data-set="0"]');
  const tableTileEl = tableSetEl.querySelector('.rk-tile');
  tableTileEl.click();
  assert.ok(box.querySelector('.rk-table-set[data-set="0"]').classList.contains('sel-target'));

  box.querySelector('#rkPlayBtn').click();
  assert.deepEqual(env.moves, [{ tileIds: ['red-6-a'], targetSet: 0 }]);

  // Click Undo button
  env.moves.length = 0;
  box.querySelector('#rkUndoBtn').click();
  assert.deepEqual(env.moves, [{ action: 'undo' }]);
});

test('rummikub renderer: manipulate mode step-by-step Undo reverts last box move', () => {
  const env = createEnv('en');
  env.loadScript('public/js/renderers/rummikub.js');
  const rkR = env.win.gameRenderers.get('rummikub');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  rkR.init(box);

  const state = {
    phase: 'manipulate',
    currentPlayer: 0,
    winner: null,
    requireBreak: true,
    hasBroken: [true, true],
    playedThisTurn: [true, false],
    pool: new Array(10).fill(null),
    table: [[rkTile('red', 3), rkTile('red', 4), rkTile('red', 5), rkTile('red', 6)]],
    hands: [[rkTile('blue', 10)], [null]],
  };

  rkR.render(state, box, 0, null);
  assert.equal(box.querySelector('#rkManipUndoBtn').disabled, true);

  // Select red-6 in box 0 and move it to a new box
  const firstBoxTiles = box.querySelector('.rk-box[data-box="0"]').querySelectorAll('.rk-tile');
  firstBoxTiles[3].click();
  box.querySelector('.rk-box-new').click();
  assert.equal(box.querySelectorAll('.rk-box[data-box]').length, 2);
  assert.equal(box.querySelector('#rkManipUndoBtn').disabled, false);

  // Undo restores box 0 to 4 tiles and removes the newly created box
  box.querySelector('#rkManipUndoBtn').click();
  assert.equal(box.querySelectorAll('.rk-box[data-box]').length, 1);
  assert.equal(box.querySelector('.rk-box[data-box="0"]').querySelectorAll('.rk-tile').length, 4);
  assert.equal(box.querySelector('#rkManipUndoBtn').disabled, true);
});

test('rummikub renderer: points shown for a selection are the points the server gives', () => {
  const env = createEnv('en');
  env.loadScript('public/js/renderers/rummikub.js');
  const rkR = env.win.gameRenderers.get('rummikub');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  rkR.init(box);
  const J0 = { color: 'joker', num: 0, id: 'joker-0', wild: true };
  const J1 = { color: 'joker', num: 0, id: 'joker-1', wild: true };
  const red = (n) => rkTile('red', n);
  const picks = [
    [red(5), red(6), J0], [J0, red(5), red(6)], [red(12), red(13), J0], [red(4), J0, red(6)],
    [red(5), J0, J1], [J0, J1, red(2)], [J0, red(8), J1], [red(1), J0, J1], [red(13), J0, J1],
    [rkTile('red', 7), rkTile('blue', 7), J0], [rkTile('red', 7), J0, rkTile('blue', 7), J1],
    [red(6), red(5), red(4)], [red(3), red(4), red(5)],
  ];
  for (const pick of picks) {
    const s = rk.createState();
    rk.initGame(s, 2);
    s.hands[0] = pick.concat(rkTile('black', 1, 'b'));
    s.table = [];
    s.meldPending = { score: -100, table: [], hand: [] }; // far from 30, so the score stays readable
    rkR.render(rk.playerView(s, 0), box, 0, null);
    for (const t of pick) box.querySelector('#rkHand').querySelector('.rk-tile[data-id="' + t.id + '"]').click();
    const shown = box.querySelector('#rkStatus').textContent;
    box.querySelector('#rkPlayBtn').click();
    const move = env.moves.pop();
    assert.equal(rk.handleMove(move, s, 0), null);
    const m = /\((\d+) pts\)/.exec(shown);
    assert.equal(m && Number(m[1]), s.meldPending.score + 100, pick.map((t) => t.id).join(' ') + ' -> ' + shown);
  }
});

test('rummikub renderer: a refused rearrangement keeps the boxes the player made', () => {
  const env = createEnv('en');
  env.loadScript('public/js/renderers/rummikub.js');
  const rkR = env.win.gameRenderers.get('rummikub');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  rkR.init(box);
  const state = {
    phase: 'manipulate', currentPlayer: 0, winner: null, requireBreak: true,
    hasBroken: [true, true], playedThisTurn: [false, false], pool: new Array(10).fill(null),
    table: [[1, 2, 3, 4, 5, 6].map((n) => rkTile('red', n))],
    hands: [[rkTile('blue', 10)], [null]],
  };
  rkR.render(state, box, 0, null);
  // Split the run in two, using no tile of the hand: the server answers rk_use_at_least_one_own
  const tap = (sel) => box.querySelector(sel).click();
  tap('.rk-tile[data-id="red-4-a"]'); tap('.rk-box-new');
  tap('.rk-tile[data-id="red-5-a"]'); tap('.rk-box[data-box="1"]');
  tap('.rk-tile[data-id="red-6-a"]'); tap('.rk-box[data-box="1"]');
  box.querySelector('#rkSubmitBtn').click();
  assert.equal(env.moves.length, 1);
  rkR.render(state, box, 0, null); // any later broadcast of the unchanged state
  assert.equal(box.querySelectorAll('.rk-box[data-box]').length, 2);
  assert.equal(box.querySelector('#rkManipUndoBtn').disabled, false);
});

test('blackjack continue-gating: 1 human does not advance; all humans or bots+human or deadline does', () => {
  const s = bj.createState();
  s._options = { rounds: 5, turnTime: 20 };
  bj.initGame(s, 4);
  for (let i = 0; i < 4; i++) assert.equal(bj.handleMove({ type: 'bet', amount: 10 }, s, i), null);
  while (s.phase === 'play') {
    assert.equal(bj.handleMove({ type: 'stand' }, s, s.currentPlayer), null);
  }
  assert.equal(s.phase, 'settle');
  assert.ok(bj.getPhaseDeadline(s) > Date.now() + 6000);
  assert.deepEqual(bj.getPendingActors(s), [0, 1, 2, 3]);

  // First human presses next -> stays in settle
  assert.equal(bj.handleMove({ type: 'next' }, s, 0), null);
  assert.equal(s.phase, 'settle');
  assert.equal(s.round, 1);
  assert.deepEqual(s.continueReady, [true, false, false, false]);
  assert.deepEqual(bj.getPendingActors(s), [1, 2, 3]);

  // Duplicate press by seat 0 does not advance
  assert.equal(bj.handleMove({ type: 'next' }, s, 0), null);
  assert.equal(s.phase, 'settle');

  // Remaining players press next -> advances to round 2
  assert.equal(bj.handleMove({ type: 'next' }, s, 1), null);
  assert.equal(bj.handleMove({ type: 'next' }, s, 2), null);
  assert.equal(s.phase, 'settle');
  assert.equal(bj.handleMove({ type: 'next' }, s, 3), null);
  assert.equal(s.phase, 'bet');
  assert.equal(s.round, 2);

  // Bots count as ready and never block
  s._botSeats = [1, 2, 3];
  for (let i = 0; i < 4; i++) assert.equal(bj.handleMove({ type: 'bet', amount: 10 }, s, i), null);
  while (s.phase === 'play') {
    assert.equal(bj.handleMove({ type: 'stand' }, s, s.currentPlayer), null);
  }
  assert.equal(s.phase, 'settle');
  assert.deepEqual(bj.getPendingActors(s), [0]);
  assert.equal(bj.handleMove({ type: 'next' }, s, 0), null);
  assert.equal(s.phase, 'bet');
  assert.equal(s.round, 3);

  // Deadline advances even without pressing
  delete s._botSeats;
  for (let i = 0; i < 4; i++) assert.equal(bj.handleMove({ type: 'bet', amount: 10 }, s, i), null);
  while (s.phase === 'play') {
    assert.equal(bj.handleMove({ type: 'stand' }, s, s.currentPlayer), null);
  }
  assert.equal(s.phase, 'settle');
  assert.equal(bj.handleMove({ type: 'next' }, s, 0), null);
  assert.equal(s.phase, 'settle');
  assert.equal(bj.onTimeout(s), true);
  assert.equal(s.phase, 'bet');
  assert.equal(s.round, 4);
});

test('liarsdice continue-gating: 1 human does not advance; all active or bots+human or deadline does', () => {
  const s = ld.createState();
  s._options = { startDice: 3, onesWild: true, turnTime: 20 };
  ld.initGame(s, 3);
  s.dice = [[2, 3], [4, 5], [6, 6]];
  s.diceCounts = [2, 2, 2];
  s.currentPlayer = 0;

  assert.equal(ld.handleMove({ type: 'bid', qty: 1, face: 2 }, s, 0), null);
  assert.equal(ld.handleMove({ type: 'challenge' }, s, 1), null);
  assert.equal(s.phase, 'reveal');
  assert.ok(ld.getPhaseDeadline(s) > Date.now() + 6000);
  assert.deepEqual(ld.getPendingActors(s), [0, 1, 2]);

  // 1 press does not advance
  assert.equal(ld.handleMove({ type: 'next' }, s, 0), null);
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(ld.getPendingActors(s), [1, 2]);

  // Remaining active players press -> advances
  assert.equal(ld.handleMove({ type: 'next' }, s, 1), null);
  assert.equal(s.phase, 'reveal');
  assert.equal(ld.handleMove({ type: 'next' }, s, 2), null);
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 2);

  // Eliminated seat (0 dice) does not block; bots count as ready; timeout advances
  s.dice = [[2, 3], [4, 5], []];
  s.diceCounts = [2, 2, 0];
  s.currentPlayer = 0;
  assert.equal(ld.handleMove({ type: 'bid', qty: 1, face: 2 }, s, 0), null);
  assert.equal(ld.handleMove({ type: 'challenge' }, s, 1), null);
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(ld.getPendingActors(s), [0, 1]);
  assert.equal(ld.handleMove({ type: 'next' }, s, 0), null);
  assert.equal(s.phase, 'reveal');
  assert.equal(ld.onTimeout(s), true);
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 3);

  s._botSeats = [1, 2];
  s.dice = [[2, 3], [4, 5], [6, 6]];
  s.diceCounts = [2, 2, 2];
  s.currentPlayer = 0;
  assert.equal(ld.handleMove({ type: 'bid', qty: 1, face: 2 }, s, 0), null);
  assert.equal(ld.handleMove({ type: 'challenge' }, s, 1), null);
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(ld.getPendingActors(s), [0]);
  assert.equal(ld.handleMove({ type: 'next' }, s, 0), null);
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 4);
});

test('guandan continue-gating: 1 human does not advance; all humans or bots+human or deadline does', () => {
  const s = gd.createState();
  s._options = { gdLength: 'A', gdTurnTime: 0 };
  gd.initGame(s, 4);
  s.hands = [
    [{ rank: '3', suit: 's', id: '3s-1' }],
    [{ rank: '4', suit: 's', id: '4s-1' }, { rank: '5', suit: 's', id: '5s-1' }],
    [{ rank: '6', suit: 's', id: '6s-1' }],
    [{ rank: '7', suit: 's', id: '7s-1' }, { rank: '8', suit: 's', id: '8s-1' }],
  ];
  s.currentPlayer = 0;
  assert.equal(gd.handleMove({ cards: ['3s-1'] }, s, 0), null);
  assert.equal(gd.handleMove({ cards: [] }, s, 1), null);
  assert.equal(gd.handleMove({ cards: ['6s-1'] }, s, 2), null);
  assert.equal(s.phase, 'roundEnd');
  assert.ok(gd.getPhaseDeadline(s) > Date.now() + 6000);
  assert.deepEqual(gd.getPendingActors(s), [0, 1, 2, 3]);

  // 1 human press does not advance
  assert.equal(gd.handleMove({ action: 'next_round' }, s, 0), null);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.currentRound, 1);
  assert.deepEqual(gd.getPendingActors(s), [1, 2, 3]);

  // Remaining 3 press -> advances to round 2
  assert.equal(gd.handleMove({ action: 'next_round' }, s, 1), null);
  assert.equal(gd.handleMove({ action: 'next_round' }, s, 2), null);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(gd.handleMove({ action: 'next_round' }, s, 3), null);
  assert.equal(s.currentRound, 2);

  // Force another roundEnd and test bots + deadline
  s.phase = 'roundEnd';
  s.continueReady = [false, false, false, false];
  s.roundEndDeadline = Date.now() + 8000;
  s._botSeats = [1, 2, 3];
  assert.deepEqual(gd.getPendingActors(s), [0]);
  assert.equal(gd.handleMove({ action: 'next_round' }, s, 0), null);
  assert.equal(s.currentRound, 3);

  delete s._botSeats;
  s.phase = 'roundEnd';
  s.continueReady = [false, false, false, false];
  s.roundEndDeadline = Date.now() + 8000;
  assert.equal(gd.handleMove({ action: 'next_round' }, s, 0), null);
  assert.equal(s.phase, 'roundEnd');
  gd.onTimeout(s);
  assert.equal(s.currentRound, 4);
});

test('renderers show 等待 2/4 / Waiting 2/4 on continue button after pressing', () => {
  // Blackjack
  const bjEnv = createEnv('zh');
  bjEnv.loadScript('public/js/ui/card-table.js');
  bjEnv.loadScript('public/js/renderers/blackjack.js');
  const bjR = bjEnv.win.gameRenderers.get('blackjack');
  const bjBox = bjEnv.doc.createElement('div');
  bjEnv.doc.body.appendChild(bjBox);
  bjR.init(bjBox);
  const bjState = {
    playerCount: 4,
    round: 1,
    totalRounds: 10,
    phase: 'settle',
    chips: [1050, 950, 1000, 1000],
    bets: [50, 50, 50, 50],
    hands: [[], [], [], []],
    handTotals: [{ label: '20' }, { label: '18' }, { label: '19' }, { label: '17' }],
    doubled: [false, false, false, false],
    status: ['stand', 'stand', 'stand', 'stand'],
    dealerHand: [{ rank: '9', suit: 's', id: '9s' }, { rank: '9', suit: 'h', id: '9h' }],
    dealerRevealed: true,
    dealerLabel: '18',
    continueReady: [true, true, false, false],
    lastResults: [
      { outcome: 'win', net: 50 },
      { outcome: 'lose', net: -50 },
      { outcome: 'push', net: 0 },
      { outcome: 'lose', net: -50 },
    ],
    currentPlayer: -1,
    deadline: Date.now() + 8000,
  };
  bjR.render(bjState, bjBox, 0);
  const bjBtn = bjBox.querySelector('#bj-next-btn');
  assert.equal(bjBtn.disabled, true);
  assert.equal(bjBtn.textContent, '等待 2/4');

  // Liar's Dice (en)
  const ldEnv = createEnv('en');
  ldEnv.loadScript('public/js/ui/card-table.js');
  ldEnv.loadScript('public/js/renderers/liarsdice.js');
  const ldR = ldEnv.win.gameRenderers.get('liarsdice');
  const ldBox = ldEnv.doc.createElement('div');
  ldEnv.doc.body.appendChild(ldBox);
  ldR.init(ldBox);
  ldR.render({
    round: 1,
    phase: 'reveal',
    currentPlayer: -1,
    diceCounts: [5, 4, 5, 5],
    dice: [[2, 3, 4, 5, 6], [], [], []],
    onesWild: true,
    onesWildNow: true,
    continueReady: [true, false, true, false],
    lastReveal: {
      dice: [[2, 3, 4, 5, 6], [1, 2, 3, 4], [2, 2, 3, 4, 5], [3, 4, 5, 6, 6]],
      bid: { qty: 6, face: 4, player: 0 },
      bidder: 0,
      challenger: 1,
      count: 4,
      loser: 1,
    },
    turnMsLeft: 7000,
  }, ldBox, 0);
  const ldBtn = ldBox.querySelector('[data-ld-act="next"]');
  assert.equal(ldBtn.disabled, true);
  assert.equal(ldBtn.textContent, 'Waiting 2/4');

  // Guandan (zh)
  const gdEnv = createEnv('zh');
  gdEnv.win.localStorage = { getItem: () => null, setItem() {} };
  gdEnv.loadScript('public/js/lang/zh.js');
  gdEnv.loadScript('public/js/ui/card-table.js');
  gdEnv.loadScript('public/js/guandan-patterns.js');
  gdEnv.loadScript('public/js/renderers/guandan.js');
  const gdR = gdEnv.win.gameRenderers.get('guandan');
  const gdBox = gdEnv.doc.createElement('div');
  gdEnv.doc.body.appendChild(gdBox);
  gdR.init(gdBox);
  gdR.render({
    phase: 'roundEnd',
    currentRound: 1,
    gdLength: 'A',
    levelRank: '2',
    teamLevelRanks: ['5', '2'],
    activeTeam: 0,
    hands: [[], [], [], []],
    seatPlays: [null, null, null, null],
    finishedOrder: [0, 2, 1, 3],
    continueReady: [true, true, false, false],
    roundEndDeadline: Date.now() + 8000,
    roundEndMsLeft: 8000,
    roundResult: {
      round: 1,
      winningTeam: 0,
      delta: 3,
      finishOrder: [0, 2, 1, 3],
    },
    winner: null,
  }, gdBox, 0, null);
  const gdBtn = gdBox.querySelector('.ct-actions').querySelector('button');
  assert.equal(gdBtn.disabled, true);
  assert.equal(gdBtn.textContent, '等待 2/4');
});
