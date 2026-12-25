'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('gameCatalog.pinyin resolves both Chinese names and game ids across languages', () => {
  const win = {
    __ACTIVE_LANG: 'en',
    __LANG: {
      en: {
        catalog: {
          doudizhu: { name: 'Dou Dizhu' },
          chinesechess: { name: 'Chinese Chess' },
        },
      },
    },
  };
  vm.runInNewContext(read('public/js/game-catalog.js'), { window: win });
  const P = win.gameCatalog.pinyin;
  assert.equal(P('斗地主'), 'doudizhu ddz');
  assert.equal(P('doudizhu'), 'doudizhu ddz');
  assert.equal(P('chinesechess'), 'zhongguoxiangqi zgxq');
  assert.equal(P('Dou Dizhu'), '');
  assert.equal(P('toString'), '');
  assert.equal(P('constructor'), '');

  assert.match(read('public/index.html'), /window\.gameCatalog\.pinyin\(game\.id\)/);
  assert.match(read('public/js/ui/game-picker.js'), /window\.gameCatalog\.pinyin\(g\.id\)/);
});

function loadLobbyRoomFlow(initialSession) {
  const html = read('public/index.html');
  const start = html.indexOf('let lobbyActionBusy = false;');
  const end = html.indexOf("document.getElementById('joinBtn').addEventListener");
  assert.ok(start >= 0 && end > start, 'lobby room flow block should exist');
  const code = html.slice(start, end);

  let session = initialSession ? Object.assign({}, initialSession) : null;
  let cleared = 0;
  let resumeRenders = 0;
  let lastGameRenders = 0;
  const toasts = [];
  const navigations = [];
  const sockets = [];
  const els = {
    nightBtn: { addEventListener() {} },
    quickCreate: { addEventListener() {} },
    joinBtn: { textContent: 'Join' },
    resumeSection: { style: { display: '' } },
  };

  class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.sent = [];
      this.closed = false;
      sockets.push(this);
    }
    send(raw) { this.sent.push(JSON.parse(raw)); }
    close() {
      if (this.closed) return;
      this.closed = true;
      if (this.onclose) this.onclose();
    }
    open() { if (this.onopen) this.onopen(); }
    emit(msg) { if (this.onmessage) this.onmessage({ data: JSON.stringify(msg) }); }
  }

  const sandbox = {
    WebSocket: FakeWebSocket,
    JSON,
    Math,
    String,
    selectedGame: 'uno',
    sessionStorage: { setItem() {} },
    location: {
      replace(u) { navigations.push(['replace', u]); },
      set href(u) { navigations.push(['href', u]); },
    },
    window: {
      __UI_LANG: 'en',
      scrollY: 0,
      addEventListener() {},
      _fromServer: (raw) => raw,
    },
    document: {
      getElementById(id) { return els[id] || null; },
    },
    GNSession: {
      validHost: (h) => h || '',
      socketURL: () => 'ws://127.0.0.1:3000',
      get: () => (session ? Object.assign({}, session) : null),
      set: (next) => { session = Object.assign({}, session || {}, next); },
      clear: () => { session = null; cleared += 1; },
      sendProfile: (ws) => { ws.send(JSON.stringify({ type: 'profile_sent' })); },
    },
    NightPlan: { open() {} },
    rememberLastGame() {},
    toast: (m) => toasts.push(m),
    renderResumeBanner: () => { resumeRenders += 1; },
    renderLastGame: () => { lastGameRenders += 1; },
    _t: (k) => (k === 'join' ? 'Join' : k),
  };
  vm.runInNewContext(code, sandbox);
  return {
    sandbox,
    sockets,
    els,
    toasts,
    navigations,
    getSession: () => session,
    getCleared: () => cleared,
    getResumeRenders: () => resumeRenders,
    getLastGameRenders: () => lastGameRenders,
  };
}

