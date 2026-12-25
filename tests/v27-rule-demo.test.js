'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function makeDom() {
  const VOID_TAGS = new Set(['br', 'img', 'input', 'hr', 'line', 'circle', 'rect', 'polygon', 'polyline', 'path']);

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
      this.style = {
        setProperty(k, v) { this[k] = v; },
        removeProperty(k) { delete this[k]; },
      };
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
    removeChild(n) {
      this.childNodes = this.childNodes.filter((c) => c !== n);
      n.parentNode = null;
      return n;
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
      if (k === 'disabled') this.disabled = true;
      if (k === 'open') this.open = true;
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
      const event = ev || { target: this, currentTarget: this, stopPropagation() {}, preventDefault() {} };
      if (!event.target) event.target = this;
      if (typeof this.onclick === 'function') this.onclick(event);
      (this.listeners.click || []).slice().forEach((fn) => fn.call(this, event));
    }
    focus() {
      this.ownerDocument.activeElement = this;
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 380, height: 168 };
    }
    animate(frames, opts) {
      const anim = { frames, opts, cancelled: false, cancel() { this.cancelled = true; } };
      this._anims = this._anims || [];
      this._anims.push(anim);
      this._lastAnim = anim;
      return anim;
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
        else if (k === 'open') el.open = true;
        else el.attrs[k] = v;
      }
      top.appendChild(el);
      if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(attrsStr)) stack.push(el);
    }
  }

  const docListeners = {};
  const doc = {
    activeElement: null,
    createElement(tag) { return new El(doc, tag); },
    getElementById(id) { return doc.body.querySelector('#' + id) || doc.head.querySelector('#' + id); },
    querySelector(sel) { return doc.body.querySelector(sel) || doc.head.querySelector(sel); },
    querySelectorAll(sel) { return doc.body.querySelectorAll(sel); },
    addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (!docListeners[type]) return;
      docListeners[type] = docListeners[type].filter((f) => f !== fn);
    },
    dispatchEvent(ev) {
      (docListeners[ev.type] || []).slice().forEach((fn) => fn(ev));
    },
  };
  doc.body = new El(doc, 'body');
  doc.head = new El(doc, 'head');
  return { doc, El, docListeners };
}

function createEnv({ reducedMotion = false, lang = 'zh' } = {}) {
  const { doc, docListeners } = makeDom();
  const styles = {};
  let nowMs = 0;
  let nextTimerId = 1;
  const timers = new Map();

  const win = {
    document: doc,
    __ACTIVE_LANG: lang,
    __LANG: { zh: {}, en: {} },
    localStorage: { getItem: () => lang, setItem() {} },
    matchMedia: (q) => ({ matches: reducedMotion && q === '(prefers-reduced-motion: reduce)' }),
    Motion: { reduced: () => reducedMotion },
    injectStylesOnce(id, css) { styles[id] = css; },
    gameCatalog: { byId: (id) => ({ id, name: id }) },
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      timers.set(id, { id, fn, at: nowMs + Math.max(0, Number(ms) || 0) });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  win.window = win;

  function loadScript(rel) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInNewContext(require('./util-source'), win);
    vm.runInNewContext(code, win, { filename: rel });
  }

  function advanceMs(delta) {
    const target = nowMs + delta;
    while (true) {
      let next = null;
      for (const rec of timers.values()) {
        if (rec.at <= target && (!next || rec.at < next.at || (rec.at === next.at && rec.id < next.id))) {
          next = rec;
        }
      }
      if (!next) break;
      timers.delete(next.id);
      nowMs = next.at;
      next.fn();
    }
    nowMs = target;
  }

  return { win, doc, docListeners, styles, timers, loadScript, advanceMs };
}

test('scripts parse cleanly and game.html loads rule-demo and rule-demos after tutorials', () => {
  const files = [
    'public/js/lang/zh.js',
    'public/js/lang/en.js',
    'public/js/tutorials.js',
    'public/js/ui/rule-demo.js',
    'public/js/rule-demos.js',
  ];
  for (const rel of files) {
    new vm.Script(fs.readFileSync(path.join(root, rel), 'utf8'), { filename: rel });
  }
  const html = fs.readFileSync(path.join(root, 'public/game.html'), 'utf8');
  const tIdx = html.indexOf('/js/tutorials.js');
  const dIdx = html.indexOf('/js/ui/rule-demo.js');
  const dataIdx = html.indexOf('/js/rule-demos.js');
  assert.ok(tIdx > 0 && dIdx > tIdx && dataIdx > dIdx);
});

test('lang packs have rd_ keys without apostrophes in English', () => {
  const env = createEnv();
  env.loadScript('public/js/lang/zh.js');
  env.loadScript('public/js/lang/en.js');
  const zh = env.win.__LANG.zh;
  const en = env.win.__LANG.en;
  const keys = ['rd_prev', 'rd_next', 'rd_replay', 'rd_play', 'rd_pause', 'rd_step_of', 'rd_close'];
  for (const k of keys) {
    assert.ok(zh[k], 'zh missing ' + k);
    assert.ok(en[k], 'en missing ' + k);
    assert.equal(en[k].includes("'"), false, k + ' en must not contain apostrophes');
    assert.equal((zh[k].match(/%s/g) || []).length, (en[k].match(/%s/g) || []).length, k + ' placeholder mismatch');
  }
});

const BATCH1_GAMES = ['doudizhu', 'gomoku', 'chinesechess', 'uno', 'undercover', 'werewolf', 'paodekuai', 'monopoly'];
const BATCH2_GAMES = [
  'chess', 'checkers', 'reversi', 'go9', 'connect4', 'tictactoe',
  'bigtwo', 'guandan', 'texas', 'blackjack', 'hearts', 'rummikub', 'liarsbar', 'exploding-kittens',
];
const BATCH3_GAMES = [
  'sudoku', 'minesweeper', 'battleship', '2048', 'numberbomb', 'twentyfour',
  'davinci', 'oldmaid', 'liarsdice', 'mahjong-cantonese', 'mahjong-sichuan', 'flightchess', 'sanguo',
];
const BATCH4_GAMES = [
  'airhockey', 'bubblegulp', 'charades', 'drawguess', 'minigolf', 'pool',
  'quizrace', 'reflexparty', 'sheeptile', 'snakebattle', 'suikabattle', 'truthdare', 'turtlesoup',
];
const BATCH5_GAMES = ['jungle', 'wallrace', 'mole', 'codewords'];
const ALL_GAMES = [...BATCH1_GAMES, ...BATCH2_GAMES, ...BATCH3_GAMES, ...BATCH4_GAMES, ...BATCH5_GAMES];

