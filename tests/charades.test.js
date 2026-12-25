'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const chd = require('../games/charades');
const wordsLib = require('../games/lib/charades-words');
const botMod = require('../bots/charades');
const serverZh = require('../lang/server-zh');
const serverEn = require('../lang/server-en');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function startGame(n = 3, opts = {}, lang = 'zh') {
  const s = chd.createState();
  s._options = opts;
  s._lang = lang;
  chd.initGame(s, n);
  return s;
}

describe('charades word bank', () => {
  it('has 6 categories with >= 60 unique ZH and >= 60 unique EN words each', () => {
    assert.deepEqual(
      wordsLib.CATEGORIES.slice().sort(),
      ['action', 'animal', 'food', 'job', 'life', 'place']
    );
    const allZh = new Set();
    const allEn = new Set();
    for (const cat of wordsLib.CATEGORIES) {
      const pack = wordsLib.PACKS[cat];
      assert.ok(pack && Array.isArray(pack.zh) && Array.isArray(pack.en), cat + ' exists');
      assert.ok(pack.zh.length >= 60, `${cat}.zh has >= 60 words (${pack.zh.length})`);
      assert.ok(pack.en.length >= 60, `${cat}.en has >= 60 words (${pack.en.length})`);
      assert.equal(new Set(pack.zh).size, pack.zh.length, `${cat}.zh has no duplicates`);
      assert.equal(new Set(pack.en).size, pack.en.length, `${cat}.en has no duplicates`);
      for (const w of pack.zh) allZh.add(w);
      for (const w of pack.en) {
        assert.equal(w.includes("'"), false, `${cat}.en word "${w}" has no apostrophe`);
        allEn.add(w);
      }
    }
    assert.ok(allZh.size >= 360, 'global ZH pool has >= 360 unique words');
    assert.ok(allEn.size >= 360, 'global EN pool has >= 360 unique words');
  });

  it('does not repeat words before exhausting the pack and reshuffles safely', () => {
    const s = startGame(2, { charadesPack: 'animal', charadesRounds: 1 }, 'en');
    assert.equal(chd.handleMove({ type: 'start' }, s, 0), null);
    const packSize = wordsLib.PACKS.animal.en.length;
    const seen = new Set();
    for (let i = 0; i < packSize; i++) {
      assert.equal(seen.has(s._currentWord), false, `word #${i} should not repeat before reshuffle`);
      seen.add(s._currentWord);
      assert.equal(chd.handleMove({ type: 'correct', n: s.wordIndex, by: 1 }, s, 0), null);
    }
    assert.equal(seen.size, packSize);
    const beforeLast = s._lastWord;
    assert.equal(chd.handleMove({ type: 'skip', n: s.wordIndex }, s, 0), null);
    assert.equal(typeof s._currentWord, 'string');
    assert.ok(s._currentWord.length > 0);
    assert.notEqual(s._currentWord, beforeLast);
  });
});

