'use strict';

// Regression tests for the v2.9 review of the new games: turns left behind by a player who went away,
// clients whose clock differs from the server, ghost clicks, and a few rule gaps.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

// ---- Real server (own port) ----
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const PORT = 3296;
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function withServer(fn) {
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  const open = [];
  const connect = () => new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    const c = { ws, errors: [], last: {}, state: null };
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      c.last[m.type] = m;
      if (m.state) c.state = m.state;
      if (m.type === 'error') c.errors.push(m.code);
    });
    c.send = (type, data) => ws.send(JSON.stringify({ type, data }));
    c.move = async (data) => { c.send('game_move', data); await delay(120); };
    ws.on('open', () => { open.push(ws); res(c); });
    ws.on('error', rej);
  });
  // A started room with n players; seats[0] is the room host.
  const startRoom = async (game, n, options) => {
    const seats = [await connect()];
    seats[0].send('create_room', { game, lang: 'en' });
    await delay(150);
    const roomId = seats[0].last.room_created.roomId;
    for (const k of Object.keys(options || {})) seats[0].send('set_option', { key: k, value: options[k] });
    for (let i = 1; i < n; i++) {
      seats.push(await connect());
      seats[i].send('join_room', { roomId });
      await delay(120);
      seats[i].send('player_ready');
    }
    await delay(120);
    seats[0].send('start_game');
    await delay(250);
    assert.ok(seats[n - 1].state, 'game started');
    return { roomId, seats };
  };
  try {
    for (let tries = 0; ; tries++) {
      try { open.push((await connect()).ws); break; } catch (e) {
        if (tries > 50) throw new Error('server not listening');
        await delay(150);
      }
    }
    await fn({ connect, startRoom });
  } finally {
    open.forEach((ws) => ws.close());
    srv.kill();
  }
}

// ---- Fake browser: enough DOM for the renderers, a manual clock and a skewable wall clock ----
function createBrowser(renderer, skewMs) {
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
  El.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 350, height: 600 });
  El.prototype.getClientRects = function () {
    for (let p = this; p; p = p.parentNode) if (p.style.display === 'none') return [];
    return [{}];
  };
  // a canvas context that accepts every call
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx), set: (t, k, v) => { t[k] = v; return true; } });
  El.prototype.getContext = () => ctx;
  El.prototype.closest = () => null;
  El.prototype.remove = function () { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((c) => c !== this); };

  const env = { doc, moves: [], now: 1000, timers: [], frames: [], listeners: {} };
  const FakeDate = { now: () => Date.now() + (skewMs || 0) };
  const win = env.win = {
    document: doc,
    navigator: { userAgent: 'node-test', maxTouchPoints: 5 },
    gameRenderers: new Map(),
    innerWidth: 375,
    innerHeight: 812,
    __ACTIVE_LANG: 'zh',
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false }),
    injectStylesOnce() {},
    boardFit() { return { w: 350, h: 640 }; },
    makeGameMove(m) { env.moves.push(plain(m)); },
    _players: [0, 1, 2].map((i) => ({ index: i, name: 'P' + i })),
    getPlayerName: (i) => 'P' + i,
    _t: (k) => k,
    performance: { now: () => env.now },
    Date: FakeDate,
    setTimeout: (fn, ms) => env.timers.push({ fn, ms }),
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    requestAnimationFrame: (fn) => env.frames.push(fn),
    cancelAnimationFrame() {},
    addEventListener(type, fn) { (env.listeners[type] = env.listeners[type] || []).push(fn); },
    removeEventListener() {},
  };
  win.window = win;
  for (const rel of ['ui/clock.js', `renderers/${renderer}.js`]) {
    const file = path.join(ROOT, 'public', 'js', rel);
    vm.runInNewContext(require('./util-source'), win);
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), win, { filename: rel });
  }
  env.box = doc.createElement('div');
  doc.body.appendChild(env.box);
  env.renderer = win.gameRenderers.get(renderer);
  env.renderer.init(env.box);
  return env;
}