test('all demos have valid steps, non-empty zh/en, no en apostrophes, unique item ids, 0-100 coords', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const demos = env.win.RULE_DEMOS;

  for (const g of ALL_GAMES) {
    const d = demos[g];
    assert.ok(d, 'missing demo for ' + g);
    assert.ok(Array.isArray(d.steps), g + ' steps must be array');
    const isStrictBatch = BATCH2_GAMES.includes(g) || BATCH3_GAMES.includes(g) || BATCH4_GAMES.includes(g) || BATCH5_GAMES.includes(g);
    const minSteps = isStrictBatch ? 4 : 3;
    assert.ok(d.steps.length >= minSteps && d.steps.length <= 5, g + ' steps count invalid: ' + d.steps.length);

    d.steps.forEach((step, idx) => {
      assert.equal(typeof step.zh, 'string');
      assert.equal(typeof step.en, 'string');
      assert.ok(step.zh.trim().length > 0, g + ' step ' + idx + ' zh empty');
      assert.ok(step.en.trim().length > 0, g + ' step ' + idx + ' en empty');
      assert.equal(step.en.includes("'"), false, g + ' step ' + idx + ' en contains apostrophe');
      if (isStrictBatch) {
        const hanziCount = (step.zh.match(/[\u4e00-\u9fff]/g) || []).length;
        assert.ok(hanziCount <= 34, g + ' step ' + idx + ' zh hanzi > 34: ' + hanziCount);
        assert.ok(step.en.length <= 85, g + ' step ' + idx + ' en > 85 chars: ' + step.en.length);
      }

      const seen = new Set();
      (step.items || []).forEach((it) => {
        assert.ok(it.id, g + ' step ' + idx + ' item missing id');
        assert.equal(seen.has(it.id), false, g + ' step ' + idx + ' duplicate item id ' + it.id);
        seen.add(it.id);

        assert.ok(typeof it.x === 'number' && it.x >= 0 && it.x <= 100, g + ' step ' + idx + ' bad x');
        assert.ok(typeof it.y === 'number' && it.y >= 0 && it.y <= 100, g + ' step ' + idx + ' bad y');
        if (it.k === 'line') {
          assert.ok(it.x1 >= 0 && it.x1 <= 100 && it.x2 >= 0 && it.x2 <= 100);
          assert.ok(it.y1 >= 0 && it.y1 <= 100 && it.y2 >= 0 && it.y2 <= 100);
        }
        if (typeof it.enText === 'string') {
          assert.equal(it.enText.includes("'"), false, g + ' step ' + idx + ' enText apostrophe');
          if (isStrictBatch && it.k === 'label') {
            assert.ok(it.enText.length <= 14, g + ' step ' + idx + ' label enText > 14: ' + it.enText);
          }
          if (BATCH3_GAMES.includes(g) && it.k === 'card') {
            for (const word of it.enText.split(/\s+/)) {
              assert.ok(word.length <= 7, g + ' step ' + idx + ' card word > 7: ' + word);
            }
          }
        }
      });
    });
  }
});

test('gomoku: stone count diff <= 1 per step and final step has 5 collinear same-color stones', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const gomoku = env.win.RULE_DEMOS.gomoku;

  gomoku.steps.forEach((step, idx) => {
    const stones = step.items.filter((it) => it.k === 'stone');
    const black = stones.filter((s) => s.color === 'black').length;
    const white = stones.filter((s) => s.color === 'white').length;
    assert.ok(Math.abs(black - white) <= 1, 'step ' + idx + ' black/white diff > 1: ' + black + ' vs ' + white);
  });

  const last = gomoku.steps[gomoku.steps.length - 1];
  const line = last.items.find((it) => it.k === 'line');
  assert.ok(line, 'last step must have highlight line');

  const dx = line.x2 - line.x1;
  const dy = line.y2 - line.y1;
  const onSegment = (color) => last.items.filter((it) => {
    if (it.k !== 'stone' || it.color !== color) return false;
    const cross = (it.x - line.x1) * dy - (it.y - line.y1) * dx;
    const minX = Math.min(line.x1, line.x2) - 0.01;
    const maxX = Math.max(line.x1, line.x2) + 0.01;
    const minY = Math.min(line.y1, line.y2) - 0.01;
    const maxY = Math.max(line.y1, line.y2) + 0.01;
    return Math.abs(cross) < 1e-6 && it.x >= minX && it.x <= maxX && it.y >= minY && it.y <= maxY;
  });

  assert.ok(onSegment('black').length === 5 || onSegment('white').length === 5, 'expected 5 same-color stones along highlight line');
});

test('RuleDemo: rapid clicks match direct go(i) with no stale elements', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/rule-demo.js');
  env.loadScript('public/js/rule-demos.js');

  const demoData = env.win.RULE_DEMOS.doudizhu;
  const c1 = env.doc.createElement('div');
  const c2 = env.doc.createElement('div');
  env.doc.body.appendChild(c1);
  env.doc.body.appendChild(c2);

  const api1 = env.win.RuleDemo.mount(c1, demoData, { lang: 'zh' });
  const nextBtn = c1.querySelector('.rd-btn-next');
  nextBtn.click();
  nextBtn.click();
  nextBtn.click();
  // Step 0/1 items (e.g. k1..k3) are flushed immediately; advance 200ms for step 2->3 160ms fade-out
  assert.equal(c1.querySelector('[data-rd-id="k1"]'), null);
  env.advanceMs(200);

  const api2 = env.win.RuleDemo.mount(c2, demoData, { lang: 'zh' });
  api2.go(3);
  env.advanceMs(200);

  const ids1 = c1.querySelectorAll('.rd-item').map((el) => el.getAttribute('data-rd-id')).sort();
  const ids2 = c2.querySelectorAll('.rd-item').map((el) => el.getAttribute('data-rd-id')).sort();
  assert.deepEqual(ids1, ids2);
  assert.equal(c1.querySelector('.rd-caption').textContent, demoData.steps[3].zh);

  api1.destroy();
  api2.destroy();
  assert.equal(env.timers.size, 0);
});

test('RuleDemo: autoplay stops at last step, manual click stops autoplay, destroy clears all timers', () => {
  const env = createEnv();
  env.loadScript('public/js/ui/rule-demo.js');
  env.loadScript('public/js/rule-demos.js');

  const demoData = env.win.RULE_DEMOS.undercover; // 4 steps
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  const api = env.win.RuleDemo.mount(box, demoData, { lang: 'zh' });

  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[0].zh);
  env.advanceMs(3200);
  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[1].zh);
  env.advanceMs(3200);
  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[2].zh);
  env.advanceMs(3200);
  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[3].zh);
  assert.equal(box.querySelector('.rd-btn-next').textContent, '重播');

  // Does not loop past last step
  env.advanceMs(6400);
  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[3].zh);

  // Manual click stops autoplay
  api.go(0);
  api.play();
  box.querySelector('.rd-btn-next').click();
  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[1].zh);
  env.advanceMs(10000);
  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[1].zh);

  // destroy clears any remaining timers
  api.play();
  assert.ok(env.timers.size > 0);
  api.destroy();
  assert.equal(env.timers.size, 0);
});

test('RuleDemo: reduced motion does not auto-play', () => {
  const env = createEnv({ reducedMotion: true });
  env.loadScript('public/js/ui/rule-demo.js');
  env.loadScript('public/js/rule-demos.js');

  const demoData = env.win.RULE_DEMOS.gomoku;
  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  const api = env.win.RuleDemo.mount(box, demoData, { lang: 'zh' });

  assert.equal(env.timers.size, 0);
  env.advanceMs(10000);
  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[0].zh);

  box.querySelector('.rd-btn-next').click();
  assert.equal(box.querySelector('.rd-caption').textContent, demoData.steps[1].zh);
  api.destroy();
});