describe('charades new rules, options, permissions, scoring, and timeouts', () => {
  it('validates room options, uses new defaults, and falls back table -> act', () => {
    const def = startGame(2);
    assert.equal(def.turnTime, 90);
    assert.equal(def.totalRounds, 1);
    assert.equal(def.pack, 'mix');
    assert.equal(def.holdMode, 'act');
    assert.equal(def.talkMode, 'talk');
    assert.equal(def.lead, 0);
    assert.equal(Object.prototype.hasOwnProperty.call(def, 'guesser'), false);

    const custom = startGame(3, {
      turnTime: 120,
      charadesRounds: 3,
      charadesPack: 'food',
      charadesHold: 'forehead',
      charadesTalk: 'mime',
    }, 'en');
    assert.equal(custom.turnTime, 120);
    assert.equal(custom.totalRounds, 3);
    assert.equal(custom.pack, 'food');
    assert.equal(custom.holdMode, 'forehead');
    assert.equal(custom.talkMode, 'mime');
    assert.equal(custom.totalTurns, 9);

    const tableFallback = startGame(2, { charadesHold: 'table' });
    assert.equal(tableFallback.holdMode, 'act');

    const bad = startGame(2, {
      turnTime: 30,
      charadesRounds: 9,
      charadesPack: 'unknown_pack',
      charadesHold: 'ceiling',
      charadesTalk: 'shout',
    });
    assert.equal(bad.turnTime, 90);
    assert.equal(bad.totalRounds, 1);
    assert.equal(bad.pack, 'mix');
    assert.equal(bad.holdMode, 'act');
    assert.equal(bad.talkMode, 'talk');
  });

  it('enforces lead-only start/score/skip/next in act and returns valid i18n keys', () => {
    const s = startGame(4);
    assert.equal(s.phase, 'ready');
    assert.equal(s.lead, 0);

    // Non-lead cannot start
    const errNonLeadStart = chd.handleMove({ type: 'start' }, s, 1);
    assert.equal(errNonLeadStart, 'chd_lead_only');
    assert.ok(serverZh[errNonLeadStart] && serverEn[errNonLeadStart]);

    assert.equal(chd.handleMove({ type: 'correct', n: 0, by: 1 }, s, 0), 'chd_wrong_phase');
    assert.equal(chd.handleMove({ type: 'next' }, s, 0), 'chd_wrong_phase');
    assert.equal(chd.handleMove({ type: 'fix', i: 0, by: 1 }, s, 0), 'chd_wrong_phase');
    assert.equal(chd.handleMove({ type: 'start' }, s, 9), 'chd_invalid_player');
    assert.equal(chd.handleMove({}, s, 0), 'chd_invalid_move');

    // Lead starts
    assert.equal(chd.handleMove({ type: 'start' }, s, 0), null);
    assert.equal(s.phase, 'play');
    assert.equal(chd.handleMove({ type: 'start' }, s, 0), 'chd_wrong_phase');

    // Non-lead cannot score or skip in act
    assert.equal(chd.handleMove({ type: 'correct', n: 0, by: 2 }, s, 1), 'chd_lead_only');
    assert.equal(chd.handleMove({ type: 'skip', n: 0 }, s, 2), 'chd_lead_only');

    // by = lead or out of range refused
    const errSelf = chd.handleMove({ type: 'correct', n: 0, by: 0 }, s, 0);
    assert.equal(errSelf, 'chd_invalid_guesser');
    assert.ok(serverZh[errSelf] && serverEn[errSelf]);
    assert.equal(chd.handleMove({ type: 'correct', n: 0, by: -1 }, s, 0), 'chd_invalid_guesser');
    assert.equal(chd.handleMove({ type: 'correct', n: 0, by: 4 }, s, 0), 'chd_invalid_guesser');
    assert.equal(chd.handleMove({ type: 'correct', n: 0, by: null }, s, 0), 'chd_invalid_guesser');
    assert.equal(chd.handleMove({ type: 'correct', n: 0 }, s, 0), 'chd_invalid_guesser');

    // Lead scores for seat 2 -> both lead (0) and guesser (2) get +1
    const firstWord = s._currentWord;
    assert.equal(chd.handleMove({ type: 'correct', n: 0, by: 2 }, s, 0), null);
    assert.deepEqual(s.scores, [1, 0, 1, 0]);
    assert.equal(s.wordIndex, 1);
    assert.deepEqual(s.turnWords[0], { word: firstWord, result: 'correct', by: 2 });

    // Stale or future n refused without mutating state
    const snapBefore = JSON.stringify(s);
    assert.equal(chd.handleMove({ type: 'correct', n: 0, by: 1 }, s, 0), 'chd_stale_word');
    assert.equal(chd.handleMove({ type: 'skip', n: 0 }, s, 0), 'chd_stale_word');
    assert.equal(chd.handleMove({ type: 'correct', n: 99, by: 1 }, s, 0), 'chd_stale_word');
    assert.equal(JSON.stringify(s), snapBefore);

    // Skip gives no points and sets by: null
    const secondWord = s._currentWord;
    assert.equal(chd.handleMove({ type: 'skip', n: 1 }, s, 0), null);
    assert.deepEqual(s.scores, [1, 0, 1, 0]);
    assert.deepEqual(s.turnWords[1], { word: secondWord, result: 'skip', by: null });

    // Move to review: toggle is refused in act, next is lead-only
    chd.onTimeout(s);
    assert.equal(s.phase, 'review');
    assert.equal(chd.handleMove({ type: 'toggle', i: 0 }, s, 0), 'chd_invalid_move');
    assert.equal(chd.handleMove({ type: 'next' }, s, 1), 'chd_lead_only');
    assert.equal(chd.handleMove({ type: 'next' }, s, 0), null);
    assert.equal(s.phase, 'ready');
    assert.equal(s.lead, 1);
  });

  it('fixes points in act review between players and to/from nobody without negative scores', () => {
    const s = startGame(3);
    chd.handleMove({ type: 'start' }, s, 0);
    chd.handleMove({ type: 'correct', n: 0, by: 1 }, s, 0); // scores: [1, 1, 0]
    chd.handleMove({ type: 'skip', n: 1 }, s, 0);
    chd.onTimeout(s);
    assert.equal(s.phase, 'review');
    assert.deepEqual(s.scores, [1, 1, 0]);
    assert.equal(s.turnCorrect, 1);

    // Reassign word 0 from seat 1 to seat 2
    assert.equal(chd.handleMove({ type: 'fix', i: 0, by: 2 }, s, 0), null);
    assert.deepEqual(s.scores, [1, 0, 1]);
    assert.equal(s.turnCorrect, 1);
    assert.equal(s.turnWords[0].result, 'correct');
    assert.equal(s.turnWords[0].by, 2);

    // Reassign word 0 to nobody (null) -> lead and seat 2 lose 1, no negative
    assert.equal(chd.handleMove({ type: 'fix', i: 0, by: null }, s, 1), null);
    assert.deepEqual(s.scores, [0, 0, 0]);
    assert.equal(s.turnCorrect, 0);
    assert.equal(s.turnWords[0].result, 'skip');
    assert.equal(s.turnWords[0].by, null);

    // Re-fixing to null stays at 0 (never negative)
    assert.equal(chd.handleMove({ type: 'fix', i: 0, by: null }, s, 0), null);
    assert.deepEqual(s.scores, [0, 0, 0]);

    // Fix skipped word 1 to seat 1 -> both lead and seat 1 get +1
    assert.equal(chd.handleMove({ type: 'fix', i: 1, by: 1 }, s, 0), null);
    assert.deepEqual(s.scores, [1, 1, 0]);
    assert.equal(s.turnCorrect, 1);
    assert.equal(s.turnWords[1].result, 'correct');
    assert.equal(s.turnWords[1].by, 1);

    // Reject invalid index / invalid guesser
    assert.equal(chd.handleMove({ type: 'fix', i: 9, by: 1 }, s, 0), 'chd_invalid_index');
    assert.equal(chd.handleMove({ type: 'fix', i: -1, by: 1 }, s, 0), 'chd_invalid_index');
    assert.equal(chd.handleMove({ type: 'fix', i: 0, by: 0 }, s, 0), 'chd_invalid_guesser');
    assert.equal(chd.handleMove({ type: 'fix', i: 0, by: 5 }, s, 0), 'chd_invalid_guesser');
  });

  it('keeps forehead mode working (anyone scores/toggles, start and next lead-only)', () => {
    const s = startGame(3, { charadesHold: 'forehead', turnTime: 60, charadesRounds: 1 });
    assert.equal(chd.handleMove({ type: 'start' }, s, 1), 'chd_lead_only');
    assert.equal(chd.handleMove({ type: 'start' }, s, 0), null);
    assert.equal(s.phase, 'play');

    // Anyone seated can score/skip in forehead mode
    assert.equal(chd.handleMove({ type: 'correct', n: 0 }, s, 1), null);
    assert.equal(chd.handleMove({ type: 'skip', n: 1 }, s, 2), null);
    assert.deepEqual(s.scores, [1, 0, 0]);

    chd.onTimeout(s);
    assert.equal(s.phase, 'review');
    assert.equal(chd.handleMove({ type: 'fix', i: 0, by: 1 }, s, 0), 'chd_invalid_move');
    assert.equal(chd.handleMove({ type: 'toggle', i: 0 }, s, 2), null);
    assert.deepEqual(s.scores, [0, 0, 0]);
    assert.equal(chd.handleMove({ type: 'toggle', i: 1 }, s, 1), null);
    assert.deepEqual(s.scores, [1, 0, 0]);

    assert.equal(chd.handleMove({ type: 'next' }, s, 1), 'chd_lead_only');
    assert.equal(chd.handleMove({ type: 'next' }, s, 0), null);
    assert.equal(s.phase, 'ready');
    assert.equal(s.lead, 1);

    // Timeout advances independently of host/lead
    chd.onTimeout(s); // ready -> play
    assert.equal(s.phase, 'play');
    chd.onTimeout(s); // play -> review
    assert.equal(s.phase, 'review');
    chd.onTimeout(s); // review -> ready (seat 2)
    assert.equal(s.lead, 2);
  });

  it('plays full games with 2, 5 and 12 players and resolves tied winners', () => {
    for (const n of [2, 5, 12]) {
      const s = startGame(n, { charadesRounds: 2, turnTime: 60 });
      for (let turn = 0; turn < n * 2; turn++) {
        assert.equal(s.phase, 'ready');
        const lead = turn % n;
        assert.equal(s.lead, lead);
        assert.equal(chd.handleMove({ type: 'start' }, s, lead), null);
        assert.equal(s.phase, 'play');
        const guesser = (lead + 1) % n;
        assert.equal(chd.handleMove({ type: 'correct', n: 0, by: guesser }, s, lead), null);
        assert.equal(chd.handleMove({ type: 'skip', n: 1 }, s, lead), null);
        chd.onTimeout(s);
        assert.equal(s.phase, 'review');
        assert.equal(chd.handleMove({ type: 'next' }, s, lead), null);
      }
      assert.equal(s.phase, 'over');
      assert.equal(chd.getPhaseDeadline(s), 0);
      assert.deepEqual(chd.getPendingActors(s), []);
      // Every player led twice (+2) and guessed twice (+2) -> all tied at 4
      assert.deepEqual(s.scores, Array(n).fill(4));
      assert.equal(s.winners.length, n);
      assert.equal(chd.handleMove({ type: 'next' }, s, 0), 'g_game_over');
    }
  });
});