describe('Mini golf: players who left and the moving gate', () => {
  const golf = require('../games/minigolf');
  const P = golf.physics.PHYS;

  function game(n, options) {
    const s = golf.createState();
    s._options = options || { holes: 3 };
    golf.initGame(s, n);
    return s;
  }
  // Everyone still seated has finished the hole, seat `gone` has not.
  function onlyLeft(s, gone) {
    s.balls.forEach((b, i) => {
      if (gone.includes(i)) return;
      b.done = true; b.holed = true; b.strokes = 2;
      s.scores[i][s.holeIndex] = 2;
    });
    s.currentPlayer = gone[0];
  }

  it('gives an absent player the pick-up score when everyone else has finished, and goes on', () => {
    const s = game(2);
    onlyLeft(s, [0]);
    golf.setCurrentActor(s, 1, new Set([1]));
    assert.equal(s.holeIndex, 1, 'next hole');
    assert.equal(s.scores[0][0], golf.PICKUP_SCORE);
    assert.equal(s.currentPlayer, 1);
    assert.equal(s.balls[0].done, false, 'a fresh ball on the new hole');
  });

  it('handles several absent players at once and never hands the turn to one of them', () => {
    const s = game(4);
    onlyLeft(s, [0, 2]);
    golf.setCurrentActor(s, 1, new Set([1, 3]));
    assert.equal(s.holeIndex, 1);
    assert.deepEqual([s.scores[0][0], s.scores[2][0]], [7, 7]);
    assert.equal(s.currentPlayer, 1);
    // seat 1 has finished hole 2, seat 2 is gone, seat 3 still plays
    s.balls[1].done = true;
    s.currentPlayer = 2;
    golf.setCurrentActor(s, 3, new Set([1, 3]));
    assert.equal(s.currentPlayer, 3);
    s.currentPlayer = 0;
    golf.setCurrentActor(s, 1, new Set([1, 3]));
    assert.equal(s.currentPlayer, 3, 'skips the finished seat and the empty one');
  });

  it('finishes the game when the absent player was the last ball on the last hole', () => {
    const s = game(2);
    s.scores = [[2, 2], [3, 3]];
    s.holeIndex = 2;
    onlyLeft(s, [0]);
    golf.setCurrentActor(s, 1, new Set([1]));
    assert.equal(s.phase, 'over');
    assert.deepEqual(golf.totals(s), [11, 8]);
    assert.deepEqual(s.winners, [1]);
  });

  describe('gate on hole 6', () => {
    const h6 = golf.COURSES[5];
    const overlap = (b, r) => {
      const dx = b.x - Math.max(r.x, Math.min(b.x, r.x + r.w));
      const dy = b.y - Math.max(r.y, Math.min(b.y, r.y + r.h));
      return Math.hypot(dx, dy) < P.BALL_R - 1e-6;
    };

    it('pushes a ball it moves onto out of the block, never into a wall', () => {
      // seat 1 taps its ball on the tee; the gate then moves onto the resting ball of seat 0
      for (let x = 481; x <= 519; x += 2) {
        for (let y = 259; y <= 341; y += 2) {
          for (let shots = 0; shots < 3; shots++) {
            const s = game(2, { holes: 6 });
            s.holeIndex = 5;
            s.holeShots = shots;
            s.balls.forEach((b) => { b.x = h6.tee.x; b.y = h6.tee.y; });
            if (overlap({ x, y }, golf.physics.moverRect(h6, shots % 3))) continue; // could not rest here
            s.balls[0].x = x;
            s.balls[0].y = y;
            s.currentPlayer = 1;
            assert.equal(golf.handleMove({ type: 'shot', angle: Math.PI, power: 0.02 }, s, 1), null);
            const b = s.balls[0];
            const gate = golf.physics.moverRect(h6, s.holeShots % 3);
            const at = `${x},${y} -> ${b.x},${b.y}`;
            assert.equal(overlap(b, gate), false, 'inside the gate: ' + at);
            assert.ok(b.y >= 250 + P.BALL_R - 1e-6 && b.y <= 350 - P.BALL_R + 1e-6, 'in a wall: ' + at);
            if (!overlap({ x, y }, gate)) assert.deepEqual([b.x, b.y], [x, y], 'an untouched ball stays put');
          }
        }
      }
    });

    it('leaves by the nearest edge that is free of walls and water', () => {
      const room = { boundary: [[0, 0], [200, 0], [200, 200], [0, 200]], cup: { x: 10, y: 10 }, mover: { w: 40, h: 40, positions: [[100, 100]] } };
      const out = (course, x, y) => { const p = golf.physics.pushOutOfMover(course, x, y, 0); return [p.x, p.y]; };
      assert.deepEqual(out(room, 115, 100), [129, 100]);
      assert.deepEqual(out(room, 100, 82), [100, 71]);
      assert.deepEqual(out(room, 150, 100), [150, 100]);
      const water = Object.assign({ water: [{ x: 122, y: 0, w: 60, h: 200 }] }, room);
      assert.deepEqual(out(water, 115, 105), [115, 129], 'right edge is water');
      const wall = Object.assign({ walls: [[125, 0, 125, 200]] }, room);
      assert.deepEqual(out(wall, 112, 95), [112, 71], 'no room on the right');
    });
  });
});