test('showGameTutorial: demo card presence, collapsible details, single backdrop listener across 3 open/close cycles', () => {
  const env = createEnv();
  env.loadScript('public/js/lang/zh.js');
  env.loadScript('public/js/lang/en.js');
  env.loadScript('public/js/ui/rule-demo.js');
  env.loadScript('public/js/rule-demos.js');
  env.loadScript('public/js/tutorials.js');

  const triggerBtn = env.doc.createElement('button');
  env.doc.body.appendChild(triggerBtn);
  triggerBtn.focus();

  // Game WITH demo: doudizhu
  env.win.showGameTutorial('doudizhu');
  const overlay = env.doc.getElementById('tutorialOverlay');
  assert.ok(overlay);
  assert.equal(overlay.style.display, 'flex');
  assert.ok(overlay.querySelector('.rd-dialog').getAttribute('role') === 'dialog');
  assert.ok(overlay.querySelector('.rd-dialog').getAttribute('aria-modal') === 'true');
  assert.ok(overlay.querySelector('.rd-card'), 'doudizhu should have demo card');

  const details1 = overlay.querySelectorAll('details');
  assert.equal(details1.length, 7);
  details1.forEach((d, i) => {
    assert.equal(Boolean(d.open), i === 0, 'only first details should be open');
  });

  // Focus entered dialog, close restores focus and clears timers
  assert.equal(env.doc.activeElement, overlay.querySelector('.rd-close'));
  overlay.querySelector('.rd-close').click();
  assert.equal(overlay.style.display, 'none');
  assert.equal(env.doc.activeElement, triggerBtn);
  assert.equal(env.timers.size, 0);

  // Game WITHOUT demo: temporarily remove demo entry to verify fallback
  const savedTruthDare = env.win.RULE_DEMOS.truthdare;
  delete env.win.RULE_DEMOS.truthdare;
  env.win.showGameTutorial('truthdare');
  assert.equal(overlay.querySelector('.rd-card'), null, 'game without demo should not have demo card');
  env.win.RULE_DEMOS.truthdare = savedTruthDare;
  const details2 = overlay.querySelectorAll('details');
  assert.equal(details2.length, 7);
  assert.equal(Boolean(details2[0].open), true);
  assert.equal(Boolean(details2[1].open), false);

  // Close via Escape key
  env.doc.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {} });
  assert.equal(overlay.style.display, 'none');

  // 3rd open and close via backdrop click
  env.win.showGameTutorial('uno');
  assert.ok(overlay.querySelector('.rd-card'));
  overlay.click({ target: overlay });
  assert.equal(overlay.style.display, 'none');
  assert.equal(env.timers.size, 0);

  // Backdrop click listener bound only once
  assert.equal((overlay.listeners.click || []).length, 1);
});

test('rule demos: positions shown are legal (no facing generals, the open three is open)', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  for (const step of env.win.RULE_DEMOS.chinesechess.steps) {
    const red = step.items.find((i) => i.text === '帅');
    const black = step.items.find((i) => i.text === '将');
    const between = step.items.filter((i) => i.k === 'xq' && i.x === red.x && i.y < red.y && i.y > black.y);
    assert.ok(red.x !== black.x || between.length > 0, step.zh);
  }
  const three = env.win.RULE_DEMOS.gomoku.steps[2].items;
  for (const x of [26, 74]) assert.ok(!three.some((i) => i.x === x && i.y === 50), 'end of the three is free');
});

function estimateTextWidth(str, nonAsciiW, asciiW) {
  let w = 0;
  for (const ch of String(str || '')) {
    w += ch.charCodeAt(0) > 127 ? nonAsciiW : asciiW;
  }
  return w;
}

function estimateItemRect(it, lang) {
  if (it.k === 'line') return null;
  const cx = (it.x / 100) * 283;
  const cy = (it.y / 100) * 168;
  const txt = lang === 'en' ? (it.enText !== undefined ? it.enText : (it.text || '')) : (it.text || '');
  let w = 24;
  let h = 24;
  if (it.k === 'card') { w = 34; h = 48; }
  else if (it.k === 'uno') { w = 38; h = 54; }
  else if (it.k === 'rtile') { w = 28; h = 40; }
  else if (it.k === 'ek') { w = 42; h = 56; }
  else if (it.k === 'tile') { w = 60; h = 48; }
  else if (it.k === 'dice') { w = 30; h = 30; }
  else if (it.k === 'token') { w = 18; h = 18; }
  else if (it.k === 'stone') { w = 22; h = 22; }
  else if (it.k === 'xq' || it.k === 'piece') { w = 24; h = 24; }
  else if (it.k === 'disc') { w = 20; h = 20; }
  else if (it.k === 'mark') { w = 28; h = 28; }
  else if (it.k === 'num' || it.k === 'ship') { w = 26; h = 26; }
  else if (it.k === 'hit' || it.k === 'miss' || it.k === 'flag' || it.k === 'mine' || it.k === 'plane') { w = 22; h = 22; }
  else if (it.k === 'mj') { w = 26; h = 36; }
  else if (it.k === 'ball') { const d = Number(it.d) || 20; w = d; h = d; }
  else if (it.k === 'prompt') { w = it.wide ? 164 : 108; h = it.wide ? 42 : 46; }
  else if (it.k === 'snake') { w = 20; h = 18; }
  else if (it.k === 'st') { w = 28; h = 32; }
  else if (it.k === 'sketch') { w = 56; h = 42; }
  else if (it.k === 'soup') { w = 42; h = 34; }
  else if (it.k === 'man') {
    w = Math.max(34, estimateTextWidth(txt, 11, 7) + 12);
    h = 52;
  } else if (it.k === 'label') {
    w = estimateTextWidth(txt, 12, 7.3) + 22;
    h = 28;
  }
  return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
}

test('all demos stay inside 283x168 stage and batch-2/3/4 labels do not overlap other items > 3px (zh & en)', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const demos = env.win.RULE_DEMOS;

  for (const g of ALL_GAMES) {
    const d = demos[g];
    const checkOverlap = BATCH2_GAMES.includes(g) || BATCH3_GAMES.includes(g) || BATCH4_GAMES.includes(g) || BATCH5_GAMES.includes(g);
    d.steps.forEach((step, idx) => {
      for (const lang of ['zh', 'en']) {
        const rects = step.items
          .map((it) => ({ it, rect: estimateItemRect(it, lang) }))
          .filter((x) => x.rect !== null);
        for (const { it, rect } of rects) {
          assert.ok(
            rect.left >= -0.01 && rect.right <= 283.01 && rect.top >= -0.01 && rect.bottom <= 168.01,
            `${g} step ${idx} (${lang}) ${it.id} out of bounds: ${JSON.stringify(rect)}`
          );
        }
        if (checkOverlap) {
          for (let i = 0; i < rects.length; i++) {
            if (rects[i].it.k !== 'label') continue;
            for (let j = 0; j < rects.length; j++) {
              if (i === j) continue;
              const a = rects[i].rect;
              const b = rects[j].rect;
              const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (ox > 0 && oy > 0) {
                const overlap = Math.min(ox, oy);
                assert.ok(
                  overlap <= 3,
                  `${g} step ${idx} (${lang}) label ${rects[i].it.id} overlaps ${rects[j].it.id} by ${overlap.toFixed(1)}px`
                );
              }
            }
          }
        }
      }
    });
  }
});

