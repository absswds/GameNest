'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sichuan = require('../games/mahjong-sichuan');
const cantonese = require('../games/mahjong-cantonese');
const cantoneseBot = require('../bots/mahjong-cantonese');
const sichuanBot = require('../bots/mahjong-sichuan');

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

  function makeCtx(canvasEl) {
    const log = canvasEl._drawLog || (canvasEl._drawLog = { fillTexts: [], fillRects: [], strokes: [] });
    return {
      fillStyle: '#000',
      strokeStyle: '#000',
      font: '12px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      lineWidth: 1,
      lineCap: 'butt',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      setTransform() {},
      getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
      scale() {},
      translate() {},
      rotate() {},
      clearRect() {},
      fillRect(x, y, w, h) {
        log.fillRects.push({ x, y, w, h, fillStyle: this.fillStyle });
      },
      beginPath() {},
      moveTo() {},
      lineTo() {},
      arcTo() {},
      arc() {},
      ellipse() {},
      quadraticCurveTo() {},
      bezierCurveTo() {},
      closePath() {},
      clip() {},
      stroke() {
        log.strokes.push({ strokeStyle: this.strokeStyle, lineWidth: this.lineWidth });
      },
      fill() {},
      fillText(text, x, y) {
        log.fillTexts.push({ text: String(text), x, y, fillStyle: this.fillStyle });
      },
      strokeText() {},
      drawImage() {},
      measureText(str) { return { width: String(str || '').length * 7 }; },
      save() {},
      restore() {},
      setLineDash() {},
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
    };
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
      this.width = 360;
      this.height = 360;
      this.offsetWidth = 360;
      this.offsetHeight = 40;
      this.clientWidth = 360;
      this.clientHeight = 360;
      this.scrollHeight = 100;
      this.scrollTop = 0;
      this.listeners = {};
      this._drawLog = { fillTexts: [], fillRects: [], strokes: [] };
      this._ctx = null;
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
    cloneNode(deep) {
      const c = new El(this.ownerDocument, this.tagName.toLowerCase());
      c.id = this.id;
      c.className = this.className;
      c.attrs = { ...this.attrs };
      c.dataset = { ...this.dataset };
      c.disabled = this.disabled;
      if (deep) {
        for (const ch of this.childNodes) {
          c.appendChild(ch.nodeType === 3 ? new Text(ch.textContent) : ch.cloneNode(true));
        }
      }
      return c;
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
    focus() {}
    scrollIntoView() {}
    getBoundingClientRect() { return { left: 0, top: 120, width: 360, height: 360 }; }
    getContext() {
      if (!this._ctx) this._ctx = makeCtx(this);
      this.ownerDocument._allCanvasLogs.push(this._drawLog);
      return this._ctx;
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
    querySelectorAll(sel) {
      const out = [];
      const selectors = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      (function walk(el) {
        el.children.forEach((c) => {
          if (selectors.some((s) => c._matches(s))) out.push(c);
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
    _allCanvasLogs: [],
    createElement(tag) { return new El(doc, tag); },
    getElementById(id) { return doc.body.querySelector('#' + id) || doc.head.querySelector('#' + id); },
    querySelector(sel) { return doc.body.querySelector(sel) || doc.head.querySelector(sel); },
    querySelectorAll(sel) { return doc.body.querySelectorAll(sel); },
    addEventListener() {},
    removeEventListener() {},
    visibilityState: 'visible',
  };
  doc.body = new El(doc, 'body');
  doc.head = new El(doc, 'head');
  doc.documentElement = doc.body;
  return { doc, El };
}

function createEnv({ lang = 'zh', width = 390, height = 844, fitW = 360, fitH = 680, storageMap } = {}) {
  const { doc } = makeDom();
  const store = storageMap || new Map([['roomId', 'RM_TEST']]);
  const styles = {};
  const moves = [];
  const intervals = new Map();
  const timeouts = new Map();
  let nextTimerId = 1;
  let nowMs = 100000;

  const win = {
    document: doc,
    gameRenderers: new Map(),
    innerWidth: width,
    innerHeight: height,
    scrollX: 0,
    scrollY: 0,
    devicePixelRatio: 1,
    __ACTIVE_LANG: lang,
    navigator: { language: lang === 'zh' ? 'zh-CN' : 'en-US' },
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ display: 'block', paddingLeft: '0', paddingRight: '0' }),
    injectStylesOnce(id, css) { styles[id] = css; },
    boardFit() { return { w: fitW, h: fitH }; },
    makeGameMove(data) { moves.push(JSON.parse(JSON.stringify(data))); },
    getPlayerName(i) { return 'P' + (i + 1); },
    _players: [{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }, { name: 'P4' }],
    _t: (k) => k,
    _tf: (k, ...a) => k + ':' + a.join(','),
    performance: { now: () => nowMs },
    Date: { now: () => nowMs },
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      timeouts.set(id, { fn, at: nowMs + (ms || 0) });
      return id;
    },
    clearTimeout(id) { timeouts.delete(id); },
    setInterval(fn, ms) {
      const id = nextTimerId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame() {},
    Event: function Event(t) { this.type = t; },
    CustomEvent: function CustomEvent(t, o) { this.type = t; this.detail = o && o.detail; },
  };
  win.window = win;

  function loadScript(rel) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInNewContext(require('./util-source'), win);
    vm.runInNewContext(code, win, { filename: rel });
  }

  return {
    win, doc, styles, moves, store, loadScript,
    advanceMs(delta) {
      nowMs += delta;
      for (const [id, rec] of [...timeouts.entries()]) {
        if (rec.at <= nowMs) {
          timeouts.delete(id);
          rec.fn();
        }
      }
      for (const rec of [...intervals.values()]) rec.fn();
    },
  };
}

function makeEmptySudokuBoard() {
  return Array.from({ length: 9 }, () =>
    Array.from({ length: 9 }, () => ({ value: 0, given: false, mineFill: false }))
  );
}

// ---- Syntax checks ----

test('all modified JS files parse cleanly', () => {
  const files = [
    'public/js/renderers/sudoku.js',
    'public/js/renderers/mahjong.js',
    'games/mahjong-sichuan.js',
    'games/mahjong-cantonese.js',
    'bots/mahjong-cantonese.js',
    'bots/mahjong-sichuan.js',
  ];
  for (const rel of files) {
    new vm.Script(fs.readFileSync(path.join(root, rel), 'utf8'), { filename: rel });
  }
});

// ---- A. Sudoku notes pure helper & renderer tests ----

test('sudoku notes pure helper: toggle, clear on place, and row/col/box peer removal', () => {
  const env = createEnv({ lang: 'zh' });
  env.loadScript('public/js/renderers/sudoku.js');
  const N = env.win._sudokuNotes;
  assert.ok(N, '_sudokuNotes helper should be exposed');

  const g0 = N.create();
  assert.equal(g0.length, 9);
  assert.equal(g0[0].length, 9);

  // Toggle adds sorted digits and toggles off without mutating original
  let g1 = N.toggle(g0, 1, 1, 7);
  g1 = N.toggle(g1, 1, 1, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(g0[1][1])), [], 'original grid untouched');
  assert.deepEqual(JSON.parse(JSON.stringify(g1[1][1])), [3, 7]);
  const g2 = N.toggle(g1, 1, 1, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(g2[1][1])), [7]);

  // Set notes in target cell (1,1), same row (1,8), same col (8,1), same 3x3 box (2,2), and unrelated cell (7,7)
  let g3 = N.toggle(g0, 1, 1, 5);
  g3 = N.toggle(g3, 1, 1, 2);
  g3 = N.toggle(g3, 1, 8, 5);
  g3 = N.toggle(g3, 1, 8, 9);
  g3 = N.toggle(g3, 8, 1, 5);
  g3 = N.toggle(g3, 2, 2, 5);
  g3 = N.toggle(g3, 2, 2, 4);
  g3 = N.toggle(g3, 7, 7, 5); // different row, col, and box -> preserved

  const g4 = N.onPlace(g3, 1, 1, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(g4[1][1])), [], 'placed cell notes cleared');
  assert.deepEqual(JSON.parse(JSON.stringify(g4[1][8])), [9], 'row peer loses 5, keeps 9');
  assert.deepEqual(JSON.parse(JSON.stringify(g4[8][1])), [], 'col peer loses 5');
  assert.deepEqual(JSON.parse(JSON.stringify(g4[2][2])), [4], 'box peer loses 5, keeps 4');
  assert.deepEqual(JSON.parse(JSON.stringify(g4[7][7])), [5], 'non-peer keeps 5');

  // clearCell clears only that cell
  const g5 = N.clearCell(g4, 7, 7);
  assert.deepEqual(JSON.parse(JSON.stringify(g5[7][7])), []);
  assert.deepEqual(JSON.parse(JSON.stringify(g5[2][2])), [4]);
});

