'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ts = require('../games/turtlesoup');
const puzzlesLib = require('../games/lib/turtlesoup-puzzles');
const botMod = require('../bots/turtlesoup');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function startGame(n = 3, opts = {}, lang = 'zh') {
  const s = ts.createState();
  s._options = opts;
  s._lang = lang;
  ts.initGame(s, n);
  return s;
}

describe('turtlesoup puzzle bank', () => {
  it('has 36 puzzles (12 easy, 12 normal, 12 hard), unique ids, both languages, length limits, and no apostrophes', () => {
    const raw = puzzlesLib.RAW_PUZZLES;
    assert.equal(raw.length, 36);
    assert.equal(raw.filter((p) => p.level === 'easy').length, 12);
    assert.equal(raw.filter((p) => p.level === 'normal').length, 12);
    assert.equal(raw.filter((p) => p.level === 'hard').length, 12);

    const ids = new Set();
    const zhTitles = new Set();
    const enTitles = new Set();

    for (const p of raw) {
      assert.equal(typeof p.id, 'string');
      assert.ok(p.id.length > 0);
      assert.equal(ids.has(p.id), false, `duplicate id ${p.id}`);
      ids.add(p.id);
      assert.ok(puzzlesLib.LEVELS.includes(p.level));

      for (const lng of ['zh', 'en']) {
        const entry = p[lng];
        assert.ok(entry && typeof entry === 'object', `${p.id}.${lng} exists`);
        assert.equal(typeof entry.title, 'string');
        assert.ok(entry.title.trim().length > 0);
        assert.equal(typeof entry.soup, 'string');
        assert.ok(entry.soup.trim().length > 0);
        assert.equal(typeof entry.truth, 'string');
        assert.ok(entry.truth.trim().length > 0);
        assert.ok(Array.isArray(entry.keys) && entry.keys.length >= 3 && entry.keys.length <= 4, `${p.id}.${lng}.keys has 3-4 items`);
        assert.ok(Array.isArray(entry.hints) && entry.hints.length === 2, `${p.id}.${lng}.hints has 2 items`);
        for (const k of entry.keys) {
          assert.equal(typeof k, 'string');
          assert.ok(k.trim().length > 0);
        }
        for (const h of entry.hints) {
          assert.equal(typeof h, 'string');
          assert.ok(h.trim().length > 0);
        }
      }

      assert.equal(zhTitles.has(p.zh.title), false, `duplicate zh title ${p.zh.title}`);
      assert.equal(enTitles.has(p.en.title), false, `duplicate en title ${p.en.title}`);
      zhTitles.add(p.zh.title);
      enTitles.add(p.en.title);

      assert.ok(Array.from(p.zh.soup).length <= 70, `${p.id} zh soup <= 70 chars`);
      assert.ok(Array.from(p.zh.truth).length <= 140, `${p.id} zh truth <= 140 chars`);
      for (const k of p.zh.keys) {
        assert.ok(Array.from(k).length <= 24, `${p.id} zh key <= 24 chars: ${k}`);
      }

      const enBlob = JSON.stringify(p.en);
      assert.equal(enBlob.includes("'"), false, `${p.id}.en must not contain apostrophes`);
    }

    const src = fs.readFileSync(path.join(ROOT, 'games', 'lib', 'turtlesoup-puzzles.js'), 'utf8');
    assert.equal(src.includes('"'), false, 'puzzles file must avoid double quotes');
    assert.equal(src.includes('`'), false, 'puzzles file must avoid backticks');
  });

  it('mix starts with easy soups and ends with hard ones', () => {
    for (const n of [3, 6, 12]) {
      const s = startGame(n, { soupLevel: 'mix', soupRounds: 2 }, 'zh');
      const seen = [];
      while (s.phase !== 'over') {
        seen.push(s._choices.map((c) => puzzlesLib.LEVELS.indexOf(c.level)));
        assert.equal(ts.handleMove({ type: 'pick', i: 0 }, s, s.host), null);
        assert.equal(ts.handleMove({ type: 'reveal' }, s, s.host), null);
        assert.equal(ts.handleMove({ type: 'next' }, s, s.host), null);
      }
      assert.equal(seen.length, n * 2);
      assert.deepEqual(seen[0], [0, 0, 0]);
      assert.deepEqual(seen[seen.length - 1], [2, 2, 2]);
    }
  });

  it('does not repeat puzzles before exhausting the pool and reshuffles safely', () => {
    const s = startGame(12, { soupLevel: 'easy', soupRounds: 2 }, 'zh');
    assert.equal(s.totalTurns, 24);
    const seenIds = [];

    for (let t = 0; t < 24; t++) {
      assert.equal(s.phase, 'pick');
      const host = s.host;
      assert.equal(ts.handleMove({ type: 'pick', i: 0 }, s, host), null);
      assert.equal(s.phase, 'ask');
      seenIds.push(s._puzzle.id);
      assert.equal(ts.handleMove({ type: 'reveal' }, s, host), null);
      assert.equal(s.phase, 'reveal');
      assert.equal(ts.handleMove({ type: 'next' }, s, host), null);
    }

    assert.equal(s.phase, 'over');
    assert.equal(new Set(seenIds.slice(0, 12)).size, 12, 'first 12 turns must all be distinct easy puzzles');
    assert.notEqual(seenIds[11], seenIds[12], 'reshuffle must not immediately repeat the 12th puzzle');
  });
});