test('reversi: legal moves and flipped stones match Reversi rules', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const reversi = env.win.RULE_DEMOS.reversi;
  const xs = [32, 44, 56, 68];
  const ys = [20, 40, 60, 80];
  const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

  function toBoard(items) {
    const b = Array.from({ length: 4 }, () => Array(4).fill(null));
    for (const it of items) {
      if (it.k !== 'stone') continue;
      const c = xs.indexOf(it.x);
      const r = ys.indexOf(it.y);
      assert.ok(c >= 0 && r >= 0, 'stone not on cell center');
      b[r][c] = it.color;
    }
    return b;
  }

  function getFlips(board, row, col, color) {
    const enemy = color === 'black' ? 'white' : 'black';
    const out = [];
    for (const [dr, dc] of DIRS) {
      const line = [];
      let r = row + dr;
      let c = col + dc;
      while (r >= 0 && r < 4 && c >= 0 && c < 4 && board[r][c] === enemy) {
        line.push(`${r},${c}`);
        r += dr;
        c += dc;
      }
      if (line.length > 0 && r >= 0 && r < 4 && c >= 0 && c < 4 && board[r][c] === color) {
        out.push(...line);
      }
    }
    return out;
  }

  for (let s = 0; s < 3; s++) {
    const prev = toBoard(reversi.steps[s].items);
    const next = toBoard(reversi.steps[s + 1].items);
    const placed = [];
    const flipped = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (prev[r][c] === null && next[r][c] !== null) placed.push({ r, c, color: next[r][c] });
        else if (prev[r][c] !== null && next[r][c] !== prev[r][c]) flipped.push(`${r},${c}`);
      }
    }
    assert.equal(placed.length, 1, `reversi step ${s}->${s + 1} should place exactly 1 stone`);
    const expected = getFlips(prev, placed[0].r, placed[0].c, placed[0].color).sort();
    assert.ok(expected.length > 0, `reversi step ${s}->${s + 1} move must flip at least 1 stone`);
    assert.deepEqual(flipped.sort(), expected, `reversi step ${s}->${s + 1} flipped stones mismatch`);
  }
});

test('go9: captured stone group in capture step has zero liberties', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const go9 = env.win.RULE_DEMOS.go9;
  const xs = [14, 26, 38, 50, 62, 74, 86];
  const ys = [16, 33, 50, 67, 84];

  function toBoard(items) {
    const b = Array.from({ length: 5 }, () => Array(7).fill(null));
    for (const it of items) {
      if (it.k !== 'stone') continue;
      const c = xs.indexOf(it.x);
      const r = ys.indexOf(it.y);
      assert.ok(c >= 0 && r >= 0, 'go9 stone not on intersection');
      b[r][c] = it.color;
    }
    return b;
  }

  const prev = toBoard(go9.steps[1].items);
  const next = toBoard(go9.steps[2].items);
  const captured = [];
  const added = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 7; c++) {
      if (prev[r][c] !== null && next[r][c] === null) captured.push({ r, c, color: prev[r][c] });
      if (prev[r][c] === null && next[r][c] !== null) added.push({ r, c, color: next[r][c] });
    }
  }
  assert.equal(added.length, 1);
  assert.ok(captured.length >= 1);

  const beforeCapture = prev.map((row) => row.slice());
  beforeCapture[added[0].r][added[0].c] = added[0].color;

  // BFS from captured stone to measure liberties before removal
  const vis = new Set([`${captured[0].r},${captured[0].c}`]);
  const q = [captured[0]];
  const libs = new Set();
  while (q.length) {
    const cur = q.shift();
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      if (nr < 0 || nr >= 5 || nc < 0 || nc >= 7) continue;
      if (beforeCapture[nr][nc] === null) libs.add(`${nr},${nc}`);
      else if (beforeCapture[nr][nc] === captured[0].color && !vis.has(`${nr},${nc}`)) {
        vis.add(`${nr},${nc}`);
        q.push({ r: nr, c: nc });
      }
    }
  }
  assert.equal(libs.size, 0, 'captured group must have 0 liberties');
});

test('connect4: all discs have gravity support and final step has 4 collinear discs', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const c4 = env.win.RULE_DEMOS.connect4;
  const xs = [23, 32, 41, 50, 59, 68, 77];
  const ys = [12.5, 27.5, 42.5, 57.5, 72.5, 87.5];

  c4.steps.forEach((step, idx) => {
    const grid = Array.from({ length: 6 }, () => Array(7).fill(null));
    let yellow = 0;
    let red = 0;
    for (const it of step.items) {
      if (it.k !== 'disc') continue;
      const c = xs.indexOf(it.x);
      const r = ys.indexOf(it.y);
      assert.ok(c >= 0 && r >= 0, `connect4 step ${idx} disc off grid`);
      grid[r][c] = it.color;
      if (it.color === 'yellow') yellow++;
      else red++;
    }
    assert.ok(Math.abs(yellow - red) <= 1, `connect4 step ${idx} count diff > 1`);
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 7; c++) {
        if (grid[r][c] !== null) {
          assert.ok(grid[r + 1][c] !== null, `connect4 step ${idx} floating disc at (${r},${c})`);
        }
      }
    }
  });

  const last = c4.steps[c4.steps.length - 1];
  const line = last.items.find((it) => it.k === 'line');
  assert.ok(line);
  const dx = line.x2 - line.x1;
  const dy = line.y2 - line.y1;
  const onLine = (color) => last.items.filter((it) => {
    if (it.k !== 'disc' || it.color !== color) return false;
    const cross = (it.x - line.x1) * dy - (it.y - line.y1) * dx;
    return Math.abs(cross) < 1e-6
      && it.x >= Math.min(line.x1, line.x2) - 0.01 && it.x <= Math.max(line.x1, line.x2) + 0.01
      && it.y >= Math.min(line.y1, line.y2) - 0.01 && it.y <= Math.max(line.y1, line.y2) + 0.01;
  });
  assert.ok(onLine('yellow').length === 4 || onLine('red').length === 4, 'expected 4 discs along winline');
});