test('sudoku renderer: notes mode, sessionStorage reconnect, board placement sync, highlights, and keypad badges', () => {
  const store = new Map([['roomId', 'RM_SU']]);
  const env = createEnv({ lang: 'zh', storageMap: store });
  env.loadScript('public/js/renderers/sudoku.js');
  const su = env.win.gameRenderers.get('sudoku');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  su.init(box);

  const board = makeEmptySudokuBoard();
  board[0][0] = { value: 5, given: true, mineFill: false };
  board[4][5] = { value: 5, given: false, mineFill: true };
  // Fill all nine 1s so badge for 1 shows ✓ and stays disabled
  for (let r = 0; r < 9; r++) {
    if (r === 0) board[r][1] = { value: 1, given: true, mineFill: false };
    else board[r][(r * 3) % 9] = { value: 1, given: true, mineFill: false };
  }

  const baseState = {
    board,
    doneCount: 1,
    blanks: 40,
    counts: [1],
    lives: 3,
    hints: 3,
    eliminated: false,
    winner: null,
    startTime: 123456,
  };
  su.render(baseState, box, 0, null);

  // Keypad badges preserved
  const btn1 = box.querySelector('.su-num[data-v="1"]');
  const btn5 = box.querySelector('.su-num[data-v="5"]');
  assert.equal(btn1.querySelector('.su-num-rem').textContent, '✓');
  assert.equal(btn1.disabled, true);
  assert.equal(btn5.querySelector('.su-num-rem').textContent, '7');

  // Toggle notes mode & select empty cell (1,1) -> add notes 5 and 8 without calling makeGameMove
  const notesBtn = box.querySelector('#suNotesBtn');
  assert.ok(notesBtn, 'notes toggle button rendered');
  env.win._sudokuToggleNotesMode();
  assert.ok(notesBtn.classList.contains('active'));
  env.win._sudokuSelect(1, 1);
  env.win._sudokuFill(5);
  env.win._sudokuFill(8);
  assert.equal(env.moves.length, 0, 'notes mode must not submit server fill moves');
  assert.ok(btn5.classList.contains('note-on'));

  // Add note 5 in same row (1,8) and unrelated cell (7,7)
  env.win._sudokuSelect(1, 8);
  env.win._sudokuFill(5);
  env.win._sudokuSelect(7, 7);
  env.win._sudokuFill(5);

  const canvasEl = box.querySelector('#suCanvas');
  assert.ok(canvasEl._drawLog.fillTexts.some((t) => t.text === '8'), 'mini candidate digit drawn on canvas');

  // Reconnect in a fresh renderer instance with same sessionStorage
  const env2 = createEnv({ lang: 'zh', storageMap: store });
  env2.loadScript('public/js/renderers/sudoku.js');
  const su2 = env2.win.gameRenderers.get('sudoku');
  const box2 = env2.doc.createElement('div');
  env2.doc.body.appendChild(box2);
  su2.init(box2);
  su2.render(JSON.parse(JSON.stringify(baseState)), box2, 0, null);

  const restoredTexts = box2.querySelector('#suCanvas')._drawLog.fillTexts.map((t) => t.text);
  assert.ok(restoredTexts.includes('8'), 'notes restored from sessionStorage after reconnect');

  // Server confirms a fill of 5 at (1,1) -> clears (1,1) notes and removes 5 from (1,8) while keeping (7,7)
  const nextBoard = JSON.parse(JSON.stringify(board));
  nextBoard[1][1] = { value: 5, given: false, mineFill: true };
  su2.render({ ...baseState, board: nextBoard, doneCount: 2 }, box2, 0, null);

  const savedAfter = JSON.parse(store.get('gn_su_notes_RM_SU'));
  assert.deepEqual(savedAfter.notes[1][1], [], 'filled cell notes cleared');
  assert.deepEqual(savedAfter.notes[1][8], [], 'peer note removed on placement');
  assert.deepEqual(savedAfter.notes[7][7], [5], 'non-peer note kept');

  // Selecting filled cell (0,0) (value 5) highlights row/col/box peers and all 5s without enabling fill
  box2.querySelector('#suCanvas')._drawLog.fillRects = [];
  env2.win._sudokuSelect(0, 0);
  assert.equal(box2.querySelector('.su-num[data-v="5"]').disabled, true);
  const rects = box2.querySelector('#suCanvas')._drawLog.fillRects;
  assert.ok(rects.some((r) => r.fillStyle === '#454c5c'), 'peer row/col/box lightly tinted');
  assert.ok(rects.some((r) => r.fillStyle === 'rgba(200,164,92,0.28)'), 'same-digit cell highlighted');
  assert.ok(rects.some((r) => r.fillStyle === 'rgba(200,164,92,0.36)'), 'selected cell highlighted');

  // New round (different startTime) in the same room resets old notes
  box2.querySelector('#suCanvas')._drawLog.fillTexts = [];
  su2.render({ ...baseState, startTime: 999999 }, box2, 0, null);
  const newRoundTexts = box2.querySelector('#suCanvas')._drawLog.fillTexts.map((t) => t.text);
  assert.equal(newRoundTexts.includes('8'), false, 'new round clears prior round notes');
});

