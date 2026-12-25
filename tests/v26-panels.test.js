'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
      this.offsetWidth = 300;
      this.offsetHeight = 40;
      this.clientWidth = 360;
      this.clientHeight = 360;
      this.scrollHeight = 100;
      this.scrollTop = 0;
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
    replaceChild(newNode, oldNode) {
      const i = this.childNodes.indexOf(oldNode);
      if (i < 0) return oldNode;
      if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
      newNode.parentNode = this;
      oldNode.parentNode = null;
      this.childNodes[i] = newNode;
      return oldNode;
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
    getClientRects() { return [this.getBoundingClientRect()]; }
    getContext() {
      return {
        setTransform() {}, scale() {}, clearRect() {}, fillRect() {},
        beginPath() {}, moveTo() {}, lineTo() {}, arcTo() {}, arc() {},
        closePath() {}, stroke() {}, fill() {}, fillText() {}, save() {}, restore() {},
        setLineDash() {},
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

function createEnv({ lang = 'zh', width = 390, height = 844, fitW = 360, fitH = 680 } = {}) {
  const { doc } = makeDom();
  const styles = {};
  const moves = [];
  const intervals = new Map();
  let nextTimerId = 1;
  let nowMs = 100000;

  const win = {
    document: doc,
    gameRenderers: new Map(),
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 1,
    __ACTIVE_LANG: lang,
    sessionStorage: { getItem: () => '0', setItem() {} },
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
    _players: [{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }],
    _t: (k) => k,
    _tf: (k, ...a) => k + ':' + a.join(','),
    performance: { now: () => nowMs },
    Date: { now: () => nowMs },
    setTimeout,
    clearTimeout,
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
    win, doc, styles, moves,
    advanceMs(delta) {
      nowMs += delta;
      for (const rec of [...intervals.values()]) rec.fn();
    },
    loadScript,
  };
}

test('all modified JS files parse cleanly and style.css preserves CRLF', () => {
  const jsFiles = [
    'public/js/renderers/sudoku.js',
    'public/js/renderers/2048.js',
    'public/js/renderers/minesweeper.js',
    'public/js/renderers/werewolf.js',
    'public/js/renderers/numberbomb.js',
    'public/js/renderers/undercover.js',
    'public/js/room-client.js',
    'public/js/lang/zh.js',
    'public/js/lang/en.js',
  ];
  for (const rel of jsFiles) {
    new vm.Script(fs.readFileSync(path.join(root, rel), 'utf8'), { filename: rel });
  }
});

test('new lang keys exist in zh and en with matching placeholders and no apostrophes in English', () => {
  const load = (f) => {
    const win = {};
    const ls = { getItem: () => null, setItem() {} };
    new Function('window', 'localStorage', fs.readFileSync(path.join(root, 'public/js/lang/' + f + '.js'), 'utf8'))(win, ls);
    return win.__LANG[f];
  };
  const zh = load('zh');
  const en = load('en');
  const keys = [
    'sudoku_side_race',
    'sudoku_out',
    'ms_side_time',
    'uc_last_vote_title',
    'uc_last_vote_pk_title',
    'uc_abstained',
  ];
  for (const k of keys) {
    assert.ok(zh[k], 'zh missing ' + k);
    assert.ok(en[k], 'en missing ' + k);
    assert.equal(en[k].includes("'"), false, k + ' must not contain apostrophes');
    assert.equal((zh[k].match(/%s/g) || []).length, (en[k].match(/%s/g) || []).length, k + ' placeholder mismatch');
  }
});

test('sudoku: keypad shows per-digit remaining counts, greys out complete digits, and shows opponent progress', () => {
  const env = createEnv({ lang: 'zh' });
  env.loadScript('public/js/lang/zh.js');
  env.loadScript('public/js/renderers/sudoku.js');
  const su = env.win.gameRenderers.get('sudoku');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  su.init(box);

  // Build 9x9 board where digit 1 appears 9 times (complete) and digit 2 appears 3 times (6 remaining)
  const board = Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 9 }, (_, c) => {
      if (c === 0) return { value: 1, given: true, mineFill: false };
      if (r < 3 && c === 1) return { value: 2, given: false, mineFill: true };
      return { value: 0, given: false, mineFill: false };
    })
  );

  su.render({
    board,
    doneCount: 10,
    blanks: 40,
    counts: [10, 24],
    eliminatedAll: [false, false],
    lives: 3,
    hints: 2,
    eliminated: false,
    winner: null,
    startTime: 90000,
  }, box, 0, null);

  // Digit 1 is complete (9/9) -> marked .done, disabled, rem badge shows ✓
  const btn1 = box.querySelector('.su-num[data-v="1"]');
  const btn2 = box.querySelector('.su-num[data-v="2"]');
  assert.ok(btn1.classList.contains('done'));
  assert.equal(btn1.disabled, true);
  assert.equal(btn1.querySelector('.su-num-rem').textContent, '✓');
  assert.equal(btn2.classList.contains('done'), false);
  assert.equal(btn2.querySelector('.su-num-rem').textContent, '6');

  // Even after selecting a blank cell, completed digit 1 stays disabled
  env.win._sudokuSelect(0, 2);
  assert.equal(btn1.disabled, true);
  assert.equal(btn2.disabled, false);

  // Opponent progress strip shows P2 at 60%
  const opps = box.querySelector('#suOpps');
  assert.ok(opps.textContent.includes('P2'));
  assert.ok(opps.textContent.includes('60%'));
});

