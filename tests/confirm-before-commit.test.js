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
    contains(n) {
      for (let p = n; p; p = p.parentNode) if (p === this) return true;
      return false;
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
      if (k === 'disabled') this.disabled = true;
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
    get dataset() {
      return new Proxy({}, { get: (t, k) => this.getAttribute('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())) || undefined });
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
      const event = ev || { target: this, currentTarget: this, stopPropagation() {}, preventDefault() {} };
      if (!event.target) event.target = this;
      let stopped = false;
      event.stopPropagation = () => { stopped = true; };
      for (let el = this; el && el.nodeType === 1 && !stopped; el = el.parentNode) { // bubbles like the real one
        if (typeof el.onclick === 'function') el.onclick(event);
        (el.listeners.click || []).slice().forEach((fn) => fn.call(el, event));
      }
    }
    focus() {}
    select() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 300 }; }
    getContext() {
      return {
        setTransform() {}, scale() {}, clearRect() {}, fillRect() {},
        beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
      };
    }
    _matches(sel) {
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
    closest(sel) {
      for (let p = this; p && p.nodeType === 1; p = p.parentNode) {
        if (p._matches(sel)) return p;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const selectors = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      const matchChain = (el, s) => {
        const childIdx = s.indexOf('>');
        if (childIdx >= 0) {
          const left = s.slice(0, childIdx).trim();
          const right = s.slice(childIdx + 1).trim();
          return el._matches(right) && el.parentNode && el.parentNode.nodeType === 1 && el.parentNode._matches(left);
        }
        return el._matches(s);
      };
      (function walk(el) {
        el.children.forEach((c) => {
          if (selectors.some((s) => matchChain(c, s))) out.push(c);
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
        else el.attrs[k] = v;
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
  return { doc, El };
}

function createEnv({ coarsePointer = false } = {}) {
  const { doc } = makeDom();
  const styles = {};
  const moves = [];
  const sheets = [];
  let nowMs = 100000;
  let nextTimerId = 1;
  const intervals = new Map();

  const win = {
    document: doc,
    gameRenderers: new Map(),
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 1,
    sessionStorage: { getItem: () => '0', setItem() {} },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: (q) => ({ matches: coarsePointer && q === '(pointer: coarse)' }),
    injectStylesOnce(id, css) { styles[id] = css; },
    boardFit() { return { w: 360, h: 680 }; },
    makeGameMove(data) { moves.push(JSON.parse(JSON.stringify(data))); },
    getPlayerName(i) { return 'P' + (i + 1); },
    _players: [{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }, { name: 'P4' }],
    _t: (k) => k,
    _tf: (k, ...a) => k + ':' + a.join(','),
    alert() {},
    CardUI: {
      render: (c) => '<div class="pc-card">' + (c ? c.id : 'back') + '</div>',
      group: (cards, opts) => (cards || []).map((c) => {
        const o = opts && opts.cardOpts ? opts.cardOpts(c) : {};
        return '<div class="' + (o.className || '') + '" ' + (o.attrs || '') + '>' + c.id + '</div>';
      }).join(''),
    },
    GNUI: {
      sheet(opts) {
        const s = {
          opts,
          openFlag: false,
          el: doc.createElement('div'),
          content: null,
          setContent(c) { this.content = c; },
          open() { this.openFlag = true; },
          close() { this.openFlag = false; },
          isOpen() { return this.openFlag; },
        };
        s.el.innerHTML = '<h2 class="ui-sheet-title"></h2>';
        sheets.push(s);
        return s;
      },
    },
    Date: { now: () => nowMs },
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame() {},
    setTimeout,
    clearTimeout,
    setInterval(fn, ms) {
      const id = nextTimerId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
  };
  win.window = win;

  function loadScript(rel) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInNewContext(require('./util-source'), win);
    vm.runInNewContext(code, win, { filename: rel });
  }

  return {
    win, doc, styles, moves, sheets,
    advanceMs(delta) {
      nowMs += delta;
      for (const rec of [...intervals.values()]) rec.fn();
    },
    loadScript,
  };
}

test('confirm-tap and all 7 modified renderers + lang packs parse cleanly', () => {
  const files = [
    'public/js/ui/confirm-tap.js',
    'public/js/renderers/uno.js',
    'public/js/renderers/undercover.js',
    'public/js/renderers/liarsbar.js',
    'public/js/renderers/liarsdice.js',
    'public/js/renderers/blackjack.js',
    'public/js/renderers/drawguess.js',
    'public/js/renderers/hearts.js',
    'public/js/lang/zh.js',
    'public/js/lang/en.js',
  ];
  for (const rel of files) {
    new vm.Script(fs.readFileSync(path.join(root, rel), 'utf8'), { filename: rel });
  }
  const gameHtml = fs.readFileSync(path.join(root, 'public/game.html'), 'utf8');
  assert.ok(gameHtml.indexOf('/js/ui/confirm-tap.js') > 0);
  assert.ok(gameHtml.indexOf('/js/ui/confirm-tap.js') < gameHtml.indexOf('/js/renderers/uno.js'));
});

test('lang packs provide all new confirm keys with matching placeholders and no apostrophes in English', () => {
  const load = (f) => {
    const win = {};
    const ls = { getItem: () => null, setItem() {} };
    new Function('window', 'localStorage', fs.readFileSync(path.join(root, 'public/js/lang/' + f + '.js'), 'utf8'))(win, ls);
    return win.__LANG[f];
  };
  const zh = load('zh');
  const en = load('en');
  const keys = [
    'ui_tap_again_confirm',
    'uno_forgot_title',
    'uno_forgot_body',
    'uno_call_now',
    'uc_confirm_vote',
    'uc_vote_selected_for',
    'uc_vote_selected_abstain',
    'uc_vote_selected_tag',
    'uc_abstain_selected',
    'bj_repeat_bet',
    'bj_all_in_confirm',
    'ht_tap_again_play',
  ];
  for (const k of keys) {
    assert.ok(zh[k], 'zh missing ' + k);
    assert.ok(en[k], 'en missing ' + k);
    assert.equal(en[k].includes("'"), false, k + ' must not contain apostrophes');
    assert.equal((zh[k].match(/%s/g) || []).length, (en[k].match(/%s/g) || []).length, k + ' placeholder mismatch');
  }
});

test('GNConfirmTap: two taps confirm, expiry disarms, key persists across button rebuild, no pulsing animation', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/confirm-tap.js');
  const btn = env.doc.createElement('button');
  env.doc.body.appendChild(btn);
  let count = 0;

  env.win.GNConfirmTap.bind(btn, {
    label: 'Clear',
    confirmLabel: 'Tap again',
    ms: 3000,
    key: 'k1',
    onConfirm: () => { count += 1; },
  });

  assert.equal(btn.textContent, 'Clear');
  assert.equal(btn.getAttribute('data-confirm-armed'), null);

  btn.click();
  assert.equal(count, 0);
  assert.equal(btn.getAttribute('data-confirm-armed'), '1');
  assert.ok(btn.classList.contains('gn-confirm-armed'));
  assert.match(btn.textContent, /Tap again \(3s\)/);

  // Rebinding to a rebuilt button with same key preserves armed state
  const btn2 = env.doc.createElement('button');
  env.doc.body.appendChild(btn2);
  env.advanceMs(1200);
  env.win.GNConfirmTap.bind(btn2, {
    label: 'Clear',
    confirmLabel: 'Tap again',
    ms: 3000,
    key: 'k1',
    onConfirm: () => { count += 1; },
  });
  assert.equal(btn2.getAttribute('data-confirm-armed'), '1');
  assert.match(btn2.textContent, /Tap again \(2s\)/);

  // Confirm on second tap
  btn2.click();
  assert.equal(count, 1);
  assert.equal(btn2.getAttribute('data-confirm-armed'), null);
  assert.equal(btn2.textContent, 'Clear');

  // Expiry disarms without firing
  btn2.click();
  assert.equal(btn2.getAttribute('data-confirm-armed'), '1');
  env.advanceMs(3100);
  assert.equal(count, 1);
  assert.equal(btn2.getAttribute('data-confirm-armed'), null);
  assert.equal(btn2.textContent, 'Clear');

  // No @keyframes pulsing animation in confirm-tap styles
  const css = env.styles['gn-confirm-tap-styles'] || '';
  assert.equal(/@keyframes/i.test(css), false);
});

test('uno: wild picker cancels cleanly; UNO button visible at 2 cards; last card without UNO opens sheet', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/confirm-tap.js');
  env.loadScript('public/js/ui/cards.js');
  env.loadScript('public/js/ui/card-table.js');
  env.loadScript('public/js/renderers/uno.js');
  const renderer = env.win.gameRenderers.get('uno');
  const container = env.doc.createElement('div');
  env.doc.body.appendChild(container);
  renderer.init(container);

  const st2 = {
    hands: [[{ id: 'wild-0', color: 'wild', value: 'wild' }, { id: 'red-3', color: 'red', value: '3' }], [{ id: 'b1', color: 'blue', value: '1' }]],
    discard: [{ id: 'red-5', color: 'red', value: '5' }],
    deck: [{ id: 'g1', color: 'green', value: '1' }],
    currentColor: 'red',
    currentPlayer: 0,
    drawStack: 0,
    unoCalled: [true, true],
  };
  renderer.render(st2, container, 0, null);

  const unoBtn = container.querySelector('#unoBtn');
  assert.notEqual(unoBtn.style.display, 'none');
  assert.ok(unoBtn.classList.contains('uno-btn-big'));
  assert.equal(unoBtn.textContent, 'UNO!');

  // Click wild card -> picker opens; click cancel -> closes and sends nothing
  const wildEl = container.querySelector('[data-card-id="wild-0"]');
  wildEl.click();
  const picker = container.querySelector('#unoColorPicker');
  assert.equal(picker.style.display, 'flex');
  container.querySelector('#unoColorCancel').click();
  assert.equal(picker.style.display, 'none');
  assert.equal(env.moves.length, 0);

  // Reopen wild picker and tap backdrop -> closes and sends nothing
  wildEl.click();
  assert.equal(picker.style.display, 'flex');
  picker.click({ target: picker });
  assert.equal(picker.style.display, 'none');
  assert.equal(env.moves.length, 0);

  // At 1 card with unoCalled[0] === false -> tapping card opens sheet instead of sending losing move
  const st1 = {
    hands: [[{ id: 'red-3', color: 'red', value: '3' }], [{ id: 'b1', color: 'blue', value: '1' }]],
    discard: [{ id: 'red-5', color: 'red', value: '5' }],
    deck: [],
    currentColor: 'red',
    currentPlayer: 0,
    drawStack: 0,
    unoCalled: [false, true],
  };
  renderer.render(st1, container, 0, null);
  container.querySelector('[data-card-id="red-3"]').click();
  assert.equal(env.moves.length, 0);
  assert.equal(env.sheets.length, 1);
  assert.equal(env.sheets[0].isOpen(), true);
});

test('undercover: vote requires selecting a player (or abstain) then Confirm vote', () => {
  const env = createEnv();
  env.loadScript('public/js/renderers/undercover.js');
  const renderer = env.win.gameRenderers.get('undercover');
  const container = env.doc.createElement('div');
  env.doc.body.appendChild(container);
  renderer.init(container);

  const st = {
    numPlayers: 4,
    round: 1,
    phase: 'vote',
    votePk: false,
    alive: [true, true, true, true],
    voteCandidates: [0, 1, 2, 3],
    votes: {},
    speeches: [],
    log: [],
    myWord: 'apple',
  };
  renderer.render(st, container, 0);

  const confirmBtn = container.querySelector('#ucConfirmVoteBtn');
  assert.ok(confirmBtn);
  assert.equal(confirmBtn.disabled, true);

  // Tap player 2 -> highlights seat 1 (index 1), nothing sent yet
  container.querySelector('[data-vote-pick="1"]').click();
  assert.equal(env.moves.length, 0);
  assert.ok(container.querySelector('[data-vote-seat="1"]').classList.contains('is-vote-selected'));
  assert.equal(container.querySelector('#ucConfirmVoteBtn').disabled, false);

  // Tap player 3 -> switches selection
  container.querySelector('[data-vote-pick="2"]').click();
  assert.equal(env.moves.length, 0);
  assert.ok(container.querySelector('[data-vote-seat="2"]').classList.contains('is-vote-selected'));
  assert.equal(container.querySelector('[data-vote-seat="1"]').classList.contains('is-vote-selected'), false);

  // Tap confirm -> sends vote for 2
  container.querySelector('#ucConfirmVoteBtn').click();
  assert.deepEqual(env.moves, [{ type: 'vote', target: 2 }]);
});

test('liarsbar and liarsdice: accuse/challenge requires two taps within 3s', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/confirm-tap.js');
  env.loadScript('public/js/ui/cards.js');
  env.loadScript('public/js/ui/card-table.js');
  env.loadScript('public/js/renderers/liarsbar.js');
  env.loadScript('public/js/renderers/liarsdice.js');

  const lb = env.win.gameRenderers.get('liarsbar');
  const lbBox = env.doc.createElement('div');
  env.doc.body.appendChild(lbBox);
  lb.init(lbBox);
  lb.render({
    phase: 'playing',
    currentPlayer: 0,
    themeRank: 'Q',
    alive: [true, true],
    firedShots: [0, 0],
    hands: [[{ id: 'Qs', rank: 'Q', suit: 's' }], [{ id: 'Kh', rank: 'K', suit: 'h' }]],
    pileCards: [{ id: 'x' }],
    pileClaims: [{ playerIndex: 1, claimedRank: 'Q' }],
    lastClaimant: 1,
  }, lbBox, 0, null);

  const suspectBtn = lbBox.querySelector('#lbSuspectBtn');
  suspectBtn.click();
  assert.equal(env.moves.length, 0);
  assert.equal(suspectBtn.getAttribute('data-confirm-armed'), '1');
  suspectBtn.click();
  assert.deepEqual(env.moves, [{ action: 'suspect' }]);

  env.moves.length = 0;
  const ld = env.win.gameRenderers.get('liarsdice');
  const ldBox = env.doc.createElement('div');
  env.doc.body.appendChild(ldBox);
  ld.init(ldBox);
  ld.render({
    round: 1,
    phase: 'playing',
    currentPlayer: 0,
    diceCounts: [5, 5],
    dice: [[2, 3, 4, 5, 6], []],
    currentBid: { player: 1, qty: 2, face: 4 },
    bidHistory: [{ player: 1, qty: 2, face: 4 }],
    onesWild: true,
    onesWildNow: true,
  }, ldBox, 0);

  const chalBtn = ldBox.querySelector('[data-ld-act="challenge"]');
  chalBtn.click();
  assert.equal(env.moves.length, 0);
  assert.equal(chalBtn.getAttribute('data-confirm-armed'), '1');
  chalBtn.click();
  assert.deepEqual(env.moves, [{ type: 'challenge' }]);
});

test('blackjack: all-in needs two taps and repeat last bet appears on next round', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/confirm-tap.js');
  env.loadScript('public/js/ui/card-table.js');
  env.loadScript('public/js/renderers/blackjack.js');
  const bj = env.win.gameRenderers.get('blackjack');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  bj.init(box);

  // Round 1 bet phase
  bj.render({
    playerCount: 2,
    round: 1,
    totalRounds: 10,
    phase: 'bet',
    chips: [1000, 1000],
    bets: [0, 0],
    hands: [[], []],
    doubled: [false, false],
    status: ['betting', 'betting'],
    dealerHand: [],
    currentPlayer: -1,
  }, box, 0);

  assert.equal(box.querySelector('#bj-repeat-bet-btn'), null);
  const allInBtn = box.querySelector('.bj-chip-all');
  allInBtn.click();
  assert.equal(env.moves.length, 0);
  assert.equal(allInBtn.getAttribute('data-confirm-armed'), '1');
  allInBtn.click();
  assert.deepEqual(env.moves, [{ type: 'bet', amount: 1000 }]);

  // Simulate round 1 play with $50 bet, then round 2 bet phase
  env.moves.length = 0;
  bj.render({
    playerCount: 2,
    round: 1,
    totalRounds: 10,
    phase: 'play',
    chips: [950, 950],
    bets: [50, 50],
    hands: [[{ id: 'As' }, { id: '9d' }], [{ id: 'Kh' }, { id: '7c' }]],
    doubled: [false, false],
    status: ['playing', 'playing'],
    dealerHand: [{ id: 'Td' }, null],
    currentPlayer: 0,
  }, box, 0);

  bj.render({
    playerCount: 2,
    round: 2,
    totalRounds: 10,
    phase: 'bet',
    chips: [1050, 950],
    bets: [0, 0],
    hands: [[], []],
    doubled: [false, false],
    status: ['betting', 'betting'],
    dealerHand: [],
    currentPlayer: -1,
  }, box, 0);

  const repeatBtn = box.querySelector('#bj-repeat-bet-btn');
  assert.ok(repeatBtn);
  repeatBtn.click();
  assert.deepEqual(env.moves, [{ type: 'bet', amount: 50 }]);
});

test('drawguess: clear canvas requires two taps before clearing and sending stage_clear', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/confirm-tap.js');
  env.loadScript('public/js/renderers/drawguess.js');
  const dg = env.win.gameRenderers.get('drawguess');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  dg.init(box);

  dg.render({
    mode: 'stage',
    phase: 'playing',
    round: 1,
    totalRounds: 3,
    drawerIndex: 0,
    scores: [0, 0],
    correct: [false, false],
    myTask: {
      type: 'stage',
      canDraw: true,
      word: 'cat',
      strokes: [{ color: '#000', width: 3, g: 1, pts: [{ x: 1, y: 1 }, { x: 10, y: 10 }] }],
    },
  }, box, 0, null);

  const clrBtn = box.querySelector('#dg-toolbar').querySelectorAll('button').find((b) => b.textContent === 'dg_clear');
  assert.ok(clrBtn);
  clrBtn.click();
  assert.equal(env.moves.length, 0);
  assert.equal(clrBtn.getAttribute('data-confirm-armed'), '1');
  clrBtn.click();
  assert.deepEqual(env.moves, [{ type: 'stage_clear' }]);
});

test('hearts: touch raises on 1st tap and plays on 2nd tap; mouse plays on 1st click', () => {
  const st = {
    phase: 'playing',
    round: 1,
    trickCount: 1,
    currentPlayer: 0,
    heartsBroken: true,
    scores: [0, 0, 0, 0],
    roundScores: [0, 0, 0, 0],
    currentTrick: [],
    myHand: [
      { id: '2c', rank: '2', suit: 'c' },
      { id: '5d', rank: '5', suit: 'd' },
    ],
  };

  // Touch (pointer: coarse)
  const touchEnv = createEnv({ coarsePointer: true });
  touchEnv.loadScript('public/js/ui/cards.js');
  touchEnv.loadScript('public/js/ui/card-table.js');
  touchEnv.loadScript('public/js/renderers/hearts.js');
  const htTouch = touchEnv.win.gameRenderers.get('hearts');
  const tBox = touchEnv.doc.createElement('div');
  touchEnv.doc.body.appendChild(tBox);
  htTouch.init(tBox);
  htTouch.render(st, tBox, 0, null);

  // a selection change swaps the card element, so look it up every time
  const c1 = () => tBox.querySelector('[data-id="2c"]');
  const c2 = () => tBox.querySelector('[data-id="5d"]');
  c1().click();
  assert.equal(touchEnv.moves.length, 0);
  assert.ok(c1().classList.contains('selected'));

  c2().click();
  assert.equal(touchEnv.moves.length, 0);
  assert.equal(c1().classList.contains('selected'), false);
  assert.ok(c2().classList.contains('selected'));

  c2().click();
  assert.deepEqual(touchEnv.moves, [{ card: '5d' }]);

  // Mouse (pointer: fine)
  const mouseEnv = createEnv({ coarsePointer: false });
  mouseEnv.loadScript('public/js/ui/cards.js');
  mouseEnv.loadScript('public/js/ui/card-table.js');
  mouseEnv.loadScript('public/js/renderers/hearts.js');
  const htMouse = mouseEnv.win.gameRenderers.get('hearts');
  const mBox = mouseEnv.doc.createElement('div');
  mouseEnv.doc.body.appendChild(mBox);
  htMouse.init(mBox);
  htMouse.render(st, mBox, 0, null);

  mBox.querySelector('[data-id="2c"]').click();
  assert.deepEqual(mouseEnv.moves, [{ card: '2c' }]);

  // Turning the phone rebuilds the hand without a new state: the new cards have to work too
  const five = mBox.querySelector('[data-id="5d"]');
  five.outerHTML = mouseEnv.win.CardUI.render(st.myHand[1], { className: 'pc-selectable' });
  mBox.querySelector('[data-id="5d"]').click();
  assert.deepEqual(mouseEnv.moves.slice(1), [{ card: '5d' }]);
});

test('doudizhu: hints only offer bombs that beat the table, and a refused play keeps the selection', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/cards.js');
  env.loadScript('public/js/renderers/doudizhu.js');
  const ddz = require('../games/doudizhu');
  const four = (r) => ['s', 'h', 'c', 'd'].map((suit) => ({ rank: r, suit, id: r + suit }));
  const table = (cards) => ({ lastPlay: { player: 1, cards, play: ddz.detectType(cards) } });
  const base = { phase: 'playing', currentPlayer: 0, landlord: 1, hands: [four('5').concat(four('9')), [], []] };
  env.win.sessionStorage = { getItem: () => '0' };
  const r = env.win.gameRenderers.get('doudizhu');
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  r.init(box);
  const state = Object.assign({}, base, table(four('7')));
  r.render(state, box, 0, null);
  env.win._ddzHint();
  env.win._ddzPlay();
  const nines = ['9c', '9d', '9h', '9s'];
  assert.deepEqual(env.moves[0].cards.slice().sort(), nines);
  env.win._ddzPlay(); // the server said no and sent no new state
  assert.deepEqual(env.moves[1].cards.slice().sort(), nines);
  // nothing beats the rocket
  env.win._ddzReset();
  const rocket = [{ rank: '小王', suit: '', id: 'SJ' }, { rank: '大王', suit: '', id: 'BJ' }];
  r.render(Object.assign({}, base, table(rocket)), box, 0, null);
  env.win._ddzHint();
  env.win._ddzPlay();
  assert.equal(env.moves.length, 2);
});