// ---- B.1 Mahjong round-end breakdown ----

let _tid = 0;
const T = (k, n) => ({ k, n, id: k + n + '#' + (_tid++) });
const mk = (arr) => arr.map(([k, n]) => T(k, n));

test('mahjong-sichuan: roundBreakdown exposed at round end (fan items, penalties, zero-sum totals)', () => {
  const s = sichuan.createState();
  s._options = { mahjongMode: 'sichuan', mj_bloodBattle: false };
  sichuan.initGame(s, 4);
  for (let i = 0; i < 4; i++) assert.equal(sichuan.handleMove({ type: 'void', suit: 'tong' }, s, i), null);

  // Pure Suit (清一色 8) + Self-Draw (自摸 1) = 9 fan
  s.hands[0] = mk([
    ['wan', 1], ['wan', 2], ['wan', 3],
    ['wan', 4], ['wan', 5], ['wan', 6],
    ['wan', 7], ['wan', 8], ['wan', 9],
    ['wan', 1], ['wan', 2], ['wan', 3],
    ['wan', 5], ['wan', 5],
  ]);
  s.phase = 'play';
  s.currentPlayer = 0;
  s.drawn = s.hands[0][13].id;
  assert.equal(sichuan.handleMove({ type: 'win' }, s, 0), null);
  assert.equal(s.phase, 'over');

  const view = sichuan.playerView(s, 1);
  assert.ok(Array.isArray(s.roundBreakdown) && s.roundBreakdown.length === 4);
  assert.ok(Array.isArray(view.roundBreakdown) && view.roundBreakdown.length === 4);

  const w = view.roundBreakdown[0];
  assert.equal(w.isWinner, true);
  assert.equal(w.fan, 9);
  assert.equal(w.total, 27);
  assert.ok(w.items.some((it) => it.name === '清一色' && it.value === 8));
  assert.ok(w.items.some((it) => it.name === '自摸' && it.value === 1));
  assert.equal(view.roundBreakdown[1].total, -9);
  assert.equal(view.roundBreakdown[2].total, -9);
  assert.equal(view.roundBreakdown[3].total, -9);
  assert.equal(view.roundBreakdown.reduce((sum, r) => sum + r.total, 0), 0, 'zero-sum totals');

  // Exhausted round with flower-pig & rain penalties also appears in roundBreakdown
  const sPen = sichuan.createState();
  sPen._options = { mahjongMode: 'sichuan', mj_rain: true, mj_checkFlowerPig: true };
  sichuan.initGame(sPen, 4);
  for (let i = 0; i < 4; i++) sichuan.handleMove({ type: 'void', suit: 'tong' }, sPen, i);
  sPen.hands[0] = mk([
    ['tong', 1], ['wan', 1], ['wan', 2], ['wan', 3], ['wan', 4], ['wan', 5], ['wan', 6],
    ['wan', 7], ['wan', 8], ['wan', 9], ['tiao', 2], ['tiao', 3], ['tiao', 4],
  ]);
  const cleanHand = () => mk([
    ['wan', 1], ['wan', 2], ['wan', 3], ['wan', 4], ['wan', 5], ['wan', 6],
    ['wan', 7], ['wan', 8], ['wan', 9], ['tiao', 2], ['tiao', 2], ['tiao', 2], ['tiao', 5],
  ]);
  sPen.hands[1] = cleanHand().concat([T('tiao', 9)]);
  sPen.hands[2] = cleanHand();
  sPen.hands[3] = cleanHand();
  sPen._gangScore = [2, -2, 0, 0];
  sPen.deck = [];
  // Trigger advanceTurn wall-exhaustion round end via discard
  sPen.phase = 'play';
  sPen.currentPlayer = 1;
  assert.equal(sichuan.handleMove({ type: 'discard', tileId: sPen.hands[1][13].id }, sPen, 1), null);
  assert.equal(sPen.phase, 'over');
  const penView = sichuan.playerView(sPen, 0);
  assert.ok(penView.roundBreakdown[0].items.some((it) => it.name === '花猪' && it.value < 0));
  assert.ok(penView.roundBreakdown[0].items.some((it) => it.name === '刮风下雨' && it.value === 2));
  assert.equal(penView.roundBreakdown.reduce((sum, r) => sum + r.total, 0), 0);
});