describe('turtlesoup options, moves, permissions, scoring, and timeouts', () => {
  it('validates room options from state._options and falls back for invalid values', () => {
    const def = startGame(3);
    assert.equal(def.soupTime, 600);
    assert.equal(def.soupRounds, 1);
    assert.equal(def.talkMode, 'face');
    assert.equal(def.level, 'mix');

    const custom = startGame(4, {
      soupTime: 900,
      soupRounds: 2,
      soupTalk: 'chat',
      soupLevel: 'hard',
    }, 'en');
    assert.equal(custom.soupTime, 900);
    assert.equal(custom.soupRounds, 2);
    assert.equal(custom.talkMode, 'chat');
    assert.equal(custom.level, 'hard');
    assert.equal(custom.lang, 'en');
    assert.equal(custom.totalTurns, 8);

    const bad = startGame(3, {
      soupTime: 123,
      soupRounds: 9,
      soupTalk: 'telepathy',
      soupLevel: 'nightmare',
    });
    assert.equal(bad.soupTime, 600);
    assert.equal(bad.soupRounds, 1);
    assert.equal(bad.talkMode, 'face');
    assert.equal(bad.level, 'mix');
  });

  it('enforces permissions and phase checks for every move type', () => {
    const s = startGame(3, { soupTalk: 'chat' });
    assert.equal(s.phase, 'pick');
    assert.equal(s.host, 0);

    // Invalid player / payload
    assert.equal(ts.handleMove({ type: 'pick', i: 0 }, s, 9), 'ts_invalid_player');
    assert.equal(ts.handleMove(null, s, 0), 'ts_invalid_move');
    assert.equal(ts.handleMove({ type: 'bogus' }, s, 0), 'ts_invalid_move');

    // Pick phase errors
    assert.equal(ts.handleMove({ type: 'pick', i: 0 }, s, 1), 'ts_host_only');
    assert.equal(ts.handleMove({ type: 'pick', i: 9 }, s, 0), 'ts_invalid_choice');
    assert.equal(ts.handleMove({ type: 'ask', text: 'test' }, s, 1), 'ts_wrong_phase');
    assert.equal(ts.handleMove({ type: 'answer', q: 1, a: 'yes' }, s, 0), 'ts_wrong_phase');
    assert.equal(ts.handleMove({ type: 'found', k: 0, p: 1 }, s, 0), 'ts_wrong_phase');
    assert.equal(ts.handleMove({ type: 'unfound', k: 0 }, s, 0), 'ts_wrong_phase');
    assert.equal(ts.handleMove({ type: 'hint' }, s, 0), 'ts_wrong_phase');
    assert.equal(ts.handleMove({ type: 'reveal' }, s, 0), 'ts_wrong_phase');
    assert.equal(ts.handleMove({ type: 'next' }, s, 0), 'ts_wrong_phase');

    // Pick succeeds
    assert.equal(ts.handleMove({ type: 'pick', i: 1 }, s, 0), null);
    assert.equal(s.phase, 'ask');
    assert.equal(ts.handleMove({ type: 'pick', i: 0 }, s, 0), 'ts_wrong_phase');

    // Ask constraints (chat mode)
    assert.equal(ts.handleMove({ type: 'ask', text: 'host asking' }, s, 0), 'ts_host_cannot_ask');
    assert.equal(ts.handleMove({ type: 'ask', text: '   ' }, s, 1), 'ts_empty_question');
    assert.equal(ts.handleMove({ type: 'ask', text: 'a'.repeat(61) }, s, 1), 'ts_question_too_long');
    assert.equal(ts.handleMove({ type: 'ask', text: '  Is it outdoors?  ' }, s, 1), null);
    assert.equal(s.feed[0].text, 'Is it outdoors?');

    // Pending unanswered question blocks second ask by same player, other player can still ask
    assert.equal(ts.handleMove({ type: 'ask', text: 'Second question?' }, s, 1), 'ts_pending_question');
    assert.equal(ts.handleMove({ type: 'ask', text: 'a'.repeat(60) }, s, 2), null);

    // Answer checks
    assert.equal(ts.handleMove({ type: 'answer', q: 1, a: 'yes' }, s, 1), 'ts_host_only');
    assert.equal(ts.handleMove({ type: 'answer', q: 1, a: 'maybe' }, s, 0), 'ts_invalid_answer');
    assert.equal(ts.handleMove({ type: 'answer', q: 999, a: 'yes' }, s, 0), 'ts_invalid_question');
    assert.equal(ts.handleMove({ type: 'answer', a: 'yes' }, s, 0), 'ts_invalid_question');
    assert.equal(ts.handleMove({ type: 'answer', q: 1, a: 'close' }, s, 0), null);
    assert.equal(ts.handleMove({ type: 'answer', q: 1, a: 'yes' }, s, 0), 'ts_already_answered');
    // Now player 1 can ask again
    assert.equal(ts.handleMove({ type: 'ask', text: 'Follow up?' }, s, 1), null);

    // Hint checks
    assert.equal(ts.handleMove({ type: 'hint' }, s, 1), 'ts_host_only');
    assert.equal(ts.handleMove({ type: 'hint' }, s, 0), null);
    assert.equal(ts.handleMove({ type: 'hint' }, s, 0), null);
    assert.equal(ts.handleMove({ type: 'hint' }, s, 0), 'ts_no_hints_left');

    // Found / Unfound checks & scores
    assert.equal(ts.handleMove({ type: 'found', k: 0, p: 1 }, s, 1), 'ts_host_only');
    assert.equal(ts.handleMove({ type: 'found', k: 99, p: 1 }, s, 0), 'ts_invalid_key');
    assert.equal(ts.handleMove({ type: 'found', k: 0, p: 0 }, s, 0), 'ts_invalid_target'); // cannot credit host
    assert.equal(ts.handleMove({ type: 'found', k: 0, p: 5 }, s, 0), 'ts_invalid_target');
    assert.equal(ts.handleMove({ type: 'unfound', k: 0 }, s, 0), 'ts_key_not_found');

    assert.equal(ts.handleMove({ type: 'found', k: 0, p: 1 }, s, 0), null);
    assert.equal(s.scores[1], 1);
    assert.equal(ts.handleMove({ type: 'found', k: 0, p: 2 }, s, 0), 'ts_key_already_found');
    assert.equal(ts.handleMove({ type: 'unfound', k: 0 }, s, 1), 'ts_host_only');
    assert.equal(ts.handleMove({ type: 'unfound', k: 0 }, s, 0), null);
    assert.equal(s.scores[1], 0);

    // Reveal permission & next
    assert.equal(ts.handleMove({ type: 'reveal' }, s, 2), 'ts_host_only');
    assert.equal(ts.handleMove({ type: 'reveal' }, s, 0), null);
    assert.equal(s.phase, 'reveal');
    assert.equal(ts.handleMove({ type: 'reveal' }, s, 0), 'ts_wrong_phase');
    assert.equal(ts.handleMove({ type: 'next' }, s, 2), null);
    assert.equal(s.phase, 'pick');
    assert.equal(s.host, 1);
  });

  it('forbids ask in face mode, caps feed at 60, and ends ask when all keys are found', () => {
    const s = startGame(3, { soupTalk: 'face' });
    ts.handleMove({ type: 'pick', i: 0 }, s, 0);
    assert.equal(ts.handleMove({ type: 'ask', text: 'hi' }, s, 1), 'ts_chat_only');

    // Broadcast 70 answers in face mode -> capped at 60
    for (let i = 0; i < 70; i++) {
      assert.equal(ts.handleMove({ type: 'answer', a: i % 2 === 0 ? 'yes' : 'no' }, s, 0), null);
    }
    assert.equal(s.feed.length, 60);
    assert.equal(s.lastAnswer.seq, 70);

    // Checking all keys automatically transitions to reveal
    const keyCount = s.keysState.length;
    for (let k = 0; k < keyCount; k++) {
      assert.equal(ts.handleMove({ type: 'found', k, p: 1 }, s, 0), null);
    }
    assert.equal(s.phase, 'reveal');
    assert.equal(s.scores[1], keyCount);
    assert.equal(s.scores[0], 0);
  });

  it('advances all three phases on timeout and computes tied winners', () => {
    const s = startGame(2, { soupTime: 300, soupRounds: 1 });
    assert.equal(s.phase, 'pick');
    assert.ok(ts.getPhaseDeadline(s) > Date.now());
    const firstChoice = s._choices[0];

    // 1. pick timeout -> auto picks choice 0
    ts.onTimeout(s);
    assert.equal(s.phase, 'ask');
    assert.equal(s._puzzle.id, firstChoice.id);

    // Score 1 point for player 1
    ts.handleMove({ type: 'found', k: 0, p: 1 }, s, 0);

    // 2. ask timeout -> reveal
    ts.onTimeout(s);
    assert.equal(s.phase, 'reveal');
    assert.ok(ts.getPhaseDeadline(s) > Date.now());

    // 3. reveal timeout -> next host pick
    ts.onTimeout(s);
    assert.equal(s.phase, 'pick');
    assert.equal(s.host, 1);

    // Host 1 picks and gives 1 point to player 0 -> tie 1:1
    ts.handleMove({ type: 'pick', i: 0 }, s, 1);
    ts.handleMove({ type: 'found', k: 0, p: 0 }, s, 1);
    ts.handleMove({ type: 'reveal' }, s, 1);
    ts.onTimeout(s);

    assert.equal(s.phase, 'over');
    assert.equal(ts.getPhaseDeadline(s), 0);
    assert.deepEqual(ts.getPendingActors(s), []);
    assert.deepEqual(s.scores, [1, 1]);
    assert.equal(s.winner, 0);
    assert.deepEqual(s.winners, [0, 1]);
    assert.equal(ts.handleMove({ type: 'next' }, s, 0), 'g_game_over');
  });
});

