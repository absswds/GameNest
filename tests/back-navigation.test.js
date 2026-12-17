const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function loadBackPreview(opts = {}) {
  const pushCalls = [];
  const listeners = new Map();
  const rootStyle = {};
  const bodyClasses = new Set(opts.bodyClasses || []);
  const sheets = opts.sheets || [];

  const win = {
    GameNestNative: opts.native ? {} : undefined,
    history: {
      state: opts.initialHistoryState || null,
      pushState(state, title) {
        this.state = state;
        pushCalls.push({ state, title });
      }
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    dispatchPopstate() {
      const list = listeners.get('popstate') || [];
      list.forEach((fn) => fn({ type: 'popstate' }));
    },
    matchMedia() {
      return { matches: !!opts.reducedMotion };
    },
    __gnExitFullscreen: opts.exitFullscreen || (() => false),
    __gnLeaveNeedsConfirm: opts.needsConfirm || (() => false),
    __gnConfirmLeave: opts.confirmLeave || (() => {}),
    __gnIsLeaving: opts.isLeaving || (() => false),
    doLeaveRoom: opts.doLeaveRoom || (() => {})
  };

  const doc = {
    documentElement: { style: rootStyle },
    body: {
      classList: {
        contains(c) { return bodyClasses.has(c); }
      }
    },
    querySelectorAll(sel) {
      if (sel === '.ui-sheet-backdrop') return sheets;
      return [];
    }
  };

  const code = fs.readFileSync(path.join(root, 'public', 'js', 'back-preview.js'), 'utf8');
  vm.runInNewContext(code, {
    window: win,
    document: doc,
    setTimeout,
    clearTimeout
  });

  return { win, doc, rootStyle, pushCalls };
}

test('__gnBack closes sheet, exits fullscreen, confirms mid-game leave, else leaves room', () => {
  let closed = 0;
  let exited = false;
  let confirmed = 0;
  let left = 0;
  const sheets = [{
    hidden: false,
    querySelector(sel) {
      return sel === '.ui-sheet-close' ? { click() { closed += 1; sheets[0].hidden = true; } } : null;
    }
  }];
  let fsOn = true;
  let midGame = true;

  const { win } = loadBackPreview({
    sheets,
    exitFullscreen: () => {
      if (!fsOn) return false;
      fsOn = false;
      return true;
    },
    needsConfirm: () => midGame,
    confirmLeave: () => { confirmed += 1; },
    doLeaveRoom: () => { left += 1; }
  });

  assert.equal(win.__gnBack(), 'sheet');
  assert.equal(closed, 1);

  assert.equal(win.__gnBack(), 'fullscreen');
  assert.equal(fsOn, false);

  assert.equal(win.__gnBack(), 'confirm');
  assert.equal(confirmed, 1);
  assert.equal(left, 0);

  midGame = false;
  assert.equal(win.__gnBack(), 'left');
  assert.equal(left, 1);
});

test('__gnBackLeaves is true only when this back would leave the room', () => {
  let midGame = true;
  const sheets = [{ hidden: true }];
  const { win } = loadBackPreview({ sheets, needsConfirm: () => midGame });
  assert.equal(win.__gnBackLeaves(), false);
  midGame = false;
  assert.equal(win.__gnBackLeaves(), true);
  sheets[0].hidden = false;
  assert.equal(win.__gnBackLeaves(), false);
  assert.equal(loadBackPreview({ bodyClasses: ['gn-fs'] }).win.__gnBackLeaves(), false);
});

test('browser back pushes room state, re-pushes on confirm/sheet/fullscreen, and stops when leaving', () => {
  let confirmOpen = false;
  let midGame = true;
  let leaving = false;
  let leftCalls = 0;

  const sheets = [{
    hidden: true,
    querySelector(sel) {
      return sel === '.ui-sheet-close' ? { click() { sheets[0].hidden = true; confirmOpen = false; } } : null;
    }
  }];

  const { win, pushCalls } = loadBackPreview({
    sheets,
    needsConfirm: () => midGame,
    confirmLeave: () => { confirmOpen = true; sheets[0].hidden = false; },
    isLeaving: () => leaving,
    doLeaveRoom: () => { leaving = true; leftCalls += 1; }
  });

  win.__gnInitBrowserBack();
  assert.equal(pushCalls.length, 1);
  assert.equal(JSON.stringify(pushCalls[0].state), JSON.stringify({ gn: 'room' })); // state comes from the vm realm

  // First back opens confirm sheet and re-pushes room entry
  win.dispatchPopstate();
  assert.equal(confirmOpen, true);
  assert.equal(leftCalls, 0);
  assert.equal(pushCalls.length, 2);

  // Second back closes confirm sheet and re-pushes room entry
  win.dispatchPopstate();
  assert.equal(confirmOpen, false);
  assert.equal(pushCalls.length, 3);

  // Once game is over / waiting room, back leaves without re-pushing
  midGame = false;
  win.dispatchPopstate();
  assert.equal(leftCalls, 1);
  assert.equal(pushCalls.length, 3);

  // Extra popstate while leaving is ignored
  win.dispatchPopstate();
  assert.equal(leftCalls, 1);
  assert.equal(pushCalls.length, 3);
});

test('native Android WebView does not push browser history entries', () => {
  const { win, pushCalls } = loadBackPreview({ native: true });
  win.__gnInitBrowserBack();
  assert.equal(pushCalls.length, 0);
  win.dispatchPopstate();
  assert.equal(pushCalls.length, 0);
});

test('lang packs provide leave_confirm keys without apostrophes in English', () => {
  const zhCode = fs.readFileSync(path.join(root, 'public', 'js', 'lang', 'zh.js'), 'utf8');
  const enCode = fs.readFileSync(path.join(root, 'public', 'js', 'lang', 'en.js'), 'utf8');
  const storage = { getItem: () => null, setItem: () => {} };
  const win = { __LANG: {}, localStorage: storage, location: { reload() {} } };
  vm.runInNewContext(zhCode, { window: win, localStorage: storage });
  vm.runInNewContext(enCode, { window: win, localStorage: storage });

  for (const key of ['leave_confirm_title', 'leave_confirm_body', 'leave_confirm_stay', 'leave_confirm_leave']) {
    assert.equal(typeof win.__LANG.zh[key], 'string');
    assert.ok(win.__LANG.zh[key].length > 0);
    assert.equal(typeof win.__LANG.en[key], 'string');
    assert.ok(win.__LANG.en[key].length > 0);
    assert.equal(win.__LANG.en[key].includes("'"), false, `${key} must not contain apostrophes`);
  }
});

test('room-client and reflexparty parse cleanly and expose expected hooks', () => {
  const rc = fs.readFileSync(path.join(root, 'public', 'js', 'room-client.js'), 'utf8');
  const rp = fs.readFileSync(path.join(root, 'public', 'js', 'renderers', 'reflexparty.js'), 'utf8');
  new vm.Script(rc);
  new vm.Script(rp);

  assert.match(rc, /window\.__gnLeaveNeedsConfirm\s*=/);
  assert.match(rc, /window\.__gnConfirmLeave\s*=/);
  assert.match(rc, /window\.__gnIsLeaving\s*=/);
  assert.match(rc, /window\.__gnInitBrowserBack/);

  assert.match(rp, /window\.boardFit\(/);
  assert.match(rp, /--rp-card-w/);
  assert.match(rp, /--rp-side-w/);
  assert.match(rp, /--rp-scale/);
  assert.match(rp, /if\s*\(arena\s*&&\s*isNewPhase\)/);
});