describe('charades playerView privacy', () => {
  it('never throws before initGame and hides deck from everyone', () => {
    const raw = chd.createState();
    const waitView = chd.playerView(raw, 0);
    assert.equal(waitView.phase, 'waiting');
    assert.equal(chd.playerView(null, 0).phase, 'waiting');
    assert.equal(chd.playerView(undefined, -1).phase, 'waiting');

    const s = startGame(3, { charadesHold: 'forehead', charadesPack: 'animal' });
    chd.handleMove({ type: 'start' }, s, 0);
    const v0 = chd.playerView(s, 0);
    assert.equal(v0.currentWord, s._currentWord);
    assert.equal(v0._deck, undefined);
    assert.equal(v0._fullPool, undefined);
    assert.equal(v0._currentWord, undefined);
    assert.equal(v0.guesser, undefined);
    const nextDeckWord = s._deck[s._deckPos];
    assert.equal(JSON.stringify(v0).includes(nextDeckWord), false, 'future deck words must not leak');
  });

  it('never leaks currentWord to non-leads or spectators in act across all phases', () => {
    const s = startGame(4, { charadesHold: 'act', charadesPack: 'food' }, 'en');

    // Ready phase
    for (const seat of [0, 1, 2, 3, -1]) {
      const v = chd.playerView(s, seat);
      assert.equal(v.currentWord, null);
      assert.equal(v.wordLength, 0);
      assert.equal(v.guesser, undefined);
    }

    // Play phase: word 0
    chd.handleMove({ type: 'start' }, s, 0);
    const secret0 = s._currentWord;
    assert.ok(secret0 && secret0.length > 0);

    const leadView0 = chd.playerView(s, 0);
    assert.equal(leadView0.currentWord, secret0);

    for (const seat of [1, 2, 3, -1]) {
      const v = chd.playerView(s, seat);
      assert.equal(v.currentWord, null);
      assert.equal(v.wordLength, Array.from(secret0.replace(/\s+/g, '')).length);
      assert.equal(v.pack, 'food');
      assert.equal(v.wordIndex, 0);
      assert.equal(JSON.stringify(v).includes(secret0), false, `secret0 leaked to seat ${seat}`);
    }

    // Finish word 0 (now in turnWords), draw word 1 (secret1)
    chd.handleMove({ type: 'correct', n: 0, by: 1 }, s, 0);
    const secret1 = s._currentWord;
    assert.notEqual(secret1, secret0);

    for (const seat of [1, 2, 3, -1]) {
      const v = chd.playerView(s, seat);
      assert.equal(v.currentWord, null);
      assert.equal(v.wordIndex, 1);
      assert.equal(v.turnWords.length, 1);
      assert.equal(v.turnWords[0].word, secret0);
      assert.equal(JSON.stringify(v).includes(secret1), false, `secret1 leaked to seat ${seat}`);
    }

    // Review and over phases
    chd.onTimeout(s);
    for (const seat of [0, 1, 2, 3, -1]) {
      const v = chd.playerView(s, seat);
      assert.equal(v.currentWord, null);
      assert.equal(JSON.stringify(v).includes(secret1), false, `secret1 leaked in review to seat ${seat}`);
    }
  });
});