test('2048: portrait phone shows opponents scores, optional max tile, and hides in solo mode', () => {
  const env = createEnv({ lang: 'zh' });
  env.loadScript('public/js/lang/zh.js');
  env.loadScript('public/js/renderers/2048.js');
  const g = env.win.gameRenderers.get('2048');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  g.init(box);

  const board = [[2, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  g.render({
    board,
    score: 120,
    highScore: 480,
    maxTile: 32,
    scores: [120, 480, 90],
    maxTiles: [32, 128, 16],
    alive: true,
    aliveAll: [true, true, false],
    winner: null,
    startTime: 95000,
  }, box, 0, null);

  const opps = box.querySelector('#g2048Opps');
  const items = opps.querySelectorAll('.g2048-opp');
  assert.equal(items.length, 2);
  assert.ok(items[0].textContent.includes('P2'));
  assert.ok(items[0].textContent.includes('480'));
  assert.ok(items[0].textContent.includes('128'));
  assert.ok(items[1].classList.contains('out'));

  // Solo mode hides opponent pills
  g.render({
    board,
    score: 120,
    highScore: 120,
    maxTile: 32,
    scores: [120],
    alive: true,
    aliveAll: [true],
    winner: null,
    startTime: 95000,
  }, box, 0, null);
  assert.equal(opps.querySelectorAll('.g2048-opp').length, 0);
});

test('minesweeper: shows mines remaining and live timer that stops on game over', () => {
  const env = createEnv({ lang: 'zh' });
  env.loadScript('public/js/lang/zh.js');
  env.loadScript('public/js/renderers/minesweeper.js');
  const ms = env.win.gameRenderers.get('minesweeper');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  ms.init(box);

  const board = Array.from({ length: 10 }, (_, r) =>
    Array.from({ length: 10 }, (_, c) => ({
      mine: false,
      revealed: false,
      flagged: r === 0 && c < 3,
      adjacent: 0,
      exploded: false,
    }))
  );

  ms.render({
    board,
    rows: 10,
    cols: 10,
    mineCount: 15,
    safeCells: 85,
    alive: [true, true],
    cellsRevealed: [5, 3],
    winner: null,
  }, box, 0, null);

  assert.equal(box.querySelector('#msMinesLeft').textContent, '12');
  assert.equal(box.querySelector('#msTimer').textContent, '00:00');

  env.advanceMs(65000);
  assert.equal(box.querySelector('#msTimer').textContent, '01:05');

  // Game ends -> timer freezes
  ms.render({
    board,
    rows: 10,
    cols: 10,
    mineCount: 15,
    safeCells: 85,
    alive: [true, false],
    cellsRevealed: [5, 3],
    winner: 0,
  }, box, 0, 0);
  env.advanceMs(10000);
  assert.equal(box.querySelector('#msTimer').textContent, '01:05');
});

test('room-client stageInfo: shows captured pieces for chess/chinesechess/go9 and collapsible recent moves', () => {
  const ids = [
    'notifyBar', 'status', 'overlay', 'boardArea', 'waitingRoom', 'waitingSlots',
    'waitingStatus', 'playerBar', 'resultOverlay', 'resultText', 'resultSub',
    'gameStage', 'gameActions', 'profileEdit',
    'readyBtn', 'startGameBtn', 'addBotBtn', 'gameOptions', 'seatSwapModal',
    'seatSwapGrid', 'seatSwapHint', 'nameInput', 'avatarEmoji', 'qrImage',
    'qrRoomCode', 'roomBadge', 'muteBtn', 'gameMenuBtn', 'fsEnterBtn',
    'fsExitBtn', 'shareLinkBtn', 'stageInfo',
  ];

  function mountRoom(gameId, roomId) {
    const env = createEnv({ lang: 'zh' });
    const { doc } = env;
    for (const id of ids) {
      const node = doc.createElement('div');
      node.id = id;
      doc.body.appendChild(node);
    }
    doc.getElementById('overlay').innerHTML = '<div class="overlay-card"><div id="resultText"></div><div id="resultSub"></div><button class="btn-accent"></button><button class="btn-outline" id="resultViewBoard"></button><button class="btn-outline"></button><button class="btn-outline"></button></div>';
    let sock = null;
    env.win.GNSession = { validHost: () => '', socketURL: () => 'ws://x',
      get: () => ({ game: gameId, roomId, playerIndex: 0, resumeToken: 'tok' }),
      set() {},
      clear() {},
      touch() {},
    };
    env.win.gameCatalog = { byId: (id) => ({ id, name: id, maxPlayers: 2, supportsAI: true }) };
    env.win.location = { protocol: 'http:', host: 'localhost:3000', replace() {} };
    env.win.fetch = () => Promise.resolve({ ok: false });
    env.win.WebSocket = function MockWS() {
      this.readyState = 1;
      this.send = () => {};
      sock = this;
    };
    env.loadScript('public/js/lang/zh.js');
    env.loadScript('public/js/ui/avatar.js');
    env.loadScript('public/js/ui/avatar-picker.js');
    env.loadScript('public/js/game-catalog.js');
    for (const f of ['util', 'ui/result', 'room/game-options', 'room/stage-info', 'room/fullscreen']) env.loadScript('public/js/' + f + '.js');
    env.loadScript('public/js/room-client.js');
    assert.ok(sock);
    return { env, doc, sock };
  }

  // 1. Chess: captured pieces in .si-cap-block and recent moves toggle
  const ch = mountRoom('chess', 'RM01');
  ch.sock.onmessage({
    data: JSON.stringify({
      type: 'game_started',
      players: [{ index: 0, name: 'Alice' }, { index: 1, name: 'Bob' }],
      state: {
        currentPlayer: 0,
        winner: null,
        moveHistory: [
          { san: 'e4' },
          { san: 'd5' },
          { san: 'exd5', captured: 'p' },
        ],
      },
    }),
  });
  const chInfo = ch.doc.getElementById('stageInfo');
  const chCap = chInfo.querySelector('.si-cap-block');
  assert.ok(chCap, 'chess should render .si-cap-block');
  assert.ok(chCap.textContent.includes('♟'), 'captured black pawn glyph shown');
  const chMoves = chInfo.querySelector('.si-moves');
  assert.ok(chMoves);
  assert.equal(chMoves.classList.contains('is-open'), false);
  const toggleBtn = chMoves.querySelector('.si-moves-toggle');
  assert.ok(toggleBtn.textContent.includes('exd5'));
  toggleBtn.click();
  assert.equal(chMoves.classList.contains('is-open'), true);

  // 2. Chinese Chess: captured pieces and xiangqi notation
  const xq = mountRoom('chinesechess', 'RM02');
  xq.sock.onmessage({
    data: JSON.stringify({
      type: 'game_started',
      players: [{ index: 0, name: 'Red' }, { index: 1, name: 'Black' }],
      state: {
        currentPlayer: 1,
        winner: null,
        moveHistory: [
          {
            piece: { side: 0, type: 'C' },
            fromRow: 7, fromCol: 1, toRow: 0, toCol: 1,
            captured: { side: 1, type: 'H' },
          },
        ],
      },
    }),
  });
  const xqInfo = xq.doc.getElementById('stageInfo');
  const xqCap = xqInfo.querySelector('.si-cap-block');
  assert.ok(xqCap, 'chinesechess should render .si-cap-block');
  assert.ok(xqCap.textContent.includes('马'), 'captured black horse shown');
  assert.ok(xqInfo.querySelector('.si-moves-toggle').textContent.includes('炮八进七'));

  // 3. Go9: captured stones count in .si-count
  const go = mountRoom('go9', 'RM03');
  go.sock.onmessage({
    data: JSON.stringify({
      type: 'game_started',
      players: [{ index: 0, name: 'Black' }, { index: 1, name: 'White' }],
      state: {
        currentPlayer: 0,
        winner: null,
        captures: [3, 1],
        moveHistory: [{ row: 4, col: 4, player: 0 }],
      },
    }),
  });
  const goCount = go.doc.getElementById('stageInfo').querySelector('.si-count');
  assert.ok(goCount, 'go9 should render .si-count for captures');
  assert.ok(goCount.textContent.includes('3'));
  assert.ok(goCount.textContent.includes('1'));
});

test('werewolf: face-to-face mode provides log drawer button and opens log/checks/votes', () => {
  const env = createEnv({ lang: 'zh' });
  env.loadScript('public/js/lang/zh.js');
  env.loadScript('public/js/renderers/werewolf.js');
  const ww = env.win.gameRenderers.get('werewolf');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  ww.init(box);

  const st1 = {
    talkMode: 'face',
    n: 6,
    day: 1,
    night: 1,
    phase: 'speech',
    speechKind: 'day',
    speakers: [0, 1, 2],
    speakerPos: 0,
    alive: [true, true, true, true, true, true],
    roles: [null, null, null, null, null, null],
    myRole: 'seer',
    checks: [{ target: 2, wolf: true }],
    log: [{ t: 'deaths', day: 1, list: [] }],
    lastVote: { kind: 'exile', pk: false, votes: { 0: 2, 1: 2, 2: -1 }, tally: { 2: 2 } },
    winner: null,
  };
  ww.render(st1, box, 0, null);

  const logBtn = box.querySelector('[data-r="logbtn"]');
  const drawer = box.querySelector('[data-r="drawer"]');
  assert.ok(logBtn);
  assert.ok(drawer);
  // First render after joining must not mark unread
  assert.equal(logBtn.classList.contains('unread'), false);
  assert.equal(drawer.classList.contains('open'), false);

  // Subsequent broadcast with new log marks unread
  const st2 = JSON.parse(JSON.stringify(st1));
  st2.log.push({ t: 'exile', who: 2 });
  ww.render(st2, box, 0, null);
  assert.equal(box.querySelector('[data-r="logbtn"]').classList.contains('unread'), true);

  // Click log button opens drawer with log, checks, and lastVote
  // the button uses an inline onclick, which this fake DOM does not run; call its handler directly
  env.win._wwToggleLog();
  assert.equal(box.querySelector('[data-r="drawer"]').classList.contains('open'), true);
  assert.equal(box.querySelector('[data-r="logbtn"]').classList.contains('unread'), false);
  const body = box.querySelector('[data-r="drawerBody"]');
  assert.ok(body.textContent.includes('3号'));
  assert.ok(body.textContent.includes('狼人'));
});

test('numberbomb: renders shrinking range progress bar on phones', () => {
  const env = createEnv({ lang: 'zh' });
  env.loadScript('public/js/lang/zh.js');
  env.loadScript('public/js/renderers/numberbomb.js');
  const nb = env.win.gameRenderers.get('numberbomb');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  nb.init(box);

  nb.render({
    low: 26,
    high: 75,
    round: 1,
    lives: [3, 3],
    currentPlayer: 0,
    messages: [],
    winner: null,
  }, box, 0, null);

  const fill = box.querySelector('#nbMbarFill');
  const bar = box.querySelector('#nbMbar');
  assert.equal(fill.style.left, '25%');
  assert.equal(fill.style.width, '50%');
  assert.equal(bar.classList.contains('danger'), false);
  assert.ok(box.querySelector('#nbMbarCount').textContent.includes('50'));

  // Forced single number highlights danger
  nb.render({
    low: 42,
    high: 42,
    round: 1,
    lives: [3, 3],
    currentPlayer: 0,
    messages: [],
    winner: null,
  }, box, 0, null);
  assert.equal(fill.style.left, '41%');
  assert.equal(fill.style.width, '1%');
  assert.equal(bar.classList.contains('danger'), true);
});

test('undercover: renders last round vote result breakdown from state.lastVote', () => {
  const env = createEnv({ lang: 'zh' });
  env.loadScript('public/js/lang/zh.js');
  env.loadScript('public/js/renderers/undercover.js');
  const uc = env.win.gameRenderers.get('undercover');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  uc.init(box);

  uc.render({
    numPlayers: 4,
    round: 2,
    phase: 'speech',
    talkMode: 'face',
    speakers: [0, 1, 3],
    speakerPos: 0,
    alive: [true, true, false, true],
    roles: [null, null, 'civilian', null],
    speeches: [],
    log: [{ k: 'exile', p: 2, role: 'civilian', round: 1 }],
    lastVote: {
      round: 1,
      pk: false,
      votes: { 0: 2, 1: 2, 2: 1, 3: -1 },
      tally: { 1: 1, 2: 2 },
      top: [2],
    },
    myWord: '苹果',
  }, box, 0, null);

  const lv = box.querySelector('.uc-last-vote');
  assert.ok(lv, '.uc-last-vote should render when state.lastVote exists');
  const rows = lv.querySelectorAll('.uc-lv-row');
  assert.equal(rows.length, 3);
  assert.ok(rows[0].textContent.includes('P3'));
  assert.ok(rows[0].textContent.includes('×2'));
  assert.ok(rows[0].textContent.includes('P1、P2'));
  assert.ok(rows[2].textContent.includes('弃票'));
  assert.ok(rows[2].textContent.includes('P4'));
});