describe('turtlesoup playerView privacy', () => {
  it('never throws before initGame and hides secrets in pick and ask from non-hosts and spectators', () => {
    assert.equal(ts.playerView(ts.createState(), 0).phase, 'waiting');
    assert.equal(ts.playerView(null, -1).phase, 'waiting');

    const s = startGame(3, { soupTalk: 'chat', soupLevel: 'mix' }, 'en');
    const candidateTitles = s._choices.map((c) => c.title);
    const candidateSoups = s._choices.map((c) => c.soup);
    const candidateTruths = s._choices.map((c) => c.truth);

    // Pick phase: non-host (1) and spectator (-1) see NO titles/soups/truths/keys/hints
    for (const viewerIdx of [1, -1]) {
      const vStr = JSON.stringify(ts.playerView(s, viewerIdx));
      for (const t of candidateTitles) assert.equal(vStr.includes(t), false, 'pick leaks title to ' + viewerIdx);
      for (const sp of candidateSoups) assert.equal(vStr.includes(sp), false, 'pick leaks soup to ' + viewerIdx);
      for (const tr of candidateTruths) assert.equal(vStr.includes(tr), false, 'pick leaks truth to ' + viewerIdx);
    }
    // Host in pick sees titles, not soups/truths/keys/hints
    const hostPickStr = JSON.stringify(ts.playerView(s, 0));
    for (const t of candidateTitles) assert.equal(hostPickStr.includes(t), true);
    for (const sp of candidateSoups) assert.equal(hostPickStr.includes(sp), false);
    for (const tr of candidateTruths) assert.equal(hostPickStr.includes(tr), false);

    // Host picks choice 0 -> enter ask phase
    const chosen = s._choices[0];
    const unchosenTitles = [s._choices[1].title, s._choices[2].title];
    ts.handleMove({ type: 'pick', i: 0 }, s, 0);

    for (const viewerIdx of [1, -1]) {
      const v = ts.playerView(s, viewerIdx);
      const vStr = JSON.stringify(v);
      assert.equal(v.truth, null);
      assert.equal(vStr.includes(chosen.truth), false, 'ask leaks truth to ' + viewerIdx);
      for (const kText of chosen.keys) {
        assert.equal(vStr.includes(kText), false, 'ask leaks key text to ' + viewerIdx);
      }
      for (const hText of chosen.hints) {
        assert.equal(vStr.includes(hText), false, 'ask leaks unreleased hint to ' + viewerIdx);
      }
      for (const ut of unchosenTitles) {
        assert.equal(vStr.includes(ut), false, 'ask leaks unused choice title to ' + viewerIdx);
      }
      assert.equal(v.keys.length, chosen.keys.length);
      assert.equal(v.keys[0].text, undefined);
      assert.equal(v.keys[0].found, false);
    }

    // Release 1 hint -> visible to others, 2nd hint still hidden
    ts.handleMove({ type: 'hint' }, s, 0);
    const v1AfterHint = ts.playerView(s, 1);
    assert.deepEqual(v1AfterHint.hints, [chosen.hints[0]]);
    assert.equal(JSON.stringify(v1AfterHint).includes(chosen.hints[1]), false);

    // Host sees truth, keys text, and all hints in ask
    const hostAsk = ts.playerView(s, 0);
    assert.equal(hostAsk.truth, chosen.truth);
    assert.equal(hostAsk.keys[0].text, chosen.keys[0]);
    assert.deepEqual(hostAsk.hints, chosen.hints);

    // Reveal phase shows truth and keys to everyone
    ts.handleMove({ type: 'reveal' }, s, 0);
    const specReveal = ts.playerView(s, -1);
    assert.equal(specReveal.truth, chosen.truth);
    assert.equal(specReveal.keys[0].text, chosen.keys[0]);
    assert.deepEqual(specReveal.hints, chosen.hints);
  });
});