test('mahjong renderer: draws per-player fan/points breakdown at round end and red void highlight in Sichuan', () => {
  // 1. Sichuan round-end breakdown + void-suit red highlight
  const env = createEnv({ lang: 'zh', width: 844, height: 390, fitW: 844, fitH: 390 });
  env.doc.body.classList.add('gn-fs');
  env.loadScript('public/js/renderers/mahjong.js');
  const mj = env.win.gameRenderers.get('mahjong-sichuan');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  mj.init(box);
  box.querySelector('#mjBoard').clientWidth = 844;
  box.querySelector('#mjBoard').clientHeight = 390;

  const s = sichuan.createState();
  s._options = { mahjongMode: 'sichuan', mj_bloodBattle: false };
  sichuan.initGame(s, 4);
  for (let i = 0; i < 4; i++) sichuan.handleMove({ type: 'void', suit: 'tong' }, s, i);
  // First render during play with a tong tile in P0's hand -> red void highlight drawn
  s.hands[0][0] = T('tong', 3);
  s.drawn = null;
  mj.render(sichuan.playerView(s, 0), box, 0, null);
  const allStrokes = env.doc._allCanvasLogs.flatMap((l) => l.strokes.map((st) => st.strokeStyle));
  assert.ok(allStrokes.includes('#e74c3c'), 'Sichuan 2D hand highlights void-suit tile in red');

  // Now win -> round end breakdown rendered
  s.hands[0] = mk([
    ['wan', 1], ['wan', 2], ['wan', 3],
    ['wan', 4], ['wan', 5], ['wan', 6],
    ['wan', 7], ['wan', 8], ['wan', 9],
    ['wan', 1], ['wan', 2], ['wan', 3],
    ['wan', 5], ['wan', 5],
  ]);
  s.phase = 'play';
  s.currentPlayer = 0;
  s.drawn = s.hands[0][13].id;
  sichuan.handleMove({ type: 'win' }, s, 0);

  const overView = sichuan.playerView(s, 0);
  overView.roundScores = [27, -9, -9, -9];
  overView.cumulativeScore = [27, -9, -9, -9];
  const mainCanvas = box.querySelector('#mjCanvas');
  box.querySelector('#mjBoard').clientWidth = 844;
  box.querySelector('#mjBoard').clientHeight = 390;
  mj.render(overView, box, 0, 0);
  mainCanvas._drawLog.fillTexts = [];
  // Advance past SETTLE_DELAY_MS (1800ms) so drawScorePanel renders
  env.advanceMs(2000);

  const texts = mainCanvas._drawLog.fillTexts.map((x) => x.text).join(' | ');
  assert.ok(texts.includes('清一色') && texts.includes('+8'), 'Sichuan breakdown item drawn: ' + texts);
  assert.ok(texts.includes('共 9番'), 'Sichuan total fan drawn: ' + texts);
  assert.equal(env.win._mjGetPlayerBreakdowns().length, 4);

  // 2. Cantonese round-end breakdown
  const envC = createEnv({ lang: 'zh', width: 390, height: 844, fitW: 360, fitH: 680 });
  envC.loadScript('public/js/renderers/mahjong.js');
  const mjC = envC.win.gameRenderers.get('mahjong-cantonese');
  const boxC = envC.doc.createElement('div');
  envC.doc.body.appendChild(boxC);
  mjC.init(boxC);

  const cs = cantonese.createState();
  cs._options = { mj_buyTiles: false };
  cantonese.initGame(cs, 4);
  mjC.render(cantonese.playerView(cs, 0), boxC, 0, null);
  cs.hands[0] = mk([
    ['wan', 1], ['wan', 2], ['wan', 3],
    ['wan', 4], ['wan', 5], ['wan', 6],
    ['wan', 7], ['wan', 8], ['wan', 9],
    ['wan', 2], ['wan', 2], ['wan', 2],
    ['wan', 5], ['wan', 5],
  ]);
  cs.phase = 'play';
  cs.currentPlayer = 0;
  cs.hasDrawn = true;
  cs.drawn = cs.hands[0][13].id;
  assert.equal(cantonese.handleMove({ type: 'win' }, cs, 0), null);

  const cView = cantonese.playerView(cs, 0);
  cView.roundScores = [27, -9, -9, -9];
  cView.cumulativeScore = [27, -9, -9, -9];
  const mainC = boxC.querySelector('#mjCanvas');
  mjC.render(cView, boxC, 0, 0);
  mainC._drawLog.fillTexts = [];
  envC.advanceMs(2000);
  const cTexts = mainC._drawLog.fillTexts.map((x) => x.text).join(' | ');
  assert.ok(cTexts.includes('清一色') && cTexts.includes('自摸'), 'Cantonese breakdown items drawn: ' + cTexts);
  assert.ok(cTexts.includes('共 9番'), 'Cantonese total fan drawn: ' + cTexts);
});