describe('Air hockey bot', () => {
  it('serves after a goal instead of backing away from the waiting puck', () => {
    const ah = require('../games/airhockey');
    const bot = require('../bots/airhockey').createBot(1);
    const s = ah.createState();
    s._options = { difficulty: 'easy' };
    ah.initGame(s, 2);
    s.puck = Object.assign(s.puck, { x: 300, y: 270, vx: 0, vy: 0 });
    s.mallets[1].x = 300;
    s.mallets[1].y = 200; // right behind the puck, within the jam check's reach
    for (s.pause = 30; s.pause > 0; s.pause--) { s.tick = (s.tick || 0) + 1; bot.getMove(s); }
    for (let i = 0; i < 8; i++) {
      s.tick++;
      const m = bot.getMove(s);
      assert.ok(m.y > 200, 'tick ' + i + ' goes for the puck, not away: ' + JSON.stringify(m));
    }
  });
});

describe('Charades renderer', () => {
  const chd = require('../games/charades');

  function play(options, skewMs) {
    const s = chd.createState();
    s._options = options || {};
    s._lang = 'zh';
    chd.initGame(s, 3);
    chd.handleMove({ type: 'start' }, s, 0);
    const env = createBrowser('charades', skewMs);
    return { s, env, show: (seat) => env.renderer.render(chd.playerView(s, seat), env.box, seat) };
  }

  it('counts one tap as one word although the card is rebuilt under the finger', () => {
    const { s, env, show } = play({ charadesHold: 'forehead' });
    s.deadline -= 3200;
    env.now += 3200;
    show(1);
    const tap = (holdMs) => {
      const before = env.moves.length;
      env.box.querySelector('.chd-btn-correct').dispatch('pointerdown', { pointerType: 'touch' });
      const m = env.moves[before];
      assert.equal(chd.handleMove(m, s, 1), null);
      show(1); // the broadcast replaces the buttons while the finger is still down
      env.now += holdMs;
      (env.listeners.pointerup || []).forEach((fn) => fn({}));
      env.box.querySelector('.chd-btn-correct').dispatch('click');
      assert.equal(env.moves.length, before + 1, 'held for ' + holdMs + ' ms');
    };
    tap(80);
    env.now += 300;
    tap(900);
    assert.equal(s.turnCorrect, 2);
    // a click without any press (keyboard, screen reader) still works
    env.now += 5000;
    env.box.querySelector('.chd-btn-correct').dispatch('click');
    assert.equal(env.moves.length, 3);
  });

  for (const skew of [-20000, 20000]) {
    it(`runs the 3 s lift countdown on a phone whose clock is ${skew / 1000} s off`, () => {
      const { s, env } = play({ charadesHold: 'forehead' }, skew);
      const view = chd.playerView(s, 0);
      const draw = () => env.renderer.render(view, env.box, 0);
      draw();
      assert.equal(env.box.querySelector('.chd-prep-num').textContent, '3');
      assert.equal(env.box.querySelector('.chd-fh-zone-correct').disabled, true);
      env.now += 3200;
      draw();
      assert.equal(env.box.querySelector('.chd-fh-zone-correct').disabled, false);
      assert.equal(env.box.textContent.includes(view.currentWord), true);
    });
  }

  it('keeps the review list where the player scrolled it when a word is re-judged', () => {
    const { s, env, show } = play({ charadesHold: 'forehead' });
    for (let i = 0; i < 12; i++) chd.handleMove({ type: 'correct', n: i }, s, 1);
    chd.onTimeout(s);
    show(1);
    env.box.querySelector('.chd-word-list').scrollTop = 140;
    chd.handleMove({ type: 'toggle', i: 9 }, s, 1);
    show(1);
    assert.equal(env.box.querySelector('.chd-word-list').scrollTop, 140);
  });
});