describe('charades bot', () => {
  it('completes full games in act and forehead for 2, 5 and 12 players without mutating state', () => {
    for (const hold of ['act', 'forehead']) {
      for (const n of [2, 5, 12]) {
        const s = startGame(n, { charadesRounds: 1, charadesHold: hold, turnTime: 60 });
        const bots = Array.from({ length: n }, (_, i) => botMod.createBot(i));
        let steps = 0;

        while (s.phase !== 'over' && steps++ < 400) {
          const pending = chd.getPendingActors(s);
          assert.ok(pending.length > 0, 'pending actor exists before over');
          const actor = pending[0];
          const pv = chd.playerView(s, actor);
          const snap = JSON.stringify(pv);
          const mv = bots[actor].getMove(pv, actor);
          assert.equal(JSON.stringify(pv), snap, 'bot must not mutate state');
          const err = chd.handleMove(mv, s, actor);
          assert.equal(err, null, `bot move rejected (${hold}, n=${n}): ${JSON.stringify(mv)} -> ${err}`);
          if (s.phase === 'play' && s.wordIndex >= 3) {
            chd.onTimeout(s);
          }
        }

        assert.equal(s.phase, 'over');
        assert.ok(Array.isArray(s.winners) && s.winners.length >= 1);
      }
    }
  });
});