// ---- B.2 Mahjong multiple chow combinations ----

test('cantonese server: chow with multiple combinations accepts each exact option', () => {
  // Case A: P1 holds 1m, 2m, 4m, 5m; P0 discards 3m -> 3 valid chow pairs ([1m,2m], [2m,4m], [4m,5m])
  for (let optIdx = 0; optIdx < 3; optIdx++) {
    const s = cantonese.createState();
    cantonese.initGame(s, 4);
    const d3 = T('wan', 3);
    s.hands[0] = mk([['feng', 1], ['feng', 2], ['feng', 3], ['feng', 4], ['jian', 1], ['jian', 2], ['jian', 3],
      ['tong', 1], ['tong', 9], ['tiao', 1], ['tiao', 9], ['tong', 5], ['tiao', 5]]).concat([d3]);
    s.hands[1] = mk([
      ['wan', 1], ['wan', 2], ['wan', 4], ['wan', 5],
      ['tong', 2], ['tong', 3], ['tong', 4], ['tiao', 2], ['tiao', 3], ['tiao', 4], ['tong', 6], ['tong', 7], ['tong', 8],
    ]);
    s.hands[2] = mk([['tiao', 1], ['tiao', 2], ['tiao', 3], ['tiao', 4], ['tiao', 5], ['tiao', 6], ['tiao', 7], ['tiao', 8], ['tiao', 9], ['tong', 1], ['tong', 2], ['tong', 3], ['tong', 4]]);
    s.hands[3] = s.hands[2].slice();

    assert.equal(cantonese.handleMove({ type: 'discard', tileId: d3.id }, s, 0), null);
    assert.equal(s.phase, 'claim');

    const pairs = cantonese.findChowPairs(s.hands[1], d3);
    assert.equal(pairs.length, 3);
    const chosen = pairs[optIdx];
    const expectedNums = [chosen[0].n, d3.n, chosen[1].n].sort((a, b) => a - b);

    assert.equal(cantonese.handleMove({ type: 'chow', tiles: chosen.map((x) => x.id) }, s, 1), null);
    assert.equal(s.melds[1].length, 1);
    assert.equal(s.melds[1][0].type, 'chow');
    assert.deepEqual(s.melds[1][0].tiles.map((x) => x.n), expectedNums);
    assert.equal(s.hands[1].length, 11);
  }

  // Case B: overlapping pairs ([2m,3m] and [3m,5m] sharing 3m on 4m discard) must honor [3m,5m]
  const s2 = cantonese.createState();
  cantonese.initGame(s2, 4);
  const d4 = T('wan', 4);
  s2.hands[0] = mk([['feng', 1], ['feng', 2], ['feng', 3], ['feng', 4], ['jian', 1], ['jian', 2], ['jian', 3],
    ['tong', 1], ['tong', 9], ['tiao', 1], ['tiao', 9], ['tong', 5], ['tiao', 5]]).concat([d4]);
  const w2 = T('wan', 2), w3 = T('wan', 3), w5 = T('wan', 5);
  s2.hands[1] = [w2, w3, w5].concat(mk([
    ['tong', 2], ['tong', 3], ['tong', 4], ['tiao', 2], ['tiao', 3], ['tiao', 4], ['tong', 6], ['tong', 7], ['tong', 8], ['tiao', 6],
  ]));
  s2.hands[2] = mk([['tiao', 1], ['tiao', 2], ['tiao', 3], ['tiao', 4], ['tiao', 5], ['tiao', 6], ['tiao', 7], ['tiao', 8], ['tiao', 9], ['tong', 1], ['tong', 2], ['tong', 3], ['tong', 4]]);
  s2.hands[3] = s2.hands[2].slice();

  assert.equal(cantonese.handleMove({ type: 'discard', tileId: d4.id }, s2, 0), null);
  assert.equal(cantonese.handleMove({ type: 'chow', tiles: [w3.id, w5.id] }, s2, 1), null);
  assert.deepEqual(s2.melds[1][0].tiles.map((x) => x.n), [3, 4, 5], 'exact overlapping pair [3,5] picked instead of [2,3]');
  assert.ok(s2.hands[1].some((x) => x.id === w2.id), '2m remains in hand');

  // Case C: backward compatibility (empty tiles + bot move)
  const s3 = cantonese.createState();
  cantonese.initGame(s3, 4);
  const d5 = T('wan', 5);
  s3.hands[0] = mk([['feng', 1], ['feng', 2], ['feng', 3], ['feng', 4], ['jian', 1], ['jian', 2], ['jian', 3],
    ['tong', 1], ['tong', 9], ['tiao', 1], ['tiao', 9], ['tong', 5], ['tiao', 5]]).concat([d5]);
  s3.hands[1] = mk([
    ['wan', 3], ['wan', 4],
    ['tong', 2], ['tong', 3], ['tong', 4], ['tiao', 2], ['tiao', 3], ['tiao', 4], ['tong', 6], ['tong', 7], ['tong', 8], ['tiao', 6], ['tiao', 7],
  ]);
  s3.hands[2] = s2.hands[2].slice();
  s3.hands[3] = s2.hands[2].slice();
  assert.equal(cantonese.handleMove({ type: 'discard', tileId: d5.id }, s3, 0), null);
  assert.equal(cantonese.handleMove({ type: 'chow', tiles: [] }, s3, 1), null);
  assert.deepEqual(s3.melds[1][0].tiles.map((x) => x.n), [3, 4, 5]);

  // Bot move still works
  const bot = cantoneseBot.createBot(1);
  const s4 = cantonese.createState();
  cantonese.initGame(s4, 4);
  const d6 = T('wan', 6);
  s4.hands[0] = mk([['feng', 1], ['feng', 2], ['feng', 3], ['feng', 4], ['jian', 1], ['jian', 2], ['jian', 3],
    ['tong', 1], ['tong', 9], ['tiao', 1], ['tiao', 9], ['tong', 5], ['tiao', 5]]).concat([d6]);
  s4.hands[1] = mk([
    ['wan', 4], ['wan', 5],
    ['tong', 2], ['tong', 3], ['tong', 4], ['tiao', 2], ['tiao', 3], ['tiao', 4], ['tong', 6], ['tong', 7], ['tong', 8], ['tiao', 6], ['tiao', 7],
  ]);
  s4.hands[2] = s2.hands[2].slice();
  s4.hands[3] = s2.hands[2].slice();
  cantonese.handleMove({ type: 'discard', tileId: d6.id }, s4, 0);
  const bMove = bot.getMove(cantonese.playerView(s4, 1));
  assert.equal(cantonese.handleMove(bMove, s4, 1), null);
  // Also confirm Sichuan bot import works cleanly
  assert.equal(typeof sichuanBot.createBot(0).getMove, 'function');
});

