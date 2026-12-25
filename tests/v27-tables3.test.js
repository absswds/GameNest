'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const bjGame = require('../games/blackjack');
const ldGame = require('../games/liarsdice');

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
        const attrList = [];
        if (n.id) attrList.push(`id="${n.id}"`);
        if (n.className) attrList.push(`class="${n.className}"`);
        for (const [k, v] of Object.entries(n.attrs)) attrList.push(`${k}="${v}"`);
        if (n.disabled) attrList.push('disabled');
        const open = attrList.length ? `<${tag} ${attrList.join(' ')}>` : `<${tag}>`;
        return `${open}${n.innerHTML}</${tag}>`;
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

function createEnv({ lang = 'zh', reducedMotion = true } = {}) {
  const { doc } = makeDom();
  const styles = {};
  const moves = [];
  const motionCalls = [];
  const sfxCalls = [];
  let nowMs = 100000;
  let nextTimerId = 1;
  const intervals = new Map();

  const win = {
    document: doc,
    gameRenderers: new Map(),
    innerWidth: 375,
    innerHeight: 812,
    __ACTIVE_LANG: lang,
    sessionStorage: { getItem: () => '0', setItem() {} },
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: reducedMotion }),
    injectStylesOnce(id, css) { styles[id] = css; },
    makeGameMove(data) { moves.push(plain(data)); },
    _players: [
      { index: 0, name: 'Alice', avatar: '🦊' },
      { index: 1, name: '<img src=x>', avatar: '🐼' },
      { index: 2, name: 'Carol', isBot: true },
      { index: 3, name: 'Dave', avatar: '🐸' },
      { index: 4, name: 'Eve', avatar: '🦉' },
      { index: 5, name: 'Frank', avatar: '🐯' },
    ],
    getPlayerName(i) {
      return (win._players && win._players[i] && win._players[i].name) || ('P' + (i + 1));
    },
    showToast() {},
    GNSfx: { play(name) { sfxCalls.push(name); } },
    GNHaptics: { play() {} },
    Motion: {
      pop(el) { motionCalls.push(['pop', el.className]); },
      announce(msg) { motionCalls.push(['announce', msg]); },
      reduced() { return reducedMotion; },
    },
    Date: { now: () => nowMs },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval(fn, ms) {
      const id = nextTimerId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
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

  return { win, doc, styles, moves, motionCalls, sfxCalls, loadScript, setNow: (ms) => { nowMs = ms; } };
}