function createRendererEnv() {
  const VOID_TAGS = new Set(['br', 'img', 'input', 'hr', 'path', 'rect', 'circle', 'ellipse']);

  class Text {
    constructor(t) {
      this.nodeType = 3;
      this.textContent = t;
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
      this.disabled = false;
      this.hidden = false;
      this.scrollTop = 0;
      this.scrollHeight = 100;
      this.listeners = {};
      const self = this;
      this.classList = {
        add(...cs) {
          const s = new Set(self.className.split(/\s+/).filter(Boolean));
          cs.forEach((c) => s.add(c));
          self.className = [...s].join(' ');
        },
        remove(...cs) {
          const s = new Set(self.className.split(/\s+/).filter(Boolean));
          cs.forEach((c) => s.delete(c));
          self.className = [...s].join(' ');
        },
        toggle(c, on) {
          const s = new Set(self.className.split(/\s+/).filter(Boolean));
          if (on === undefined ? !s.has(c) : on) s.add(c);
          else s.delete(c);
          self.className = [...s].join(' ');
        },
        contains(c) { return self.className.split(/\s+/).includes(c); },
      };
    }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) {
      this.childNodes = [];
      if (v !== '' && v !== null && v !== undefined) this.appendChild(new Text(String(v)));
    }
    get innerHTML() {
      return this.childNodes.map((n) => (n.nodeType === 3 ? n.textContent : `<${n.tagName.toLowerCase()}>${n.innerHTML}</${n.tagName.toLowerCase()}>`)).join('');
    }
    set innerHTML(html) {
      this.childNodes = [];
      const stack = [this];
      const re = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
      let m;
      while ((m = re.exec(String(html)))) {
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
        const el = new El(this.ownerDocument, tag);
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
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
    removeEventListener() {}
    dispatch(type, props = {}) {
      if (this.disabled && (type === 'click' || type === 'pointerdown')) return;
      const ev = Object.assign({ type, target: this, currentTarget: this, preventDefault() {} }, props);
      (this.listeners[type] || []).slice().forEach((fn) => fn.call(this, ev));
    }
    querySelectorAll(sel) {
      const out = [];
      const selectors = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      const matches = (el, s) => {
        if (s.startsWith('.')) return el.classList.contains(s.slice(1));
        const am = /^\[data-([a-z-]+)="([^"]*)"\]$/.exec(s);
        if (am) {
          const key = am[1].replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          return el.dataset[key] === am[2];
        }
        const roleOnly = /^\[data-role="([^"]*)"\]$/.exec(s);
        if (roleOnly) return el.dataset.role === roleOnly[1];
        return el.tagName === s.toUpperCase();
      };
      (function walk(el) {
        el.children.forEach((c) => {
          if (selectors.some((s) => matches(c, s))) out.push(c);
          walk(c);
        });
      })(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  const doc = {
    createElement(tag) { return new El(doc, tag); },
    getElementById(id) { return doc.body.querySelector('#' + id) || doc.head.querySelector('#' + id); },
    querySelector(sel) { return doc.body.querySelector(sel) || doc.head.querySelector(sel); },
    querySelectorAll(sel) { return doc.body.querySelectorAll(sel); },
  };
  doc.body = new El(doc, 'body');
  doc.head = new El(doc, 'head');

  const moves = [];
  const haptics = [];
  const winListeners = {};
  let now = 1000;
  const win = {
    document: doc,
    navigator: { userAgent: 'node-test', maxTouchPoints: 5, vibrate() { return false; } },
    gameRenderers: new Map(),
    innerWidth: 360,
    innerHeight: 640,
    __ACTIVE_LANG: 'zh',
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false }),
    injectStylesOnce() {},
    boardFit() { return { w: win.innerWidth - 24, h: win.innerHeight - 120 }; },
    makeGameMove(m) { moves.push(plain(m)); },
    _players: [
      { index: 0, name: '<img src=x onerror=alert(1)>', isHost: true },
      { index: 1, name: '小红' },
      { index: 2, name: '小刚' },
    ],
    getPlayerName(i) { return (win._players[i] && win._players[i].name) || ('P' + (i + 1)); },
    _t: (k) => k,
    performance: { now: () => now },
    Date: { now: () => now },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (!winListeners[type]) return;
      winListeners[type] = winListeners[type].filter((f) => f !== fn);
    },
    GNSfx: { play() { return true; } },
    GNHaptics: { play(name) { haptics.push(name); } },
  };
  win.window = win;

  for (const rel of ['public/js/ui/game-icons.js', 'public/js/ui/clock.js', 'public/js/renderers/charades.js']) {
    vm.runInNewContext(require('./util-source'), win);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), win, { filename: rel });
  }
  return {
    win,
    doc,
    moves,
    haptics,
    winListeners,
    advanceTime(ms) { now += ms; },
  };
}