test('tictactoe: counts differ by <= 1, win step has unique 3-in-a-row, draw step is full with no winner', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const ttt = env.win.RULE_DEMOS.tictactoe;
  const xs = [33.3, 50, 66.7];
  const ys = [22, 50, 78];
  const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

  function getWinners(items) {
    const board = Array(9).fill(null);
    for (const it of items) {
      if (it.k !== 'mark') continue;
      const c = xs.indexOf(it.x);
      const r = ys.indexOf(it.y);
      assert.ok(c >= 0 && r >= 0);
      board[r * 3 + c] = it.text;
    }
    const winners = new Set();
    for (const [a, b, c] of LINES) {
      if (board[a] && board[a] === board[b] && board[b] === board[c]) winners.add(board[a]);
    }
    return { board, winners };
  }

  ttt.steps.forEach((step, idx) => {
    const marks = step.items.filter((it) => it.k === 'mark');
    const xCount = marks.filter((m) => m.text === 'X').length;
    const oCount = marks.filter((m) => m.text === 'O').length;
    assert.ok(Math.abs(xCount - oCount) <= 1, `tictactoe step ${idx} diff > 1`);
  });

  const winRes = getWinners(ttt.steps[2].items);
  assert.equal(winRes.winners.size, 1, 'win step must have exactly one winning side');

  const drawRes = getWinners(ttt.steps[3].items);
  assert.equal(drawRes.board.every(Boolean), true, 'draw step must fill all 9 cells');
  assert.equal(drawRes.winners.size, 0, 'draw step must have no winner');
});

test('chess: final step is checkmate for Black on partial ranks 8..4 (top/left/right are real edges)', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const chess = env.win.RULE_DEMOS.chess;
  const last = chess.steps[chess.steps.length - 1];

  // Partial board represents ranks 8..4 (rows 0..4) and files a..h (cols 0..7):
  // Top (row 0 = rank 8), Left (col 0 = file a), Right (col 7 = file h) are real board edges.
  // Bottom (row 4 = rank 4) continues off-screen; Black pieces here sit on rows 0..1.
  const board = Array.from({ length: 5 }, () => Array(8).fill(null));
  for (const it of last.items) {
    if (it.k !== 'piece') continue;
    const c = Math.round((it.x - 15) / 10);
    const r = Math.round((it.y - 18) / 16);
    assert.ok(c >= 0 && c < 8 && r >= 0 && r < 5);
    board[r][c] = { color: it.color, text: it.text };
  }

  function inBounds(r, c) {
    return r >= 0 && r < 5 && c >= 0 && c < 8;
  }

  function isBlackKingInCheck(b) {
    let kr = -1;
    let kc = -1;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 8; c++) {
        if (b[r][c] && b[r][c].color === 'black' && b[r][c].text === '♚') {
          kr = r;
          kc = c;
        }
      }
    }
    assert.ok(kr >= 0, 'black king missing');
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 8; c++) {
        const p = b[r][c];
        if (!p || p.color !== 'white') continue;
        if (p.text === '♟') {
          if (r - 1 === kr && Math.abs(c - kc) === 1) return true;
        } else if (p.text === '♞') {
          const dr = Math.abs(r - kr);
          const dc = Math.abs(c - kc);
          if ((dr === 1 && dc === 2) || (dr === 2 && dc === 1)) return true;
        } else if (p.text === '♚') {
          if (Math.abs(r - kr) <= 1 && Math.abs(c - kc) <= 1) return true;
        } else {
          const dirs = p.text === '♜'
            ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
            : p.text === '♝'
              ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
              : [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
          for (const [dr, dc] of dirs) {
            let nr = r + dr;
            let nc = c + dc;
            while (inBounds(nr, nc)) {
              if (nr === kr && nc === kc) return true;
              if (b[nr][nc]) break;
              nr += dr;
              nc += dc;
            }
          }
        }
      }
    }
    return false;
  }

  assert.equal(isBlackKingInCheck(board), true, 'black king must be in check');

  let legalEscapes = 0;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== 'black') continue;
      const targets = [];
      if (p.text === '♚') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr || dc) targets.push([r + dr, c + dc]);
          }
        }
      } else if (p.text === '♟') {
        if (inBounds(r + 1, c) && !board[r + 1][c]) {
          targets.push([r + 1, c]);
          if (r === 1 && inBounds(r + 2, c) && !board[r + 2][c]) targets.push([r + 2, c]);
        }
        for (const dc of [-1, 1]) {
          if (inBounds(r + 1, c + dc) && board[r + 1][c + dc] && board[r + 1][c + dc].color === 'white') {
            targets.push([r + 1, c + dc]);
          }
        }
      }
      for (const [nr, nc] of targets) {
        if (!inBounds(nr, nc)) continue;
        if (board[nr][nc] && board[nr][nc].color === 'black') continue;
        const copy = board.map((row) => row.slice());
        copy[nr][nc] = p;
        copy[r][c] = null;
        if (!isBlackKingInCheck(copy)) legalEscapes++;
      }
    }
  }
  assert.equal(legalEscapes, 0, 'black must have no legal move to escape checkmate');
});

test('reversi flip: no animation in reduced motion, and mid-flip Next leaves no squashed stone or leaked timer', () => {
  // 1. Reduced motion: immediate color swap, no animation, no flip timer
  const envReduced = createEnv({ reducedMotion: true });
  envReduced.loadScript('public/js/ui/rule-demo.js');
  envReduced.loadScript('public/js/rule-demos.js');
  const box1 = envReduced.doc.createElement('div');
  envReduced.doc.body.appendChild(box1);
  const api1 = envReduced.win.RuleDemo.mount(box1, envReduced.win.RULE_DEMOS.reversi, { lang: 'zh' });
  const s11El1 = box1.querySelector('[data-rd-id="s11"]');
  assert.ok(s11El1.querySelector('.rd-stone-white'));

  box1.querySelector('.rd-btn-next').click();
  assert.ok(s11El1.querySelector('.rd-stone-black'));
  assert.equal(s11El1.querySelector('.rd-stone-white'), null);
  assert.equal(s11El1._lastAnim, undefined);
  assert.equal(envReduced.timers.size, 0);
  api1.destroy();

  // 2. Normal motion: 280ms scaleX(0) flip starts, and mid-flip Next cancels cleanly
  const env = createEnv({ reducedMotion: false });
  env.loadScript('public/js/ui/rule-demo.js');
  env.loadScript('public/js/rule-demos.js');
  const box2 = env.doc.createElement('div');
  env.doc.body.appendChild(box2);
  const api2 = env.win.RuleDemo.mount(box2, env.win.RULE_DEMOS.reversi, { lang: 'zh' });
  const nextBtn = box2.querySelector('.rd-btn-next');

  nextBtn.click(); // step 0 -> step 1: s11 flips white -> black
  const s11El2 = box2.querySelector('[data-rd-id="s11"]');
  const flipAnim = s11El2._lastAnim;
  assert.ok(flipAnim, 'expected flip animation');
  assert.equal(flipAnim.opts.duration, 280);
  assert.ok(flipAnim.frames.some((f) => String(f.transform || '').includes('scaleX(0)')));

  // Mid-animation at 70ms (before 140ms midpoint): still white
  env.advanceMs(70);
  assert.ok(s11El2.querySelector('.rd-stone-white'));
  assert.equal(flipAnim.cancelled, false);

  // Click Next mid-flip -> step 2 (s11 stays black, s21 flips white)
  nextBtn.click();
  assert.equal(flipAnim.cancelled, true, 'in-flight flip animation must be cancelled');
  assert.ok(s11El2.querySelector('.rd-stone-black'), 'stone must show step 2 color immediately');
  assert.equal(String(s11El2.style.transform || '').includes('scaleX(0)'), false);

  env.advanceMs(500);
  assert.ok(box2.querySelector('[data-rd-id="s21"]').querySelector('.rd-stone-white'));
  api2.destroy();
  assert.equal(env.timers.size, 0);
});