describe('turtlesoup bot', () => {
  it('completes full games for 2 and 5 players in both face and chat modes on playerView without mutating state', () => {
    for (const n of [2, 5]) {
      for (const talk of ['face', 'chat']) {
        const s = startGame(n, { soupRounds: 1, soupTalk: talk, soupTime: 300 }, talk === 'chat' ? 'en' : 'zh');
        const bots = Array.from({ length: n }, (_, i) => botMod.createBot(i));
        let steps = 0;

        while (s.phase !== 'over' && steps++ < 400) {
          const pending = ts.getPendingActors(s);
          assert.ok(pending.length > 0, `pending actors exist at step ${steps}`);
          const actor = pending[steps % pending.length];
          const pv = ts.playerView(s, actor);
          const snap = JSON.stringify(pv);
          const mv = bots[actor].getMove(pv, actor);
          assert.equal(JSON.stringify(pv), snap, 'bot must not mutate playerView');
          const err = ts.handleMove(mv, s, actor);
          assert.equal(err, null, `bot move rejected (${talk}, n=${n}): ${JSON.stringify(mv)} -> ${err}`);
        }

        assert.equal(s.phase, 'over', `finished (${talk}, n=${n})`);
        assert.ok(Array.isArray(s.winners) && s.winners.length >= 1);
      }
    }
  });
});