describe('charades act renderer', () => {
  it('renders ready steps in round 1, short line in round 2, and start button for lead only', () => {
    const env = createRendererEnv();
    const renderer = env.win.gameRenderers.get('charades');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    renderer.init(box);

    const s = startGame(3, { charadesRounds: 2 });
    renderer.render(chd.playerView(s, 0), box, 0);
    assert.equal(box.querySelectorAll('img').length, 0, 'XSS img escaped');
    assert.equal(box.querySelectorAll('.chd-step-item').length, 3);
    assert.ok(box.querySelector('.chd-start-btn'), 'lead sees start button');

    // Non-lead sees 3 steps too, no start button
    renderer.render(chd.playerView(s, 1), box, 1);
    assert.equal(box.querySelectorAll('.chd-step-item').length, 3);
    assert.equal(box.querySelector('.chd-start-btn'), null);

    // Round 2 collapses to one short line
    s.round = 2;
    s.turnIndex = 3;
    renderer.render(chd.playerView(s, 0), box, 0);
    assert.equal(box.querySelectorAll('.chd-step-item').length, 0);
    assert.ok(box.querySelector('.chd-ready-sub'));
  });

  it('runs 3-2-1 prep countdown, renders 12-player grid, 2-player wide button, and preserves DOM', () => {
    const env = createRendererEnv();
    env.win._players = Array.from({ length: 12 }, (_, i) => ({ index: i, name: 'P' + (i + 1) }));
    const renderer = env.win.gameRenderers.get('charades');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    renderer.init(box);

    const s = startGame(12, { turnTime: 90 });
    chd.handleMove({ type: 'start' }, s, 0);
    const v0 = chd.playerView(s, 0);
    renderer.render(v0, box, 0);

    // 3-2-1 countdown first
    assert.equal(box.querySelector('[data-role="prep-num"]').textContent, '3');
    assert.equal(box.textContent.includes(s._currentWord), false);

    // Advance past 3s prep
    env.advanceTime(3200);
    renderer.render(v0, box, 0);
    assert.ok(box.textContent.includes(s._currentWord));
    const grid = box.querySelector('.chd-avatar-grid');
    assert.ok(grid.classList.contains('cols-4'));
    assert.equal(box.querySelectorAll('.chd-avatar-btn').length, 11);

    // Tap seat 4 -> sends {type:'correct', n: 0, by: 4}, preserves grid node on next render
    const btn4 = box.querySelector('[data-seat="4"]');
    btn4.dispatch('pointerdown', { pointerType: 'touch' });
    assert.deepEqual(plain(env.moves[0]), { type: 'correct', n: 0, by: 4 });
    chd.handleMove(env.moves[0], s, 0);
    s.deadline = Date.now() + 85000;
    renderer.render(chd.playerView(s, 0), box, 0);
    assert.equal(box.querySelector('.chd-avatar-grid'), grid, 'grid DOM node preserved across broadcast');

    // Skip button
    box.querySelector('.chd-skip-quiet').dispatch('pointerdown', { pointerType: 'touch' });
    assert.deepEqual(plain(env.moves[1]), { type: 'skip', n: 1 });

    // 2-player game: single wide button "{name} 猜对了"
    const s2 = startGame(2);
    chd.handleMove({ type: 'start' }, s2, 0);
    const v2 = chd.playerView(s2, 0);
    v2.msLeft = 89000;
    renderer.render(v2, box, 0);
    const singleBtn = box.querySelector('.is-single');
    assert.ok(singleBtn && singleBtn.classList.contains('chd-avatar-btn'));
  });

  it('shows non-lead shout screen, char-count hint, live list, +1 haptic moment, and review fix picker', () => {
    const env = createRendererEnv();
    const renderer = env.win.gameRenderers.get('charades');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    renderer.init(box);

    const s = startGame(3, { charadesPack: 'animal' });
    chd.handleMove({ type: 'start' }, s, 0);
    const v1 = chd.playerView(s, 1);
    v1.msLeft = 88000;
    renderer.render(v1, box, 1);

    assert.equal(box.textContent.includes(s._currentWord), false);
    assert.ok(box.querySelector('[data-role="word-len-chip"]').textContent.includes(String(v1.wordLength)));
    const banner = box.querySelector('[data-role="point-banner"]');
    assert.equal(banner.classList.contains('is-visible'), false);

    // Seat 1 gets a point -> "+1 你猜中了！" banner + haptic
    chd.handleMove({ type: 'correct', n: 0, by: 1 }, s, 0);
    const v1b = chd.playerView(s, 1);
    v1b.msLeft = 87000;
    renderer.render(v1b, box, 1);
    assert.equal(banner.classList.contains('is-visible'), true);
    assert.equal(env.haptics.includes('card'), true);
    assert.equal(box.querySelectorAll('.chd-guessed-item').length, 1);

    // Review phase -> lead taps row to open fix picker and reassigns to seat 2 or nobody
    chd.onTimeout(s);
    renderer.render(chd.playerView(s, 0), box, 0);
    const row = box.querySelector('.chd-word-row');
    row.dispatch('click', {});
    const fixSeat2 = box.querySelector('[data-fix-seat="2"]');
    assert.ok(fixSeat2);
    fixSeat2.dispatch('click', {});
    assert.deepEqual(plain(env.moves[0]), { type: 'fix', i: 0, by: 2 });

    row.dispatch('click', {});
    const fixNobody = box.querySelector('[data-fix-nobody="1"]');
    assert.ok(fixNobody);
    fixNobody.dispatch('click', {});
    assert.deepEqual(plain(env.moves[1]), { type: 'fix', i: 0, by: null });
  });
});