test('checkers: every disc sits on a dark square and each jump passes over the disc it removes', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const { steps } = env.win.RULE_DEMOS.checkers;
  const cell = (x, y) => [Math.floor((x - 10) / 10), Math.floor((y - 10) / 16)];
  const discs = (step) => step.items.filter((it) => it.k === 'disc');
  let jumps = 0;
  steps.forEach((step, i) => {
    discs(step).forEach((d) => {
      const [c, r] = cell(d.x, d.y);
      assert.equal((c + r) % 2, 1, `step ${i} ${d.id} is on a light square`);
    });
    const line = step.items.find((it) => it.id === 'jline');
    if (!line) return;
    const mover = discs(step).find((d) => { const p = discs(steps[i - 1]).find((q) => q.id === d.id); return p && (p.x !== d.x || p.y !== d.y); });
    const from = discs(steps[i - 1]).find((d) => d.id === mover.id);
    const mid = [(from.x + mover.x) / 2, (from.y + mover.y) / 2];
    const gone = discs(steps[i - 1]).filter((d) => !discs(step).some((q) => q.id === d.id));
    assert.equal(gone.map((d) => [d.color, d.x, d.y].join()).join(' '), ['black', ...mid].join(), `step ${i} must remove the jumped disc`);
    jumps++;
  });
  assert.equal(jumps, 2);
});

test('minesweeper: every revealed number equals adjacent mine count', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const ms = env.win.RULE_DEMOS.minesweeper;
  const xs = [26, 38, 50, 62, 74];
  const ys = [17, 35, 53, 71];

  ms.steps.forEach((step, idx) => {
    const mines = Array.from({ length: 4 }, () => Array(5).fill(false));
    for (const it of step.items) {
      const c = xs.indexOf(it.x);
      const r = ys.indexOf(it.y);
      if (it.k === 'mine' || it.hasMine === true) {
        assert.ok(c >= 0 && r >= 0, `minesweeper step ${idx} mine off grid`);
        mines[r][c] = true;
      }
    }
    for (const it of step.items) {
      if (it.k !== 'num' || it.theme !== 'ms') continue;
      const c = xs.indexOf(it.x);
      const r = ys.indexOf(it.y);
      assert.ok(c >= 0 && r >= 0, `minesweeper step ${idx} num off grid`);
      assert.equal(mines[r][c], false, `minesweeper step ${idx} mine cell cannot show ms number`);
      let adj = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < 4 && nc >= 0 && nc < 5 && mines[nr][nc]) adj++;
        }
      }
      const shown = it.text === '' ? 0 : Number(it.text);
      assert.equal(shown, adj, `minesweeper step ${idx} (${r},${c}) shows ${shown}, expected ${adj}`);
    }
  });

  const last = ms.steps[ms.steps.length - 1];
  assert.ok(last.items.some((it) => it.k === 'mine' && it.exploded), 'final step must show exploded mine');
});

test('2048: every step equals previous board slid in step.dir plus at most one spawned tile', () => {
  const game2048 = require(path.join(root, 'games/lib/game2048'));
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const steps = env.win.RULE_DEMOS['2048'].steps;
  const xs = [33.5, 44.5, 55.5, 66.5];
  const ys = [17, 35, 53, 71];

  function toGrid(items) {
    const g = Array.from({ length: 4 }, () => Array(4).fill(0));
    for (const it of items) {
      if (it.k !== 'num') continue;
      const c = xs.indexOf(it.x);
      const r = ys.indexOf(it.y);
      assert.ok(c >= 0 && r >= 0, '2048 tile off grid');
      g[r][c] = Number(it.text);
    }
    return g;
  }

  for (let s = 0; s < steps.length - 1; s++) {
    const prev = toGrid(steps[s].items);
    const next = toGrid(steps[s + 1].items);
    const dir = steps[s + 1].dir;
    assert.ok(['up', 'down', 'left', 'right'].includes(dir), `2048 step ${s + 1} missing move dir`);
    const moved = game2048.move(prev, dir);
    assert.equal(moved.changed, true, `2048 step ${s}->${s + 1} (${dir}) must change board`);
    let spawns = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (moved.grid[r][c] !== 0) {
          assert.equal(next[r][c], moved.grid[r][c], `2048 step ${s + 1} mismatch at (${r},${c})`);
        } else if (next[r][c] !== 0) {
          assert.ok(next[r][c] === 2 || next[r][c] === 4, `2048 step ${s + 1} bad spawn ${next[r][c]}`);
          spawns++;
        }
      }
    }
    assert.ok(spawns <= 1, `2048 step ${s + 1} spawned ${spawns} tiles`);
  }
});

test('sudoku: no duplicate digits in any row, column, or 3x3 box', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const steps = env.win.RULE_DEMOS.sudoku.steps;
  const xs = [20, 32, 44, 56, 68, 80];
  const ys = [27, 49, 71];

  steps.forEach((step, idx) => {
    const grid = Array.from({ length: 3 }, () => Array(6).fill(0));
    const badCells = [];
    for (const it of step.items) {
      if (it.k !== 'num') continue;
      const c = xs.indexOf(it.x);
      const r = ys.indexOf(it.y);
      assert.ok(c >= 0 && r >= 0, `sudoku step ${idx} cell off grid`);
      const v = Number(it.text);
      assert.ok(v >= 1 && v <= 9, `sudoku step ${idx} invalid digit ${v}`);
      if (it.theme === 'bad') badCells.push({ r, c, v });
      else grid[r][c] = v;
    }

    for (let r = 0; r < 3; r++) {
      const seen = new Set();
      for (let c = 0; c < 6; c++) {
        if (!grid[r][c]) continue;
        assert.equal(seen.has(grid[r][c]), false, `sudoku step ${idx} row ${r} dup ${grid[r][c]}`);
        seen.add(grid[r][c]);
      }
    }
    for (let c = 0; c < 6; c++) {
      const seen = new Set();
      for (let r = 0; r < 3; r++) {
        if (!grid[r][c]) continue;
        assert.equal(seen.has(grid[r][c]), false, `sudoku step ${idx} col ${c} dup ${grid[r][c]}`);
        seen.add(grid[r][c]);
      }
    }
    for (let b = 0; b < 2; b++) {
      const seen = new Set();
      for (let r = 0; r < 3; r++) {
        for (let c = b * 3; c < (b + 1) * 3; c++) {
          if (!grid[r][c]) continue;
          assert.equal(seen.has(grid[r][c]), false, `sudoku step ${idx} box ${b} dup ${grid[r][c]}`);
          seen.add(grid[r][c]);
        }
      }
    }

    for (const bad of badCells) {
      const boxStart = bad.c < 3 ? 0 : 3;
      let conflicts = false;
      for (let c = 0; c < 6; c++) if (grid[bad.r][c] === bad.v) conflicts = true;
      for (let r = 0; r < 3; r++) if (grid[r][bad.c] === bad.v) conflicts = true;
      for (let r = 0; r < 3; r++) {
        for (let c = boxStart; c < boxStart + 3; c++) if (grid[r][c] === bad.v) conflicts = true;
      }
      assert.equal(conflicts, true, `sudoku step ${idx} bad cell must actually conflict`);
    }
  });

  const last = steps[steps.length - 1];
  const lastNums = last.items.filter((it) => it.k === 'num');
  assert.equal(lastNums.length, 18, 'final sudoku step must fill all 18 cells');
  assert.equal(lastNums.some((it) => it.theme === 'bad'), false);
});