test('mahjong renderer: multiple chow options open chooser and send exact pair; single option auto-submits', () => {
  const env = createEnv({ lang: 'zh', width: 390, height: 844, fitW: 360, fitH: 680 });
  env.loadScript('public/js/renderers/mahjong.js');
  const mj = env.win.gameRenderers.get('mahjong-cantonese');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  mj.init(box);

  // Multi-option chow state (P1 holds 1m,2m,4m,5m; P0 discarded 3m)
  const d3 = T('wan', 3);
  const h1 = mk([
    ['wan', 1], ['wan', 2], ['wan', 4], ['wan', 5],
    ['tong', 2], ['tong', 3], ['tong', 4], ['tiao', 2], ['tiao', 3], ['tiao', 4], ['tong', 6], ['tong', 7], ['tong', 8],
  ]);
  const multiState = {
    phase: 'claim',
    currentPlayer: 0,
    dealer: 0,
    winner: null,
    hands: [13, h1, 13, 13],
    melds: [[], [], [], []],
    discards: [[d3], [], [], []],
    wall: 50,
    lastDiscard: d3,
    claim: { tile: d3, discarder: 0, order: [1], idx: 0 },
    cumulativeScore: [0, 0, 0, 0],
    roundNumber: 1,
    _playerCount: 4,
  };
  mj.render(multiState, box, 1, null);

  assert.equal(env.win._mjFindChowOptions().length, 3);
  env.win._mjChow();
  assert.equal(env.moves.length, 0, 'multiple options must open chooser instead of auto-sending');
  const chooser = box.querySelector('#mjChowChooser');
  assert.equal(chooser.style.display, 'flex');
  assert.equal(chooser.querySelectorAll('.mj-chow-opt').length, 3);

  // Cancel closes chooser without moving
  env.win._mjChowCancel();
  assert.equal(chooser.style.display, 'none');
  assert.equal(env.moves.length, 0);

  // Pick each of the 3 combinations (1m+2m, 2m+4m, 4m+5m)
  const expectedPairs = [
    [h1[0].id, h1[1].id],
    [h1[1].id, h1[2].id],
    [h1[2].id, h1[3].id],
  ];
  for (let pi = 0; pi < expectedPairs.length; pi++) {
    env.win._mjChow();
    assert.equal(chooser.style.display, 'flex');
    env.win._mjChowPick(pi);
    assert.equal(chooser.style.display, 'none');
    assert.deepEqual(env.moves[pi], { type: 'chow', tiles: expectedPairs[pi] });
  }
  assert.equal(env.moves.length, 3);

  // Single-option chow state -> auto-submits immediately
  const d5 = T('wan', 5);
  const hSingle = mk([
    ['wan', 3], ['wan', 4],
    ['tong', 2], ['tong', 3], ['tong', 4], ['tiao', 2], ['tiao', 3], ['tiao', 4], ['tong', 6], ['tong', 7], ['tong', 8], ['tiao', 6], ['tiao', 7],
  ]);
  mj.render({
    ...multiState,
    hands: [13, hSingle, 13, 13],
    discards: [[d5], [], [], []],
    lastDiscard: d5,
    claim: { tile: d5, discarder: 0, order: [1], idx: 0 },
  }, box, 1, null);
  assert.equal(env.win._mjFindChowOptions().length, 1);
  env.win._mjChow();
  assert.equal(env.moves.length, 4);
  assert.deepEqual(env.moves[3], { type: 'chow', tiles: [hSingle[0].id, hSingle[1].id] });
});