test('joinRoom keeps the existing seat when joining a wrong room code fails', () => {
  const env = loadLobbyRoomFlow({ roomId: 'ABCD', resumeToken: 'tok-old', game: 'uno' });
  env.els.joinBtn.textContent = '...';
  env.sandbox.joinRoom('ZZZZ', '');
  assert.equal(env.sockets.length, 1);
  const ws = env.sockets[0];
  ws.open();
  assert.deepEqual(ws.sent.map((m) => m.type), ['join_room']);

  ws.emit({ type: 'error', code: 'ROOM_NOT_FOUND', message: 'not found' });
  assert.equal(ws.closed, true);
  assert.equal(env.getCleared(), 0);
  assert.equal(env.getSession().roomId, 'ABCD');
  assert.equal(env.els.joinBtn.textContent, 'Join');

  // Joining a valid new room releases the old seat only after room_joined succeeds
  env.sandbox.joinRoom('WXYZ', '');
  assert.equal(env.sockets.length, 2);
  const ws2 = env.sockets[1];
  ws2.open();
  assert.deepEqual(ws2.sent.map((m) => m.type), ['join_room']);
  ws2.emit({ type: 'room_joined', roomId: 'WXYZ', playerIndex: 1, game: 'uno', resumeToken: 'tok-new' });
  assert.deepEqual(ws2.sent.map((m) => m.type), ['join_room', 'release_seat', 'profile_sent']);
  assert.equal(ws2.sent[1].data.roomId, 'ABCD');
  assert.equal(ws2.sent[1].data.resumeToken, 'tok-old');
  assert.equal(env.getSession().roomId, 'WXYZ');
  assert.equal(ws2.closed, true);
  assert.deepEqual(env.navigations, [['replace', '/game.html']]);
});

test('createRoom guards against double-taps, closes socket on error, and surfaces created room if plan_night fails', () => {
  const env = loadLobbyRoomFlow({ roomId: 'OLD1', resumeToken: 'tok-old', game: 'uno' });
  env.sandbox.createRoom();
  env.sandbox.createRoom();
  assert.equal(env.sockets.length, 1);

  const ws1 = env.sockets[0];
  ws1.open();
  assert.deepEqual(ws1.sent.map((m) => m.type), ['create_room']);
  ws1.emit({ type: 'error', message: 'invalid game' });
  assert.equal(ws1.closed, true);
  assert.equal(env.getSession().roomId, 'OLD1');

  // Retry is allowed after error; plan_night error closes socket and refreshes resume banner
  env.sandbox.createRoom(['uno', 'chess']);
  assert.equal(env.sockets.length, 2);
  const ws2 = env.sockets[1];
  ws2.open();
  ws2.emit({ type: 'room_created', roomId: 'NEW1', playerIndex: 0, game: 'uno', resumeToken: 'tok-new' });
  assert.deepEqual(ws2.sent.map((m) => m.type), ['create_room', 'release_seat', 'profile_sent', 'plan_night']);
  ws2.emit({ type: 'error', message: 'plan failed' });
  assert.equal(ws2.closed, true);
  assert.equal(env.getSession().roomId, 'NEW1');
  assert.ok(env.getResumeRenders() >= 1);
  assert.ok(env.getLastGameRenders() >= 1);
});

test('Motion.countTo clamps negative progress when rAF timestamp precedes performance.now()', () => {
  const frames = [];
  const win = {
    matchMedia: () => ({ matches: false }),
    performance: { now: () => 1000 },
    requestAnimationFrame: (cb) => { frames.push(cb); return frames.length; },
  };
  const doc = { getElementById: () => null };
  vm.runInNewContext(read('public/js/ui/motion.js'), {
    window: win,
    document: doc,
    performance: win.performance,
    requestAnimationFrame: win.requestAnimationFrame,
    Math,
    Object,
    Array,
    String,
  });
  const el = { textContent: '20' };
  win.Motion.countTo(el, 100, 400);
  assert.equal(frames.length, 1);
  frames[0](992); // earlier than start=1000
  assert.equal(el.textContent, 20);
  frames[1](1400);
  assert.equal(el.textContent, 100);
});