describe('charades tilt pure function and forehead renderer', () => {
  it('evaluates tilt sequence and requires return to neutral before next trigger', () => {
    const env = createRendererEnv();
    const tilt = env.win._charadesTilt;
    assert.equal(typeof tilt, 'function');

    assert.equal(tilt([]), null);
    assert.equal(tilt([0, 15, 25]), null);
    assert.equal(tilt([0, 40]), 'correct');
    assert.equal(tilt([0, 40, 45]), null);
    assert.equal(tilt([0, 40, 22, 42]), null);
    assert.equal(tilt([0, 40, 10, 42]), 'correct');
    assert.equal(tilt([0, -40]), 'skip');
    assert.equal(tilt([0, -40, -45]), null);
    assert.equal(tilt([0, -40, -5, -38]), 'skip');
  });

  it('renders forehead ready/play/review, escapes names, and removes orientation listener', () => {
    const env = createRendererEnv();
    const renderer = env.win.gameRenderers.get('charades');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    renderer.init(box);

    const s = startGame(2, { turnTime: 60, charadesHold: 'forehead' });
    renderer.render(chd.playerView(s, 0), box, 0);
    assert.equal(box.querySelectorAll('img').length, 0);

    chd.handleMove({ type: 'start' }, s, 0);
    s.deadline = Date.now() + 55000;
    renderer.render(chd.playerView(s, 0), box, 0);
    assert.ok((env.winListeners.deviceorientation || []).length === 1);
    assert.ok(box.textContent.includes(s._currentWord));

    const okZone = box.querySelector('.chd-fh-zone-correct');
    okZone.dispatch('pointerdown', { pointerType: 'touch' });
    okZone.dispatch('pointerdown', { pointerType: 'touch' });
    assert.deepEqual(plain(env.moves), [{ type: 'correct', n: 0 }]);

    renderer.render(chd.playerView(s, 1), box, 1);
    assert.equal((env.winListeners.deviceorientation || []).length, 0);

    chd.handleMove({ type: 'correct', n: 0 }, s, 0);
    chd.onTimeout(s);
    renderer.render(chd.playerView(s, 0), box, 0);
    assert.equal((env.winListeners.deviceorientation || []).length, 0);
    assert.equal(box.querySelectorAll('img').length, 0);

    const before = env.moves.length;
    const row = box.querySelector('.chd-word-row');
    row.dispatch('pointerdown', { pointerType: 'touch' });
    assert.equal(env.moves.length, before);
    row.dispatch('click', {});
    assert.deepEqual(plain(env.moves[before]), { type: 'toggle', i: 0 });

    renderer.init(box);
    assert.equal((env.winListeners.deviceorientation || []).length, 0);
  });

  it('nodding down (screen to the floor) is correct, tilting up is skip, upright and sideways', () => {
    const cases = [
      { size: [390, 844], rest: { beta: 90, gamma: 0 }, down: { beta: 140, gamma: 0 }, up: { beta: 40, gamma: 0 } },
      { size: [844, 390], rest: { beta: 0, gamma: -89 }, down: { beta: 178, gamma: -40 }, up: { beta: 2, gamma: -40 } },
      { size: [844, 390], rest: { beta: 0, gamma: 89 }, down: { beta: -178, gamma: 40 }, up: { beta: -2, gamma: 40 } },
    ];
    for (const c of cases) {
      for (const [pose, want] of [['down', 'correct'], ['up', 'skip']]) {
        const env = createRendererEnv();
        [env.win.innerWidth, env.win.innerHeight] = c.size;
        const renderer = env.win.gameRenderers.get('charades');
        const box = env.doc.createElement('div');
        env.doc.body.appendChild(box);
        renderer.init(box);
        const s = startGame(2, { turnTime: 60, charadesHold: 'forehead' });
        chd.handleMove({ type: 'start' }, s, 0);
        s.deadline = Date.now() + 55000;
        renderer.render(chd.playerView(s, 0), box, 0);
        const fire = env.winListeners.deviceorientation[0];
        fire(c.rest);
        fire(c[pose]);
        assert.deepEqual(plain(env.moves), [{ type: want, n: 0 }], JSON.stringify(c.size) + pose);
        renderer.init(box);
      }
    }
  });

  it('sizes the word to the box: never wider or taller, English may stack', () => {
    const fit = createRendererEnv().win._charadesFitWord;
    for (const [w, h] of [[307, 622], [672, 255]]) {
      for (const word of ['猫', '吹蜡烛', '图书管理员', 'Taking a Photo', 'Archaeologist']) {
        const fs = fit(word, w, h);
        const units = (t) => Array.from(t).reduce((n, c) => n + (c > '\u2e7f' ? 1 : 0.6), 0);
        const oneLine = fs * units(word) <= w && fs <= h;
        const parts = word.split(' ');
        const stacked = parts.every((t) => fs * units(t) <= w) && fs * 1.1 * parts.length <= h;
        assert.ok(oneLine || stacked, `${word} ${fs}px in ${w}x${h}`);
        assert.ok(fs >= 28);
      }
    }
  });
});