// ---- the 胡 button follows the server's rules ----

const mjActionLabels = (box) => box.querySelector('#mjActions').querySelectorAll('button').map((b) => b.textContent);

function cantoneseTable(opts, hands, wall) {
  const s = cantonese.createState();
  s._options = Object.assign({ mj_buyTiles: false }, opts);
  cantonese.initGame(s, 4);
  s.hands = hands;
  s.wall = wall || mk([['tiao', 9], ['tiao', 9], ['feng', 4]]);
  s.currentPlayer = 0;
  s.hasDrawn = true;
  s.drawn = null;
  return s;
}

function mountCantonese() {
  const env = createEnv({ lang: 'zh', width: 390, height: 844, fitW: 360, fitH: 680 });
  env.loadScript('public/js/renderers/mahjong.js');
  const mj = env.win.gameRenderers.get('mahjong-cantonese');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  mj.init(box);
  return { env, box, show: (s, seat) => mj.render(cantonese.playerView(s, seat), box, seat, null) };
}

const junk = () => mk([
  ['wan', 2], ['wan', 5], ['wan', 8], ['tong', 2], ['tong', 5], ['tong', 8], ['tiao', 2], ['tiao', 5], ['tiao', 8],
  ['feng', 1], ['feng', 2], ['feng', 3], ['jian', 2],
]);
const PLAIN = [
  ['wan', 1], ['wan', 2], ['wan', 3], ['wan', 4], ['wan', 5], ['wan', 6], ['wan', 7], ['wan', 8], ['wan', 9],
  ['tiao', 1], ['tiao', 2], ['tiao', 3], ['tong', 5],
];