test('liarsdice: revealed matching count matches stated total and bid', () => {
  const { countMatchingDice } = require(path.join(root, 'games/liarsdice'));
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const steps = env.win.RULE_DEMOS.liarsdice.steps;
  const last = steps[steps.length - 1];
  const diceVals = last.items.filter((it) => it.k === 'dice').map((it) => it.value);
  const actual = countMatchingDice([diceVals], last.bidFace, last.onesWild);
  assert.ok(actual >= last.bidQty, `revealed count ${actual} must meet bid ${last.bidQty}`);
  const cntLbl = last.items.find((it) => it.id === 'cntLbl');
  assert.ok(cntLbl && cntLbl.text.includes(String(actual)), 'zh label must include actual count');
  assert.ok(cntLbl && cntLbl.enText.includes(String(actual)), 'en label must include actual count');
  assert.ok(last.zh.includes('共 ' + actual), 'zh caption must state actual total');
  assert.ok(last.en.includes('make ' + actual), 'en caption must state actual total');
});

test('twentyfour: solution expression uses all 4 cards once each and equals 24', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const steps = env.win.RULE_DEMOS.twentyfour.steps;
  const cards = steps[0].items.filter((it) => it.k === 'card').map((it) => Number(it.text)).sort((a, b) => a - b);
  assert.equal(cards.length, 4);
  const solStep = steps.find((s) => typeof s.expr === 'string');
  assert.ok(solStep, 'twentyfour must have solution step with expr');
  const used = (solStep.expr.match(/\d+/g) || []).map(Number).sort((a, b) => a - b);
  assert.equal(JSON.stringify(used), JSON.stringify(cards), 'solution must use the exact 4 cards once each');
  const val = Function('"use strict"; return (' + solStep.expr + ')')();
  assert.ok(Math.abs(val - 24) < 1e-6, 'expression must evaluate to 24, got ' + val);
});

test('mahjong-cantonese & mahjong-sichuan: max 4 per tile, 14-tile win decomposes to 4 melds + 1 pair', () => {
  const mjCore = require(path.join(root, 'games/lib/mahjong-core'));
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');

  for (const [id, cfg] of [['mahjong-cantonese', mjCore.CANTONESE], ['mahjong-sichuan', mjCore.SICHUAN]]) {
    const steps = env.win.RULE_DEMOS[id].steps;
    let foundWin = false;
    steps.forEach((step, idx) => {
      const mjs = step.items.filter((it) => it.k === 'mj');
      const counts = {};
      for (const t of mjs) {
        assert.ok(t.suit && Number.isInteger(t.n), `${id} step ${idx} tile ${t.id} missing suit/n`);
        const key = t.suit + ':' + t.n;
        counts[key] = (counts[key] || 0) + 1;
        assert.ok(counts[key] <= 4, `${id} step ${idx} has > 4 of ${key}`);
        if (id === 'mahjong-sichuan') {
          assert.ok(t.suit !== 'feng' && t.suit !== 'jian', 'Sichuan mahjong has no winds/dragons');
          if (step.voidSuit) assert.notEqual(t.suit, step.voidSuit, 'winning hand cannot hold void suit');
        }
      }
      if (mjs.length === 14) {
        const hand = mjs.map((t) => ({ k: t.suit, n: t.n, id: t.id }));
        const res = mjCore.huCheck(hand, [], cfg);
        assert.equal(res.win, true, `${id} step ${idx} 14-tile hand must win`);
        assert.equal(res.type, 'standard', `${id} step ${idx} must be standard 4 melds + 1 pair`);
        foundWin = true;
      }
    });
    assert.ok(foundWin, `${id} must have a 14-tile winning step`);
  }
});

test('RuleDemo: 2048 num merge pops unless reduced motion, and batch-3 elements mount and destroy cleanly', () => {
  const env = createEnv({ reducedMotion: false });
  env.loadScript('public/js/ui/rule-demo.js');
  env.loadScript('public/js/rule-demos.js');

  const box = env.doc.createElement('div');
  env.doc.body.appendChild(box);
  const api = env.win.RuleDemo.mount(box, env.win.RULE_DEMOS['2048'], { lang: 'zh' });
  const t1 = box.querySelector('[data-rd-id="t1"]');
  assert.equal(t1.textContent, '2');
  box.querySelector('.rd-btn-next').click();
  assert.equal(t1.textContent, '4');
  assert.ok(t1._lastAnim && t1._lastAnim.frames.some((f) => String(f.transform || '').includes('scale(1.18)')));
  api.destroy();
  assert.equal(env.timers.size, 0);

  const envRed = createEnv({ reducedMotion: true });
  envRed.loadScript('public/js/ui/rule-demo.js');
  envRed.loadScript('public/js/rule-demos.js');
  const boxRed = envRed.doc.createElement('div');
  envRed.doc.body.appendChild(boxRed);
  const apiRed = envRed.win.RuleDemo.mount(boxRed, envRed.win.RULE_DEMOS['2048'], { lang: 'zh' });
  const t1Red = boxRed.querySelector('[data-rd-id="t1"]');
  boxRed.querySelector('.rd-btn-next').click();
  assert.equal(t1Red.textContent, '4');
  assert.equal(t1Red._lastAnim, undefined);
  apiRed.destroy();

  for (const g of ['battleship', 'mahjong-cantonese', 'flightchess', 'airhockey', 'bubblegulp', 'charades', 'drawguess', 'minigolf', 'pool', 'quizrace', 'reflexparty', 'sheeptile', 'snakebattle', 'suikabattle', 'truthdare', 'turtlesoup']) {
    const b = envRed.doc.createElement('div');
    envRed.doc.body.appendChild(b);
    const a = envRed.win.RuleDemo.mount(b, envRed.win.RULE_DEMOS[g], { lang: 'en' });
    assert.ok(b.querySelector('.rd-stage'));
    a.destroy();
  }
  assert.equal(envRed.timers.size, 0);
});