test('blackjack and liarsdice renderers parse cleanly and new lang keys are valid without English apostrophes', () => {
  for (const rel of ['public/js/renderers/blackjack.js', 'public/js/renderers/liarsdice.js']) {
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
  for (const k of ['bj_round_n', 'bj_bet_label', 'bj_waiting_bets', 'bj_spectating', 'ld_bid_unit', 'ld_spectating']) {
    assert.ok(zh[k], 'zh missing ' + k);
    assert.ok(en[k], 'en missing ' + k);
    assert.equal(en[k].includes("'"), false, k + ' must not contain apostrophes');
    assert.equal((zh[k].match(/%s/g) || []).length, (en[k].match(/%s/g) || []).length, k + ' placeholder mismatch');
  }
});

test('blackjack: CardTable green felt renders all phases (6 players), preserves moves, hides hole card, supports spectator, skips rebuild', () => {
  const env = createEnv({ lang: 'zh', reducedMotion: true });
  env.loadScript('public/js/renderers/blackjack.js');
  const bj = env.win.gameRenderers.get('blackjack');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  bj.init(box);

  const rootEl = box.querySelector('#bjWrap');
  assert.ok(rootEl && rootEl.classList.contains('ct') && rootEl.classList.contains('th-green'));

  // 1. Bet phase (6 players)
  const s = bjGame.createState();
  bjGame.initGame(s, 6);
  const viewBet = bjGame.playerView(s, 0);
  bj.render(viewBet, box, 0, viewBet.winner);

  assert.equal(box.querySelectorAll('.ct-seat').length, 5, '5 opponent seats around table');
  assert.equal(box.querySelectorAll('img').length, 0, 'escapes <img src=x> in player name');
  assert.ok(box.querySelector('.ct-status').classList.contains('is-mine'));

  // Chip $50 bet sends { type: 'bet', amount: 50 }
  const chip50 = box.querySelector('[data-bet="50"]');
  assert.ok(chip50);
  chip50.click();
  assert.deepEqual(env.moves, [{ type: 'bet', amount: 50 }]);

  // 2. Play phase — my turn vs hidden dealer hole card
  env.moves.length = 0;
  for (let i = 0; i < 6; i++) {
    assert.equal(bjGame.handleMove({ type: 'bet', amount: 50 }, s, i), null);
  }
  // Ensure all players have deterministic non-Kd cards and dealer hole card is Kd
  for (let i = 0; i < 6; i++) {
    s.hands[i] = [{ rank: '9', suit: 's', id: '9s' }, { rank: '2', suit: 'h', id: '2h' }];
    s.status[i] = 'playing';
  }
  s.dealerHand = [{ rank: '6', suit: 'c', id: '6c' }, { rank: 'K', suit: 'd', id: 'Kd' }];
  s.dealerRevealed = false;
  s.phase = 'play';
  s.currentPlayer = 0;

  const viewPlay0 = bjGame.playerView(s, 0);
  bj.render(viewPlay0, box, 0, viewPlay0.winner);

  // Hole card 'Kd' must NOT appear anywhere in HTML
  const htmlPlay = box.innerHTML;
  assert.equal(htmlPlay.includes('Kd'), false, 'dealer hole card id must not appear in HTML');
  assert.equal(box.querySelectorAll('#bj-dealer-cards .pc-back').length, 1, 'dealer hole card renders as pc-back');

  // Re-render identical state -> skips innerHTML rebuild on center & seats
  const centerChildBefore = box.querySelector('.ct-center').firstChild;
  const seatsChildBefore = box.querySelector('.ct-seats').firstChild;
  bj.render(viewPlay0, box, 0, viewPlay0.winner);
  assert.equal(box.querySelector('.ct-center').firstChild, centerChildBefore);
  assert.equal(box.querySelector('.ct-seats').firstChild, seatsChildBefore);

  // Reduced motion -> no pc-deal class, no Motion.pop calls
  assert.equal(box.querySelectorAll('.pc-deal').length, 0);
  assert.equal(env.motionCalls.length, 0);

  // "轮到你行动" appears only once (in .ct-status)
  const turnMatches = box.textContent.match(/轮到你行动/g) || [];
  assert.equal(turnMatches.length, 1);

  // Hit / Double / Stand moves match old format
  box.querySelector('[data-act="hit"]').click();
  box.querySelector('[data-act="double"]').click();
  box.querySelector('[data-act="stand"]').click();
  assert.deepEqual(env.moves, [{ type: 'hit' }, { type: 'double' }, { type: 'stand' }]);

  // 3. Play phase — another player's turn
  s.currentPlayer = 2;
  const viewOther = bjGame.playerView(s, 0);
  bj.render(viewOther, box, 0, viewOther.winner);
  assert.equal(box.querySelector('.ct-status').classList.contains('is-mine'), false);
  assert.equal(box.querySelector('.ct-actions').children.length, 0);
  const activeSeats = box.querySelectorAll('.ct-seat.is-active');
  assert.equal(activeSeats.length, 1);
  assert.equal(activeSeats[0].getAttribute('data-seat'), '2');

  // 4. Settle phase
  env.moves.length = 0;
  s.phase = 'settle';
  s.dealerRevealed = true;
  s.currentPlayer = -1;
  s.continueReady = [false, false, false, false, false, false];
  s.lastResults = Array.from({ length: 6 }, () => ({ outcome: 'win', bet: 50, payout: 100, net: 50, total: 20, label: '20', doubled: false }));
  const viewSettle = bjGame.playerView(s, 0);
  bj.render(viewSettle, box, 0, viewSettle.winner);
  assert.ok(box.innerHTML.includes('Kd'), 'revealed hole card shown in settle phase');
  const nextBtn = box.querySelector('#bj-next-btn');
  assert.ok(nextBtn && !nextBtn.disabled);
  nextBtn.click();
  assert.deepEqual(env.moves, [{ type: 'next' }]);

  // 5. Game over phase
  s.phase = 'over';
  s.winner = 0;
  const viewOver = bjGame.playerView(s, 0);
  bj.render(viewOver, box, 0, viewOver.winner);
  assert.equal(box.querySelector('.ct-actions').children.length, 0);

  // 6. Spectator (-1 and undefined)
  for (const specIdx of [-1, undefined]) {
    const specView = bjGame.playerView(s, specIdx);
    bj.render(specView, box, specIdx, specView.winner);
    assert.equal(box.querySelectorAll('.ct-seat').length, 6, 'spectator sees all 6 seats');
    assert.equal(box.querySelector('.ct-hand').children.length, 0);
    assert.equal(box.querySelector('.ct-actions').children.length, 0);
    assert.equal(box.querySelectorAll('img').length, 0);
  }
});

test('liarsdice: CardTable mahogany tavern renders all phases (6 players), hides opponent dice, preserves moves & sfx, supports spectator', () => {
  const env = createEnv({ lang: 'zh', reducedMotion: true });
  env.loadScript('public/js/renderers/liarsdice.js');
  const ld = env.win.gameRenderers.get('liarsdice');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  ld.init(box);

  const rootEl = box.querySelector('#ldWrap');
  assert.ok(rootEl && rootEl.classList.contains('ct') && rootEl.classList.contains('th-mahogany'));

  // 1. Playing phase — my turn (6 players), with opponent hidden dice sentinel check
  const s = ldGame.createState();
  ldGame.initGame(s, 6);
  s.dice = [
    [2, 3, 4, 5, 6],
    [1, 1, 1, 1, 1],
    [6, 6, 6, 6, 6],
    [2, 2, 2, 2, 2],
    [3, 3, 3, 3, 3],
    [4, 4, 4, 4, 4],
  ];
  s.currentPlayer = 0;
  s.currentBid = { qty: 3, face: 4, player: 1 };
  s.bidHistory = [{ qty: 2, face: 3, player: 5 }, { qty: 3, face: 4, player: 1 }];

  const view0 = ldGame.playerView(s, 0);
  // Opponent dice in playerView are all null
  assert.deepEqual(plain(view0.dice[1]), [null, null, null, null, null]);

  ld.render(view0, box, 0, view0.winner);
  assert.equal(box.querySelectorAll('.ct-seat').length, 5, '5 opponent seats');
  assert.equal(box.querySelectorAll('img').length, 0, 'escapes <img src=x> in player name');
  assert.ok(box.querySelector('.ct-status').classList.contains('is-mine'));
  assert.ok(box.querySelector('.ld-bid-card'), 'shows current bid card');
  assert.equal(box.querySelectorAll('.ld-my-dice .ld-die').length, 5, 'renders only own 5 dice');
  // Must not render opponent dice inside seats or elsewhere during playing
  assert.equal(box.querySelectorAll('.ct-seat .ld-die--sm').length, 0);
  assert.equal(box.querySelectorAll('.ld-reveal-grid').length, 0);

  // Re-render identical state -> skips innerHTML rebuild on center & seats
  const centerFirst = box.querySelector('.ct-center').firstChild;
  const seatsFirst = box.querySelector('.ct-seats').firstChild;
  ld.render(view0, box, 0, view0.winner);
  assert.equal(box.querySelector('.ct-center').firstChild, centerFirst);
  assert.equal(box.querySelector('.ct-seats').firstChild, seatsFirst);

  // Stepper + face picker + Bid button sends exact move
  box.querySelector('[data-ld-face="5"]').click();
  box.querySelector('[data-ld-step="1"]').click();
  box.querySelector('[data-ld-act="bid"]').click();
  assert.deepEqual(env.moves, [{ type: 'bid', qty: 4, face: 5 }]);

  // Challenge button requires 2 taps and sends { type: 'challenge' }
  env.moves.length = 0;
  const chalBtn = box.querySelector('[data-ld-act="challenge"]');
  chalBtn.click();
  assert.equal(env.moves.length, 0);
  chalBtn.click();
  assert.deepEqual(env.moves, [{ type: 'challenge' }]);

  // 2. Playing phase — other player's turn
  s.currentPlayer = 3;
  const viewOther = ldGame.playerView(s, 0);
  ld.render(viewOther, box, 0, viewOther.winner);
  assert.equal(box.querySelector('.ct-status').classList.contains('is-mine'), false);
  assert.equal(box.querySelector('[data-ld-act="bid"]').disabled, true);
  assert.equal(box.querySelector('[data-ld-act="challenge"]').disabled, true);
  const activeSeat = box.querySelectorAll('.ct-seat.is-active');
  assert.equal(activeSeat.length, 1);
  assert.equal(activeSeat[0].getAttribute('data-seat'), '3');

  // 3. Reveal phase (开骰揭晓)
  env.moves.length = 0;
  s.currentPlayer = 0;
  assert.equal(ldGame.handleMove({ type: 'challenge' }, s, 0), null);
  const viewReveal = ldGame.playerView(s, 0);
  ld.render(viewReveal, box, 0, viewReveal.winner);
  assert.ok(box.querySelector('.ld-reveal-grid'), 'reveal grid placed inside CardTable');
  assert.ok(box.querySelectorAll('.ld-reveal-row--loser').length === 1);
  assert.ok(box.querySelectorAll('.ld-reveal-row .ld-die--match, .ld-reveal-row .ld-die--wild').length >= 1);
  // Motion.reduced() is true -> no Motion.announce or Motion.pop called
  assert.equal(env.motionCalls.length, 0);

  const nextBtn = box.querySelector('[data-ld-act="next"]');
  assert.ok(nextBtn && !nextBtn.disabled);
  nextBtn.click();
  assert.deepEqual(env.moves, [{ type: 'next' }]);

  // 4. Ended phase (一局结束)
  s.phase = 'ended';
  s.winner = 0;
  const viewEnd = ldGame.playerView(s, 0);
  ld.render(viewEnd, box, 0, viewEnd.winner);
  assert.equal(box.querySelector('.ct-actions').children.length, 0);

  // 5. Spectator (-1 and undefined)
  for (const specIdx of [-1, undefined]) {
    const specView = ldGame.playerView(s, specIdx);
    ld.render(specView, box, specIdx, specView.winner);
    assert.equal(box.querySelectorAll('.ct-seat').length, 6, 'spectator sees all 6 seats');
    assert.equal(box.querySelector('.ct-hand').children.length, 0);
    assert.equal(box.querySelector('.ct-actions').children.length, 0);
    assert.equal(box.querySelectorAll('img').length, 0);
  }
});