test('mahjong renderer: thirteen orphans off a discard shows the win button', () => {
  const orphans = mk([
    ['wan', 1], ['wan', 9], ['tong', 1], ['tong', 9], ['tiao', 1], ['tiao', 9],
    ['feng', 1], ['feng', 2], ['feng', 3], ['feng', 4], ['jian', 1], ['jian', 2], ['jian', 2],
  ]);
  const s = cantoneseTable({}, [junk().concat(mk([['jian', 3]])), orphans, junk(), junk()]);
  const d = s.hands[0][13];
  assert.equal(cantonese.handleMove({ type: 'discard', tileId: d.id }, s, 0), null);
  assert.deepEqual(s.claim.order, [1]);
  const { box, show } = mountCantonese();
  show(s, 1);
  assert.ok(mjActionLabels(box).includes('胡'), mjActionLabels(box).join());
});

test('mahjong renderer: a self-drawn hand under the minimum fan gets a reason, not a win button', () => {
  // 平胡 1 + 自摸 1 = 2 fan
  for (const [minFan, wins] of [[0, true], [1, true], [3, false]]) {
    const s = cantoneseTable({ mj_minFan: minFan }, [mk(PLAIN.concat([['tong', 5]])), junk(), junk(), junk()]);
    const { box, show } = mountCantonese();
    show(s, 0);
    assert.equal(mjActionLabels(box).includes('胡'), wins, 'min fan ' + minFan);
    assert.equal(box.querySelector('#mjStatus').textContent.includes('还不能胡'), !wins);
    assert.equal(cantonese.handleMove({ type: 'win' }, s, 0), wins ? null : 'mj_not_enough_fan');
  }
});

test('mahjong renderer: no kong button right after a pung', () => {
  const s = cantoneseTable({}, [mk([
    ['wan', 1], ['wan', 1], ['wan', 1], ['wan', 1], ['tong', 2], ['tong', 4], ['tong', 6], ['tiao', 3], ['tiao', 5], ['tiao', 7], ['feng', 1],
  ]), junk(), junk(), junk()]);
  s.melds[0] = [{ type: 'pung', from: 1, tiles: mk([['wan', 5], ['wan', 5], ['wan', 5]]) }];
  const { box, show } = mountCantonese();
  show(s, 0);
  assert.ok(mjActionLabels(box).includes('杠'));
  s._afterClaim = true;
  show(s, 0);
  assert.equal(mjActionLabels(box).includes('杠'), false);
});