test('snakebattle: all snake segments sit on grid, are continuous, and do not overlap', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const steps = env.win.RULE_DEMOS.snakebattle.steps;
  const xs = [10, 18, 26, 34, 42, 50, 58, 66, 74, 82, 90];
  const ys = [14, 26, 38, 50, 62, 74, 86];

  steps.forEach((step, idx) => {
    const occupied = new Set();
    for (const prefix of ['b', 'r']) {
      const segs = [];
      for (let i = 0; ; i++) {
        const it = step.items.find((x) => x.k === 'snake' && x.id === prefix + i);
        if (!it) break;
        const c = xs.indexOf(it.x);
        const r = ys.indexOf(it.y);
        assert.ok(c >= 0 && r >= 0, `snakebattle step ${idx} ${it.id} off grid`);
        const key = `${c},${r}`;
        assert.equal(occupied.has(key), false, `snakebattle step ${idx} overlapping cell ${key}`);
        occupied.add(key);
        segs.push({ c, r, head: Boolean(it.head) });
      }
      assert.ok(segs.length >= 3, `snakebattle step ${idx} ${prefix} length < 3`);
      assert.equal(segs[0].head, true, `snakebattle step ${idx} ${prefix}0 must be head`);
      for (let i = 1; i < segs.length; i++) {
        assert.equal(segs[i].head, false);
        const dist = Math.abs(segs[i].c - segs[i - 1].c) + Math.abs(segs[i].r - segs[i - 1].r);
        assert.equal(dist, 1, `snakebattle step ${idx} ${prefix} discontinuous at segment ${i}`);
      }
    }
  });
});

test('sheeptile: uncovered pick enters 7-slot tray and 3 identical tiles clear', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const steps = env.win.RULE_DEMOS.sheeptile.steps;
  const inTray = (step) => step.items.filter((it) => it.k === 'st' && it.y === 80);

  const t4Step0 = steps[0].items.find((it) => it.id === 't4');
  assert.equal(t4Step0.covered, true, 't4 must start covered by t1');
  const tray0 = inTray(steps[0]);
  assert.equal(tray0.length, 2);

  const t4Step1 = steps[1].items.find((it) => it.id === 't4');
  assert.equal(t4Step1.covered, false, 't4 must uncover once t1 moves to tray');
  const tray1 = inTray(steps[1]);
  assert.equal(tray1.length, 3);
  assert.equal(tray1.filter((t) => t.pat === 'leaf').length, 2);

  const tray2 = inTray(steps[2]);
  assert.equal(tray2.length, 1, 'picking 3rd leaf must clear all 3 leaves from tray');
  assert.equal(tray2[0].pat, 'carrot');
});

test('suikabattle: fruit diameters increase with tier and merges follow POINTS order', () => {
  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const steps = env.win.RULE_DEMOS.suikabattle.steps;
  const byTier = new Map();
  for (const step of steps) {
    for (const it of step.items) {
      if (it.k === 'ball' && typeof it.fruitType === 'number') {
        if (byTier.has(it.fruitType)) {
          assert.equal(it.d, byTier.get(it.fruitType), 'same fruit tier must keep consistent diameter');
        }
        byTier.set(it.fruitType, it.d);
      }
    }
  }
  const tiers = [...byTier.keys()].sort((a, b) => a - b);
  for (let i = 1; i < tiers.length; i++) {
    assert.ok(byTier.get(tiers[i]) > byTier.get(tiers[i - 1]), 'larger fruit tier must have larger diameter');
  }
  assert.equal(steps[0].items.filter((it) => it.k === 'ball' && it.fruitType === 0).length, 2);
  assert.ok(steps[1].items.some((it) => it.k === 'ball' && it.fruitType === 1), 'two tier-0 cherries merge into tier-1');
  assert.ok(steps[1].zh.includes('3') && steps[1].en.includes('3'), 'cherry->strawberry merge awards 3 points');
  assert.equal(steps[2].items.filter((it) => it.k === 'ball' && it.fruitType === 10).length, 2);
  assert.equal(steps[3].items.filter((it) => it.k === 'ball' && it.fruitType === 10).length, 0, 'two watermelons vanish');
  assert.ok(steps[2].zh.includes('66') && steps[2].en.includes('66'), 'watermelon merge awards 66 points');
});

test('pool, airhockey, bubblegulp, quizrace, reflexparty, turtlesoup: rules and math match game modules', () => {
  const { ARENA } = require(path.join(root, 'games/bubblegulp'));
  const { RANK_POINTS } = require(path.join(root, 'games/reflexparty'));
  const { RAW_PUZZLES } = require(path.join(root, 'games/lib/turtlesoup-puzzles'));

  const env = createEnv();
  env.loadScript('public/js/rule-demos.js');
  const demos = env.win.RULE_DEMOS;

  // Airhockey: mallets stay in their own halves
  for (const step of demos.airhockey.steps) {
    const m1 = step.items.find((it) => it.id === 'm1');
    const m2 = step.items.find((it) => it.id === 'm2');
    assert.ok(m1.x <= 50, 'player 1 mallet must stay in left half');
    assert.ok(m2.x >= 50, 'player 2 mallet must stay in right half');
  }

  // Pool: solid 3 potted before 8-ball is potted in final step
  assert.ok(demos.pool.steps[1].items.some((it) => it.ballId === 3));
  assert.equal(demos.pool.steps[2].items.some((it) => it.ballId === 3), false);
  assert.equal(demos.pool.steps[3].items.some((it) => it.ballId === 3), false);
  assert.ok(demos.pool.steps[3].items.some((it) => it.ballId === 8));

  // Bubblegulp: engulfed rival radius < EAT_RATIO * hunter radius
  const bgStep3 = demos.bubblegulp.steps[2].items;
  const hunter = bgStep3.find((it) => it.id === 'me2');
  const prey = bgStep3.find((it) => it.id === 'r1');
  assert.ok(prey.d < hunter.d * ARENA.EAT_RATIO, 'prey must be smaller than EAT_RATIO of hunter');

  // Quizrace: arithmetic answers are exact
  const qr = demos.quizrace.steps;
  assert.equal(12 * 3 + 4, Number(qr[1].items.find((it) => it.id === 'o2' && it.tone === 'good').text));
  assert.equal(15 - 6 * 2, Number(qr[2].items.find((it) => it.id === 'o2' && it.tone === 'good').text));

  // Reflexparty: arithmetic answer and rank points match module
  const rp = demos.reflexparty.steps;
  assert.equal(8 * 7, Number(rp[0].items.find((it) => it.id === 'ch2' && it.tone === 'good').text));
  assert.equal(rp[2].zh.includes(`${RANK_POINTS[0]}/${RANK_POINTS[1]}/${RANK_POINTS[2]}`), true);

  // Turtlesoup: sample puzzle text does not spoil puzzle bank
  const bankTexts = RAW_PUZZLES.flatMap((p) => [p.zh.title, p.zh.soup, p.zh.truth, p.en.title, p.en.soup, p.en.truth]);
  const tsTexts = demos.turtlesoup.steps.flatMap((s) =>
    s.items.filter((it) => it.id === 'qCard').flatMap((it) => [it.title, it.enTitle, it.text, it.enText].filter(Boolean))
  );
  assert.ok(tsTexts.length >= 2);
  for (const sample of tsTexts) {
    assert.equal(bankTexts.some((b) => b.includes(sample)), false, 'turtlesoup demo must not spoil puzzle bank: ' + sample);
  }
});