test('GNUI.sheet swipe-down ignores form controls, tracks pointerId, and keeps open anim on plain tap', () => {
  function mkEl(tag) {
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      className: '',
      id: '',
      hidden: false,
      scrollTop: 0,
      style: { transform: '', opacity: '' },
      children: [],
      parentNode: null,
      listeners: {},
      setAttribute() {},
      removeAttribute() {},
      focus() {},
      contains(x) { return x === el || el.children.some((c) => c.contains(x)); },
      appendChild(c) { c.parentNode = el; el.children.push(c); return c; },
      removeChild(c) {
        el.children = el.children.filter((x) => x !== c);
        c.parentNode = null;
      },
      addEventListener(ev, fn) { (el.listeners[ev] = el.listeners[ev] || []).push(fn); },
      removeEventListener(ev, fn) {
        el.listeners[ev] = (el.listeners[ev] || []).filter((x) => x !== fn);
      },
      dispatch(ev, data) {
        for (const fn of (el.listeners[ev] || []).slice()) fn(data);
      },
      animate() {
        const anim = { onfinish: null, cancel() { cancelCount += 1; } };
        return anim;
      },
      set innerHTML(_v) { el.children = []; },
    };
    return el;
  }

  let cancelCount = 0;
  const winListeners = {};
  const body = mkEl('body');
  const win = {
    GNUI: {},
    PointerEvent: function PointerEvent() {},
    matchMedia: () => ({ matches: false }),
    addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    removeEventListener(ev, fn) {
      winListeners[ev] = (winListeners[ev] || []).filter((x) => x !== fn);
    },
    _t: (k) => k,
  };
  const emitWin = (ev, data) => {
    for (const fn of (winListeners[ev] || []).slice()) fn(data);
  };
  const doc = {
    body,
    activeElement: null,
    createElement: mkEl,
    addEventListener() {},
    removeEventListener() {},
  };

  vm.runInNewContext(read('public/js/ui/sheet.js'), { window: win, document: doc, Math, Number, String });
  const sheet = win.GNUI.sheet({ id: 'testSheet', title: 'Test' });
  sheet.open();
  cancelCount = 0;

  const sheetEl = sheet.el.children[0];
  const bodyEl = sheet.bodyEl;

  // Plain tap inside body does not cancel open animations
  bodyEl.dispatch('pointerdown', { button: 0, isPrimary: true, pointerId: 1, clientY: 100, target: { closest: () => null } });
  emitWin('pointerup', { pointerId: 1 });
  assert.equal(cancelCount, 0);

  // Dragging on an input inside body must not drag the sheet
  const inputTarget = { closest: (sel) => (sel.indexOf('input') >= 0 ? {} : null) };
  bodyEl.dispatch('pointerdown', { button: 0, isPrimary: true, pointerId: 2, clientY: 100, target: inputTarget });
  emitWin('pointermove', { pointerId: 2, clientY: 220, cancelable: true, preventDefault() {} });
  assert.equal(sheetEl.style.transform, '');
  emitWin('pointerup', { pointerId: 2 });

  // Second pointer must not hijack or end an active drag
  bodyEl.dispatch('pointerdown', { button: 0, isPrimary: true, pointerId: 3, clientY: 100, target: { closest: () => null } });
  emitWin('pointermove', { pointerId: 4, clientY: 240, cancelable: true, preventDefault() {} });
  assert.equal(sheetEl.style.transform, '');
  emitWin('pointermove', { pointerId: 3, clientY: 160, cancelable: true, preventDefault() {} });
  assert.equal(sheetEl.style.transform, 'translateY(60px)');
  emitWin('pointerup', { pointerId: 4 });
  assert.equal(sheetEl.style.transform, 'translateY(60px)');
  emitWin('pointerup', { pointerId: 3 });
  assert.equal(sheetEl.style.transform, '');
});

test('room-client resets wasMyTurn in showLobby, restores result button on new game, and guards confetti timer', () => {
  const rc = read('public/js/room-client.js');
  const lobby = rc.slice(rc.indexOf('function showLobby() {'), rc.indexOf('// ---- Waiting Room ----'));
  assert.match(lobby, /wasMyTurn\s*=\s*false;/);

  const upd = rc.slice(rc.indexOf('window._updateOverlayForNewGame ='), rc.indexOf('window.makeGameMove ='));
  assert.match(upd, /accentBtn\.style\.display\s*=\s*'';/);

  const show = rc.slice(rc.indexOf('function showResult(winner) {'), rc.indexOf('var resultCloseTimer = null;'));
  assert.match(show, /confettiEpoch\s*===\s*resultEpoch/);
});

test('game-options syncSheet preserves dirty unfocused textareas and scrollTop', () => {
  const go = read('public/js/room/game-options.js');
  const fn = go.slice(go.indexOf('function syncSheet('), go.indexOf('function render('));
  assert.match(fn, /optionsSheet\.bodyEl\.querySelectorAll\('textarea\[id\]'\)/);
  assert.match(fn, /ta\.value\s*!==\s*ta\.defaultValue/);
  assert.match(fn, /optionsSheet\.bodyEl\.scrollTop/);
});