function createRendererEnv() {
  const VOID_TAGS = new Set(['br', 'img', 'input', 'hr', 'stop', 'path', 'rect', 'ellipse', 'circle']);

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
      this.value = '';
      this.placeholder = '';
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
          else if (k === 'hidden') el.hidden = true;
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
      const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      const matchesOne = (el, compound) => {
        const tokens = compound.match(/(\.[a-zA-Z0-9_-]+|\[data-[a-z-]+="[^"]*"\]|^[a-zA-Z0-9-]+|#[a-zA-Z0-9_-]+)/g) || [];
        if (!tokens.length) return false;
        return tokens.every((tok) => {
          if (tok.startsWith('.')) return el.classList.contains(tok.slice(1));
          if (tok.startsWith('#')) return el.id === tok.slice(1);
          const am = /^\[data-([a-z-]+)="([^"]*)"\]$/.exec(tok);
          if (am) {
            const key = am[1].replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
            return el.dataset[key] === am[2];
          }
          return el.tagName === tok.toUpperCase();
        });
      };
      (function walk(el) {
        el.children.forEach((c) => {
          if (parts.some((p) => matchesOne(c, p))) out.push(c);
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
  const win = {
    document: doc,
    navigator: { userAgent: 'node-test', maxTouchPoints: 5, vibrate() { return false; } },
    gameRenderers: new Map(),
    innerWidth: 375,
    innerHeight: 812,
    __ACTIVE_LANG: 'zh',
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false }),
    injectStylesOnce() {},
    boardFit() { return { w: 350, h: 640 }; },
    makeGameMove(m) { moves.push(plain(m)); },
    _players: [
      { index: 0, name: '<img src=x onerror=alert(1)>' },
      { index: 1, name: 'Bob' },
      { index: 2, name: 'Cara' },
    ],
    getPlayerName(i) { return (win._players[i] && win._players[i].name) || ('P' + (i + 1)); },
    _t: (k) => k,
    performance: { now: () => 1000 },
    Date,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    addEventListener() {},
    removeEventListener() {},
    GNSfx: { play() { return true; } },
    GNHaptics: { play() {} },
  };
  win.window = win;

  const code = fs.readFileSync(path.join(ROOT, 'public', 'js', 'renderers', 'turtlesoup.js'), 'utf8');
  vm.runInNewContext(require('./util-source'), win);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public', 'js', 'ui', 'clock.js'), 'utf8'), win);
  vm.runInNewContext(code, win, { filename: 'public/js/renderers/turtlesoup.js' });
  return { win, doc, moves };
}

describe('turtlesoup renderer', () => {
  it('renders all phases for host, player, and spectator, escapes XSS, and preserves chat input', () => {
    const env = createRendererEnv();
    const renderer = env.win.gameRenderers.get('turtlesoup');
    const box = env.doc.createElement('div');
    env.doc.body.appendChild(box);
    renderer.init(box);

    // Waiting state before initGame
    renderer.render(ts.playerView(ts.createState(), 0), box, 0);
    assert.ok(box.textContent.length > 0);

    // Pick phase (host and player)
    const s = startGame(3, { soupTalk: 'chat', soupLevel: 'mix' }, 'zh');
    renderer.render(ts.playerView(s, 0), box, 0);
    assert.equal(box.querySelectorAll('img').length, 0, 'XSS in player name escaped in pick');
    assert.equal(box.querySelectorAll('.ts-pick-btn').length, 3);
    box.querySelector('.ts-pick-btn').dispatch('click');
    assert.deepEqual(plain(env.moves[0]), { type: 'pick', i: 0 });

    renderer.render(ts.playerView(s, 1), box, 1);
    assert.equal(box.querySelectorAll('.ts-pick-btn').length, 0);

    // Move to ask phase
    ts.handleMove({ type: 'pick', i: 0 }, s, 0);
    // Player 1 asks an XSS question
    ts.handleMove({ type: 'ask', text: '<img src=x onerror=alert(2)>' }, s, 1);

    // Player 2 (chat mode) renders, types draft, broadcast arrives -> draft preserved
    renderer.render(ts.playerView(s, 2), box, 2);
    assert.equal(box.querySelectorAll('img').length, 0, 'XSS img in question must be escaped');
    const chatDock = box.querySelector('.ts-chat-dock');
    const chatInput = box.querySelector('.ts-chat-input');
    assert.equal(chatDock.hidden, false);
    chatInput.value = 'half-typed question';
    renderer.render(ts.playerView(s, 2), box, 2);
    assert.equal(chatInput.value, 'half-typed question', 'chat input must survive re-render');

    // Host view in ask: cover truth, check key, confirm reveal twice
    renderer.render(ts.playerView(s, 0), box, 0);
    assert.equal(box.querySelector('.ts-chat-dock').hidden, true);
    assert.ok(box.querySelector('.ts-truth-body'));
    box.querySelector('.ts-toggle-btn').dispatch('click');
    assert.equal(box.querySelector('.ts-truth-body'), null);
    assert.ok(box.querySelector('.ts-truth-hidden'));

    // Two-step reveal confirmation
    const beforeMoves = env.moves.length;
    box.querySelector('.ts-reveal-btn').dispatch('click');
    assert.equal(env.moves.length, beforeMoves, 'first click only arms reveal confirm');
    box.querySelector('.ts-reveal-btn').dispatch('click');
    assert.deepEqual(plain(env.moves[beforeMoves]), { type: 'reveal' });

    // Key check -> player pill
    box.querySelector('.ts-key-pick').dispatch('click');
    const pill = box.querySelector('.ts-picker-pill');
    assert.ok(pill);
    pill.dispatch('click');
    assert.deepEqual(plain(env.moves[env.moves.length - 1]), { type: 'found', k: 0, p: 1 });

    // Spectator & Reveal & Over phases
    ts.handleMove({ type: 'reveal' }, s, 0);
    renderer.render(ts.playerView(s, -1), box, -1);
    assert.equal(box.querySelectorAll('img').length, 0);
    renderer.render(ts.playerView(s, 1), box, 1);
    assert.ok(box.querySelector('.ts-next-btn'));

    ts.handleMove({ type: 'next' }, s, 1);
    ts.handleMove({ type: 'pick', i: 0 }, s, 1);
    ts.handleMove({ type: 'reveal' }, s, 1);
    ts.handleMove({ type: 'next' }, s, 0);
    ts.handleMove({ type: 'pick', i: 0 }, s, 2);
    ts.handleMove({ type: 'reveal' }, s, 2);
    ts.handleMove({ type: 'next' }, s, 0);
    assert.equal(s.phase, 'over');
    renderer.render(ts.playerView(s, 0), box, 0);
    assert.ok(box.querySelector('.ts-over-list'));

    renderer.init(box);
  });
});