describe('Reflex Party', () => {
  const rp = require('../games/reflexparty');

  // A running challenge of the given type.
  function play(type, n) {
    const s = rp.createState();
    s._options = { rounds: 10, seed: 7 };
    rp.initGame(s, n || 2);
    for (let i = 0; i < 80 && s.challengeType !== type; i++) rp.onTimeout(s);
    assert.equal(s.challengeType, type);
    if (s.phase === 'intro') rp.onTimeout(s);
    assert.equal(s.phase, 'play');
    return s;
  }

  for (const skew of [-400, 0, 400, 3000]) {
    it(`times the challenges right on a phone whose clock is ${skew} ms off`, () => {
      const timers = (type) => {
        const env = createBrowser('reflexparty', skew);
        const s = play(type);
        env.renderer.render(rp.playerView(s, 0), env.box, 0);
        return { env, s, ms: env.timers.map((t) => t.ms) };
      };
      // the tap count goes out shortly before the server closes the round
      const [submitIn] = timers('tapfrenzy').ms;
      assert.ok(submitIn > 4600 && submitIn < 4900, 'tap count sent after ' + submitIn);
      const green = timers('gogreen');
      assert.ok(Math.abs(green.ms[0] - green.s.challenge.delayMs) < 60, 'green after ' + green.ms[0]);
      const count = timers('quickcount');
      assert.ok(count.env.box.querySelectorAll('.rp-qc-item').length > 0, 'shapes are shown');
      assert.ok(Math.abs(count.ms[0] - 1500) < 60, 'shapes hidden after ' + count.ms[0]);
    });
  }

  it('gives equal tap counts equal points whoever submitted first', () => {
    const s = play('tapfrenzy', 4);
    s.isDouble = false;
    const counts = [30, 41, 41, 12];
    [3, 2, 0, 1].forEach((p, k) => {
      s.playStartedAt = Date.now() - 1000 * (k + 1);
      assert.equal(rp.handleMove({ type: 'answer', value: counts[p], ms: 1000 * (k + 1) }, s, p), null);
    });
    assert.equal(s.phase, 'reveal');
    assert.deepEqual(s.roundPoints, [6, 10, 10, 5]);
    assert.deepEqual(s.roundRanks, [3, 1, 1, 4]);
  });
});

describe('Bubble Gulp renderer', () => {
  const bg = require('../games/bubblegulp');

  function arena() {
    const s = bg.createState();
    s._options = {};
    bg.initGame(s, 2);
    s.tick = 1;
    const env = createBrowser('bubblegulp');
    const view = () => plain(bg.playerView ? bg.playerView(s, 0) : s);
    return { s, env, show: () => env.renderer.render(view(), env.box, 0) };
  }
  const key = (env, type, k) => env.listeners[type].forEach((fn) => fn({ key: k, code: k, preventDefault() {} }));

  it('keeps moving after a respawn while the direction is still held', () => {
    const { s, env, show } = arena();
    show();
    key(env, 'keydown', 'ArrowRight');
    assert.deepEqual(env.moves.pop(), { type: 'dir', x: 1, y: 0 });
    const cells = s.players[0].cells;
    Object.assign(s.players[0], { alive: false, cells: [] });
    s.tick = 2; env.now += 1000; show();
    env.moves.length = 0;
    Object.assign(s.players[0], { alive: true, cells, dirX: 0, dirY: 0 });
    s.tick = 3; env.now += 1000; show();
    assert.deepEqual(env.moves, [{ type: 'dir', x: 1, y: 0 }]);
    // not again on every frame
    s.tick = 4; env.now += 33; show();
    assert.equal(env.moves.length, 1);
    // a new game starts with the key still down
    s.tick = 1; env.now += 1000; show();
    assert.equal(env.moves.length, 2);
  });

  it('sends nothing on respawn when no direction is held', () => {
    const { s, env, show } = arena();
    show();
    s.players[0].alive = false; s.tick = 2; show();
    s.players[0].alive = true; s.tick = 3; show();
    assert.deepEqual(env.moves, []);
  });

  it('moves the camera by elapsed time, not by frame count', () => {
    const share = createBrowser('bubblegulp').win._bgHelpers.cameraShare;
    const left = (fps) => {
      let rest = 1;
      for (let i = 0; i < fps / 10; i++) rest *= 1 - share(0.25, 1000 / fps);
      return rest;
    };
    assert.ok(Math.abs(share(0.25, 1000 / 60) - 0.25) < 1e-9, 'unchanged at 60 Hz');
    assert.ok(Math.abs(left(120) - left(60)) < 1e-9);
    assert.ok(Math.abs(left(30) - left(60)) < 1e-9);
  });
});

describe('Realtime renderers in the waiting room', () => {
  for (const id of ['airhockey', 'bubblegulp']) {
    it(id + ' stops drawing while its stage is hidden and goes on with the next state', () => {
      const game = require('../games/' + id);
      const s = game.createState();
      s._options = {};
      game.initGame(s, 2);
      const env = createBrowser(id);
      const view = () => plain(game.playerView ? game.playerView(s, 0) : s);
      const frame = () => { const f = env.frames.splice(0); env.now += 16; f.forEach((fn) => fn(env.now)); return env.frames.length; };
      env.renderer.render(view(), env.box, 0);
      assert.ok(frame() > 0, 'running');
      env.box.style.display = 'none';
      frame();
      assert.equal(env.frames.length, 0, 'stopped');
      env.box.style.display = '';
      env.renderer.render(view(), env.box, 0);
      assert.ok(frame() > 0, 'running again');
    });
  }
});

describe('Mystery Soup', () => {
  const ts = require('../games/turtlesoup');

  function asking(n) {
    const s = ts.createState();
    s._options = {};
    s._lang = 'zh';
    ts.initGame(s, n || 3);
    ts.handleMove({ type: 'pick', i: 0 }, s, 0);
    return s;
  }
  const foundAll = (s, by) => s.keysState.forEach((_, k) => assert.equal(ts.handleMove({ type: 'found', k, p: by }, s, 0), null));

  it('lets any seated player reveal the truth only while the host is away', () => {
    const s = asking();
    assert.equal(ts.playerView(s, 1).hostAway, false);
    assert.equal(ts.handleMove({ type: 'reveal' }, s, 1), 'ts_host_only');
    s._absentSeats = [2];
    assert.equal(ts.handleMove({ type: 'reveal' }, s, 1), 'ts_host_only', 'another absent seat does not matter');
    s._absentSeats = [0];
    const v = ts.playerView(s, 1);
    assert.equal(v.hostAway, true);
    assert.equal(v.truth, null, 'the truth stays hidden until someone reveals it');
    assert.equal(ts.handleMove({ type: 'hint' }, s, 1), 'ts_host_only');
    assert.equal(ts.handleMove({ type: 'reveal' }, s, 1), null);
    assert.equal(s.phase, 'reveal');
    assert.equal(ts.handleMove({ type: 'next' }, s, 2), null);
    assert.equal(s.host, 1);
  });

  it('moves on when someone leaves for good: the soup opens, and they never host again', () => {
    const s = asking();
    ts.onPlayerLeft(s, 0);
    assert.equal(s.phase, 'reveal');
    ts.onPlayerLeft(s, 1);
    assert.equal(s.winner === null, s.playerCount > 3, 'one person alone cannot play on');

    const p = ts.createState();
    ts.initGame(p, 4);
    ts.onPlayerLeft(p, 1); // not hosting yet
    assert.equal(p.phase, 'pick');
    assert.equal(p.host, 0);
    ts.onPlayerLeft(p, 0); // the host, while picking
    assert.equal(p.phase, 'pick');
    assert.equal(p.host, 2, 'seat 1 left too, so seat 2 hosts');
  });

  it('shows the others a note and a two-tap reveal button while the host is away', () => {
    const s = asking();
    const env = createBrowser('turtlesoup');
    const show = (seat) => env.renderer.render(ts.playerView(s, seat), env.box, seat);
    show(1);
    assert.equal(env.box.querySelector('.ts-reveal-btn'), null);
    s._absentSeats = [0];
    show(-1);
    assert.equal(env.box.querySelector('.ts-reveal-btn'), null, 'spectators cannot reveal');
    show(1);
    assert.match(env.box.querySelector('.ts-host-away').textContent, /P0/);
    env.box.querySelector('.ts-reveal-btn').dispatch('click');
    assert.equal(env.moves.length, 0);
    env.box.querySelector('.ts-reveal-btn').dispatch('click');
    assert.deepEqual(env.moves, [{ type: 'reveal' }]);
  });

  it('real server: a host who drops out hands the reveal to the table, and gets it back on return', async () => {
    await withServer(async ({ connect, startRoom }) => {
      const { roomId, seats: [a, b, c] } = await startRoom('turtlesoup', 3, {});
      await a.move({ type: 'pick', i: 0 });
      assert.equal(b.state.hostAway, false);
      const resumeToken = a.last.room_created.resumeToken;
      a.ws.close();
      await delay(150);
      assert.equal(b.state.hostAway, true);
      const a2 = await connect();
      a2.send('join_room', { roomId, resumeToken });
      await delay(150);
      assert.equal(b.state.hostAway, false);
      await b.move({ type: 'reveal' });
      assert.deepEqual(b.errors, ['ts_host_only']);
      a2.ws.close();
      await delay(150);
      await c.move({ type: 'reveal' });
      assert.equal(b.state.phase, 'reveal');
      await b.move({ type: 'next' });
      assert.equal(c.state.phase, 'pick');
      assert.equal(c.state.host, 1);
    });
  });

  it('lets the host take back the last key point after it ended the question phase', () => {
    const s = asking();
    foundAll(s, 1);
    const last = s.keysState.length - 1;
    assert.equal(s.phase, 'reveal');
    assert.equal(ts.playerView(s, 0).lastKey, last);
    assert.equal(ts.handleMove({ type: 'unfound', k: last }, s, 1), 'ts_host_only');
    assert.equal(ts.handleMove({ type: 'unfound', k: 0 }, s, 0), 'ts_wrong_phase', 'only the last one');
    assert.equal(ts.handleMove({ type: 'unfound', k: last }, s, 0), null);
    assert.equal(s.phase, 'reveal', 'everyone has read the truth: no more questions');
    assert.deepEqual(s.scores, [0, last, 0]);
    // and credit the player who really said it
    assert.equal(ts.handleMove({ type: 'found', k: last, p: 2 }, s, 0), null);
    assert.deepEqual(s.scores, [0, last, 1]);
    assert.equal(ts.handleMove({ type: 'next' }, s, 1), null);
    assert.equal(s.phase, 'pick');
  });

  it('offers no take-back after giving up or on the next soup', () => {
    const s = asking();
    ts.handleMove({ type: 'found', k: 0, p: 1 }, s, 0);
    ts.handleMove({ type: 'reveal' }, s, 0);
    assert.equal(ts.playerView(s, 0).lastKey, null);
    assert.equal(ts.handleMove({ type: 'unfound', k: 0 }, s, 0), 'ts_wrong_phase');
  });

  it('shows the host an undo button and the picker on the truth screen', () => {
    const s = asking();
    foundAll(s, 1);
    const last = s.keysState.length - 1;
    const env = createBrowser('turtlesoup');
    const show = (seat) => env.renderer.render(ts.playerView(s, seat), env.box, seat);
    show(1);
    assert.equal(env.box.querySelectorAll('.ts-key-undo').length, 0);
    show(0);
    assert.equal(env.box.querySelectorAll('.ts-key-undo').length, 1);
    env.box.querySelector('.ts-key-undo').dispatch('click');
    assert.deepEqual(env.moves.pop(), { type: 'unfound', k: last });
    ts.handleMove({ type: 'unfound', k: last }, s, 0);
    show(0);
    env.box.querySelector('.ts-key-pick').dispatch('click');
    env.box.querySelectorAll('.ts-picker-pill')[1].dispatch('click');
    assert.deepEqual(env.moves.pop(), { type: 'found', k: last, p: 2 });
  });
});

describe('Quiz race and turtle soup countdowns', () => {
  for (const [id, cls] of [['quizrace', '.qr-timer-text'], ['turtlesoup', '.ts-timer-pill']]) {
    it(`${id}: shows the real time left on a phone whose clock is a minute off`, () => {
      const mod = require('../games/' + id);
      const texts = [-60000, 0, 60000].map((skew) => {
        const s = mod.createState();
        s._options = {};
        mod.initGame(s, 3);
        const env = createBrowser(id, skew);
        env.renderer.render(mod.playerView(s, 0), env.box, 0);
        return env.box.querySelector(cls).textContent;
      });
      assert.match(texts[1], /[1-9]/);
      assert.deepEqual(texts, [texts[1], texts[1], texts[1]]);
    });
  }
});
