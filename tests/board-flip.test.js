// Tests for board flip coordinates, last-move highlights, and touch placement preview
const test = require('node:test');
const assert = require('node:assert/strict');
// values built inside the vm sandbox have other prototypes; compare them as plain data
const deq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, msg);
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const chessGame = require('../games/chess');
const xiangqiGame = require('../games/chinesechess');
const checkersGame = require('../games/checkers');
const go9Game = require('../games/go9');
const reversiGame = require('../games/reversi');
const gomokuGame = require('../games/gomoku');

function createMockEnv(opts) {
  const coarse = !!(opts && opts.coarse);
  let now = 10000;
  let nextTimerId = 1;
  const rafQueue = [];
  const timers = new Map();
  const byId = new Map();
  const docListeners = {};
  const drawnRects = [];
  const drawnFills = [];
  const drawnArcs = [];
  const drawnTexts = [];
  const moves = [];
  const toasts = [];

  function unregisterTree(node) {
    for (const child of node.children) {
      if (child.id && byId.get(child.id) === child) byId.delete(child.id);
      unregisterTree(child);
      child.parentNode = null;
    }
  }

  const voidTags = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']);
  function parseHtmlInto(parent, html) {
    const stack = [parent];
    const tagRe = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
    let m;
    while ((m = tagRe.exec(html)) !== null) {
      const raw = m[0];
      const tag = m[1].toLowerCase();
      const attrs = m[2] || '';
      if (raw.startsWith('</')) {
        if (stack.length > 1) stack.pop();
      } else {
        const node = makeEl(tag);
        const idMatch = attrs.match(/\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/);
        if (idMatch) node.id = idMatch[1] ?? idMatch[2];
        stack[stack.length - 1].appendChild(node);
        if (!raw.endsWith('/>') && !voidTags.has(tag)) stack.push(node);
      }
    }
  }

  const drawnPaths = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    lineCap: 'round',
    save() {},
    restore() {},
    translate(x, y) { this._at = { x, y }; },
    ellipse() {},
    scale() {},
    setTransform() {},
    clip() {},
    clearRect() {
      drawnRects.length = 0;
      drawnFills.length = 0;
      drawnArcs.length = 0;
      drawnTexts.length = 0;
      drawnPaths.length = 0;
    },
    fillRect(x, y, w, h) {
      drawnRects.push({ x, y, w, h, fill: this.fillStyle, alpha: this.globalAlpha, kind: 'fill' });
    },
    strokeRect(x, y, w, h) {
      drawnRects.push({ x, y, w, h, stroke: this.strokeStyle, alpha: this.globalAlpha, kind: 'stroke' });
    },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc(x, y, r) {
      drawnArcs.push({ x, y, r, fill: this.fillStyle, stroke: this.strokeStyle, alpha: this.globalAlpha });
    },
    fill() {
      drawnFills.push({ fill: this.fillStyle, alpha: this.globalAlpha });
    },
    stroke(path) {
      if (path && path.d) drawnPaths.push({ d: path.d, x: this._at.x, y: this._at.y, stroke: this.strokeStyle });
    },
    setLineDash() {},
    measureText(t) { return { width: String(t).length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    fillText(txt, x, y) {
      drawnTexts.push({ txt: String(txt), x, y, fill: this.fillStyle });
    },
  };

  function makeEl(tag) {
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      id: '',
      className: '',
      style: {},
      children: [],
      parentNode: null,
      listeners: {},
      isConnected: true,
      disabled: false,
      _innerHTML: '',
      _textContent: '',
      set innerHTML(v) {
        const str = String(v);
        this._innerHTML = str;
        unregisterTree(this);
        this.children = [];
        if (str.includes('<')) parseHtmlInto(this, str);
      },
      get innerHTML() { return this._innerHTML; },
      set textContent(v) { this._textContent = String(v); },
      get textContent() { return this._textContent; },
      get parentElement() { return this.parentNode; },
      appendChild(child) {
        if (child.parentNode) child.remove();
        child.parentNode = this;
        this.children.push(child);
        if (child.id) byId.set(child.id, child);
        return child;
      },
      remove() {
        if (this.parentNode) {
          this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
          this.parentNode = null;
        }
      },
      addEventListener(ev, fn) {
        if (!this.listeners[ev]) this.listeners[ev] = [];
        this.listeners[ev].push(fn);
      },
      dispatch(ev, payload) {
        for (const fn of (this.listeners[ev] || [])) fn(payload || { target: this });
      },
      closest() { return null; },
      getContext() { return ctx; },
      getBoundingClientRect() {
        const w = parseFloat(this.style.width) || 400;
        const h = parseFloat(this.style.height) || 400;
        return { left: 0, top: 0, width: w, height: h };
      },
    };
    return el;
  }

  const document = {
    head: makeEl('head'),
    body: makeEl('body'),
    createElement(tag) { return makeEl(tag); },
    getElementById(id) { return byId.get(id) || null; },
    addEventListener(ev, fn) {
      if (!docListeners[ev]) docListeners[ev] = [];
      docListeners[ev].push(fn);
    },
    dispatchClick(target) {
      for (const fn of (docListeners.click || [])) fn({ target: target || document.body });
    },
  };

  let stageHint = '';
  const windowObj = {
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 1,
    gameRenderers: new Map(),
    gamePlayers: [{ name: 'P1' }, { name: 'P2' }],
    _t: (k) => k,
    _tf: (k, ...a) => k + ':' + a.join(','),
    Motion: { reduced: () => true, announce() {} },
    matchMedia: (q) => ({ matches: coarse && q === '(pointer: coarse)' }),
    boardFit: () => ({ w: 360, h: 520 }),
    drawCheckRing: () => false,
    findKingCell: () => null,
    addEventListener() {},
    removeEventListener() {},
    makeGameMove: (mv) => { moves.push(mv); },
    showToast: (msg) => { toasts.push(msg); },
    setStageHint: (text) => { stageHint = text; },
  };

  const sandbox = {
    Path2D: class { constructor(d) { this.d = d; } },
    window: windowObj,
    document,
    performance: { now: () => now },
    sessionStorage: { getItem: () => '0' },
    _t: windowObj._t,
    _tf: windowObj._tf,
    requestAnimationFrame: (fn) => {
      const id = nextTimerId++;
      rafQueue.push({ id, fn });
      return id;
    },
    cancelAnimationFrame: (id) => {
      const idx = rafQueue.findIndex((r) => r.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    },
    setTimeout: (fn, ms) => {
      const id = nextTimerId++;
      timers.set(id, { at: now + Math.max(0, ms || 0), fn });
      return id;
    },
    clearTimeout: (id) => { timers.delete(id); },
    Math, Object, Array, Number, String, JSON, Map,
  };

  function flushRaf() {
    while (rafQueue.length > 0) {
      now += 300;
      const batch = rafQueue.splice(0, rafQueue.length);
      for (const item of batch) item.fn(now);
    }
  }

  return { sandbox, document, byId, drawnRects, drawnFills, drawnArcs, drawnTexts, drawnPaths, moves, hint: () => stageHint, toasts, makeEl, flushRaf };
}

function loadRenderer(env, relPath) {
  const src = fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');
  vm.runInNewContext(require('./util-source'), env.sandbox);
  vm.runInNewContext(src, env.sandbox);
}

test('board flip helper: seat decision and 180-degree coordinate round-trips', () => {
  const env = createMockEnv();
  loadRenderer(env, 'public/js/renderers/chess.js');
  const bf = env.sandbox.window._boardFlip;
  assert.ok(bf, '_boardFlip helper is exposed');

  assert.equal(bf.isSeatFlipped(0), false);
  assert.equal(bf.isSeatFlipped(1), true);
  assert.equal(bf.isSeatFlipped(-1), false);
  assert.equal(bf.isSeatFlipped(null), false);

  for (const [rows, cols] of [[8, 8], [10, 9]]) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const s0 = bf.toScreen(r, c, rows, cols, false);
        deq(s0, { row: r, col: c });
        deq(bf.toBoard(s0.row, s0.col, rows, cols, false), { row: r, col: c });

        const s1 = bf.toScreen(r, c, rows, cols, true);
        deq(s1, { row: rows - 1 - r, col: cols - 1 - c });
        deq(bf.toBoard(s1.row, s1.col, rows, cols, true), { row: r, col: c });
      }
    }
  }
});

// The king's outline starts with its cross; the stroke colour tells the side.
function chessKing(env, stroke) {
  return env.drawnPaths.find((p) => p.d.startsWith('M47 6H53') && p.stroke === stroke);
}

test('chess renderer: flips for black seat, keeps spectator default, highlights last move, and maps clicks', () => {
  const env = createMockEnv();
  loadRenderer(env, 'public/js/renderers/chess.js');
  const renderer = env.sandbox.window.gameRenderers.get('chess');
  const container = env.makeEl('div');
  renderer.init(container);

  const s0 = chessGame.createState();
  chessGame.initGame(s0);

  // Spectator (-1): default orientation (White king at bottom, rank '8' at top, file 'a' at left)
  renderer.render(chessGame.playerView(s0, -1), container, -1, null);
  const wKingSpec = chessKing(env, '#5b4427');
  const bKingSpec = chessKing(env, '#140c07');
  const rank8Spec = env.drawnTexts.find((t) => t.txt === '8');
  const rank1Spec = env.drawnTexts.find((t) => t.txt === '1');
  const fileASpec = env.drawnTexts.find((t) => t.txt === 'a');
  const fileHSpec = env.drawnTexts.find((t) => t.txt === 'h');
  assert.ok(wKingSpec.y > bKingSpec.y, 'spectator sees white at bottom');
  assert.ok(rank8Spec.y < rank1Spec.y, 'spectator sees rank 8 at top');
  assert.ok(fileASpec.x < fileHSpec.x, 'spectator sees file a at left');

  // White plays e2->e4 (6,4 -> 4,4)
  const s1 = JSON.parse(JSON.stringify(s0));
  assert.equal(chessGame.handleMove({ from: { row: 6, col: 4 }, to: { row: 4, col: 4 } }, s1, 0), null);

  // Black seat (playerIndex = 1): flipped orientation
  renderer.render(chessGame.playerView(s1, 1), container, 1, null);
  env.flushRaf();
  const wKingBlk = chessKing(env, '#5b4427');
  const bKingBlk = chessKing(env, '#140c07');
  const rank8Blk = env.drawnTexts.find((t) => t.txt === '8');
  const rank1Blk = env.drawnTexts.find((t) => t.txt === '1');
  const fileABlk = env.drawnTexts.find((t) => t.txt === 'a');
  const fileHBlk = env.drawnTexts.find((t) => t.txt === 'h');
  assert.ok(bKingBlk.y > wKingBlk.y, 'black sees black pieces at bottom');
  assert.ok(rank1Blk.y < rank8Blk.y, 'black sees rank 1 at top');
  assert.ok(fileHBlk.x < fileABlk.x, 'black sees file h at left');

  const lmRects = env.drawnRects.filter((r) => r.kind === 'fill' && /rgba\(235,\s*195,\s*70/.test(r.fill));
  assert.equal(lmRects.length, 2, 'last move highlights both from and to squares');

  // Black clicks screen position of e7 pawn (board row 1, col 4 -> screen row 6, col 3) and e5 (board row 3, col 4 -> screen row 4, col 3)
  const canvas = env.byId.get('chessCanvas');
  const W = parseFloat(canvas.style.width);
  const cs = (W - 16) / 8;
  const margin = 8 + cs * 0.5;
  canvas.dispatch('click', { clientX: margin + 3 * cs, clientY: margin + 6 * cs });
  env.flushRaf();
  canvas.dispatch('click', { clientX: margin + 3 * cs, clientY: margin + 4 * cs });
  deq(env.moves[0], { from: { row: 1, col: 4 }, to: { row: 3, col: 4 } });
});

test('chinesechess renderer: flips for black seat, swaps river labels upright, highlights last move', () => {
  const env = createMockEnv();
  loadRenderer(env, 'public/js/renderers/chinesechess.js');
  const renderer = env.sandbox.window.gameRenderers.get('chinesechess');
  const container = env.makeEl('div');
  renderer.init(container);

  const s0 = xiangqiGame.createState();
  // Red plays cannon C2-E2 (row 7 col 1 -> row 7 col 4)
  assert.equal(xiangqiGame.handleMove({ from: { row: 7, col: 1 }, to: { row: 7, col: 4 } }, s0, 0), null);

  // Spectator (-1): 楚河 on left, 汉界 on right, 帅 at bottom
  renderer.render(xiangqiGame.playerView(s0, -1), container, -1, null);
  const chuSpec = env.drawnTexts.find((t) => t.txt.includes('楚'));
  const hanSpec = env.drawnTexts.find((t) => t.txt.includes('汉'));
  const redKingSpec = env.drawnTexts.find((t) => t.txt === '帅');
  const blkKingSpec = env.drawnTexts.find((t) => t.txt === '将');
  assert.ok(chuSpec.x < hanSpec.x, 'spectator sees 楚河 on left');
  assert.ok(redKingSpec.y > blkKingSpec.y, 'spectator sees red at bottom');

  // Black seat (1): 汉界 on left, 楚河 on right, 将 at bottom
  renderer.render(xiangqiGame.playerView(s0, 1), container, 1, null);
  const chuBlk = env.drawnTexts.find((t) => t.txt.includes('楚'));
  const hanBlk = env.drawnTexts.find((t) => t.txt.includes('汉'));
  const redKingBlk = env.drawnTexts.find((t) => t.txt === '帅');
  const blkKingBlk = env.drawnTexts.find((t) => t.txt === '将');
  assert.ok(hanBlk.x < chuBlk.x, 'black sees 汉界 on left');
  assert.ok(blkKingBlk.y > redKingBlk.y, 'black sees black pieces at bottom');

  const lmFills = env.drawnFills.filter((f) => /rgba\(235,\s*185,\s*50/.test(f.fill));
  assert.equal(lmFills.length, 2, 'chinesechess highlights last move from and to');

  // Black clicks black cannon at board (2, 1) -> screen (7, 7) and moves to board (4, 1) -> screen (5, 7)
  const canvas = env.byId.get('ccCanvas');
  const W = parseFloat(canvas.style.width);
  const cs = Math.min((W - 8) / 9.1, 100);
  const margin = (W - cs * 8) / 2;
  canvas.dispatch('click', { clientX: margin + 7 * cs, clientY: margin + 7 * cs });
  env.flushRaf();
  canvas.dispatch('click', { clientX: margin + 7 * cs, clientY: margin + 5 * cs });
  deq(env.moves[0], { from: { row: 2, col: 1 }, to: { row: 4, col: 1 } });
});

test('checkers renderer: flips for black seat and highlights last move', () => {
  const env = createMockEnv();
  loadRenderer(env, 'public/js/renderers/checkers.js');
  const renderer = env.sandbox.window.gameRenderers.get('checkers');
  const container = env.makeEl('div');
  renderer.init(container);

  const s0 = checkersGame.createState();
  checkersGame.initGame(s0);
  // Red moves (5,0) -> (4,1)
  assert.equal(checkersGame.handleMove({ from: { row: 5, col: 0 }, to: { row: 4, col: 1 } }, s0, 0), null);

  renderer.render(checkersGame.playerView(s0, 1), container, 1, null);
  const lmRects = env.drawnRects.filter((r) => r.kind === 'fill' && /rgba\(235,\s*195,\s*70/.test(r.fill));
  assert.equal(lmRects.length, 2, 'checkers highlights last move from and to squares');

  // Black clicks its piece at board (2, 1) -> screen (5, 6), moves to board (3, 0) -> screen (4, 7)
  const canvas = env.byId.get('ckCanvas');
  const W = parseFloat(canvas.style.width);
  const cs = (W - 20) / 8;
  const margin = 10 + cs * 0.5;
  canvas.dispatch('click', { clientX: margin + 6 * cs, clientY: margin + 5 * cs });
  env.flushRaf();
  canvas.dispatch('click', { clientX: margin + 7 * cs, clientY: margin + 4 * cs });
  deq(env.moves[0], { from: { row: 2, col: 1 }, to: { row: 3, col: 0 } });
});

test('go9 renderer: touch tap-to-preview, move ghost, outside clear, illegal rejection, turn clear, mouse one-click', () => {
  const env = createMockEnv({ coarse: true });
  loadRenderer(env, 'public/js/renderers/go9.js');
  const renderer = env.sandbox.window.gameRenderers.get('go9');
  const container = env.makeEl('div');
  renderer.init(container);

  const s0 = go9Game.createState();
  go9Game.initGame(s0, 2);
  s0.board[0][0] = 1; // occupied
  s0.koPoint = { row: 2, col: 2 };
  renderer.render(s0, container, 0, null);

  const canvas = env.byId.get('goCanvas');
  const W = parseFloat(canvas.style.width);
  const margin = W * 0.06;
  const cs = (W - margin * 2) / 8;
  const pt = (r, c) => ({ clientX: margin + c * cs, clientY: margin + r * cs });

  // Illegal (occupied & ko) must not place or arm ghost
  canvas.dispatch('click', pt(0, 0));
  canvas.dispatch('click', pt(2, 2));
  assert.equal(env.moves.length, 0);

  // First tap on legal (4, 4) arms ghost and shows one-line hint
  canvas.dispatch('click', pt(4, 4));
  assert.equal(env.moves.length, 0);
  assert.equal(env.hint(), 'board_tap_again');

  // Tap another legal point (4, 5) moves ghost without placing
  canvas.dispatch('click', pt(4, 5));
  assert.equal(env.moves.length, 0);

  // Tap outside board clears ghost and restores turn text
  env.document.dispatchClick(env.document.body);
  assert.equal(env.hint(), '');
  canvas.dispatch('click', pt(4, 5)); // re-tap does not place since ghost was cleared
  assert.equal(env.moves.length, 0);

  // Tap same point (4, 5) again places stone and dismisses hint
  canvas.dispatch('click', pt(4, 5));
  deq(env.moves[0], { row: 4, col: 5 });

  // Turn change clears any lingering ghost (even when turn returns to player 0)
  canvas.dispatch('click', pt(3, 3)); // arm ghost on (3, 3)
  const s1 = JSON.parse(JSON.stringify(s0));
  go9Game.handleMove({ row: 4, col: 5 }, s1, 0);
  renderer.render(s1, container, 0, null);
  assert.equal(env.hint(), '');
  go9Game.handleMove({ row: 4, col: 6 }, s1, 1);
  renderer.render(s1, container, 0, null);
  const movesBefore = env.moves.length;
  canvas.dispatch('click', pt(3, 3)); // must only re-arm ghost, not immediately place
  assert.equal(env.moves.length, movesBefore);

  // Mouse device: one-click placement
  const envMouse = createMockEnv({ coarse: false });
  loadRenderer(envMouse, 'public/js/renderers/go9.js');
  const rMouse = envMouse.sandbox.window.gameRenderers.get('go9');
  const cMouse = envMouse.makeEl('div');
  rMouse.init(cMouse);
  const sM = go9Game.createState();
  go9Game.initGame(sM, 2);
  rMouse.render(sM, cMouse, 0, null);
  const cvM = envMouse.byId.get('goCanvas');
  const WM = parseFloat(cvM.style.width);
  const mM = WM * 0.06;
  const csM = (WM - mM * 2) / 8;
  cvM.dispatch('click', { clientX: mM + 4 * csM, clientY: mM + 4 * csM });
  deq(envMouse.moves[0], { row: 4, col: 4 });
});

test('reversi renderer: touch tap-to-preview only on legal flips, hint shown, clears on turn/outside', () => {
  const env = createMockEnv({ coarse: true });
  loadRenderer(env, 'public/js/renderers/reversi.js');
  const renderer = env.sandbox.window.gameRenderers.get('reversi');
  const container = env.makeEl('div');
  renderer.init(container);

  const s0 = reversiGame.createState();
  reversiGame.initGame(s0);
  const view0 = reversiGame.playerView(s0, 0);
  renderer.render(view0, container, 0, null);

  const canvas = env.byId.get('rvCanvas');
  const W = parseFloat(canvas.style.width);
  const margin = 14;
  const cs = (W - margin * 2) / 8;
  const cellCenter = (r, c) => ({ clientX: margin + c * cs + cs / 2, clientY: margin + r * cs + cs / 2 });

  // Illegal cell (0, 0) cannot arm ghost
  canvas.dispatch('click', cellCenter(0, 0));
  assert.equal(env.moves.length, 0);
  assert.equal(env.hint(), '');

  // Legal flip (2, 3) arms ghost and displays hint
  canvas.dispatch('click', cellCenter(2, 3));
  assert.equal(env.moves.length, 0);
  assert.equal(env.hint(), 'board_tap_again');

  // Tapping outside board clears ghost
  env.document.dispatchClick(env.document.body);
  assert.equal(env.hint(), '');

  // Re-arm and confirm
  canvas.dispatch('click', cellCenter(2, 3));
  canvas.dispatch('click', cellCenter(2, 3));
  deq(env.moves[0], { row: 2, col: 3 });

  // Turn change clears ghost even when turn later returns to player 0
  canvas.dispatch('click', cellCenter(3, 2)); // arm ghost on (3, 2)
  reversiGame.handleMove({ row: 2, col: 3 }, s0, 0);
  renderer.render(reversiGame.playerView(s0, 0), container, 0, null);
  env.flushRaf();
  assert.equal(env.hint(), '');
  const v1 = reversiGame.playerView(s0, 1);
  reversiGame.handleMove({ row: v1.legalMoves[0].row, col: v1.legalMoves[0].col }, s0, 1);
  renderer.render(reversiGame.playerView(s0, 0), container, 0, null);
  env.flushRaf();
  const v0After = reversiGame.playerView(s0, 0);
  const target = v0After.legalMoves.find((m) => m.row === 3 && m.col === 2) || v0After.legalMoves[0];
  canvas.dispatch('click', cellCenter(target.row, target.col)); // first tap must only arm, not place
  assert.equal(env.moves.length, 1);
});

test('gomoku renderer: touch tap-to-preview respects forbidden moves, outside clear, and one-line hint', () => {
  const env = createMockEnv({ coarse: true });
  loadRenderer(env, 'public/js/renderers/gomoku.js');
  const renderer = env.sandbox.window.gameRenderers.get('gomoku');
  const container = env.makeEl('div');
  renderer.init(container);

  const s0 = gomokuGame.createState();
  s0.forbidden = [[5, 5]];
  renderer.render(s0, container, 0, null);

  const canvas = env.byId.get('gomokuCanvas');
  const W = parseFloat(canvas.style.width);
  const padding = W / 16;
  const cellSize = (W - padding * 2) / 14;
  const pt = (r, c) => ({ clientX: padding + c * cellSize, clientY: padding + r * cellSize });

  // Forbidden point must not arm ghost
  canvas.dispatch('click', pt(5, 5));
  assert.equal(env.moves.length, 0);
  assert.equal(env.hint(), '');
  assert.equal(env.toasts[0], 'gk_forbidden_move');

  // Legal point arms ghost and shows one-line hint
  canvas.dispatch('click', pt(7, 7));
  assert.equal(env.moves.length, 0);
  assert.equal(env.hint(), 'board_tap_again');

  // Tap outside canvas clears ghost and hint
  env.document.dispatchClick(env.document.body);
  assert.equal(env.hint(), '');

  // Tap twice on (7, 7) places stone
  canvas.dispatch('click', pt(7, 7));
  canvas.dispatch('click', pt(7, 7));
  deq(env.moves[0], { row: 7, col: 7 });
  assert.equal(env.hint(), '');

  // Turn change clears any lingering ghost
  canvas.dispatch('click', pt(7, 8)); // arm ghost on (7, 8)
  gomokuGame.handleMove({ row: 7, col: 7 }, s0, 0);
  renderer.render(s0, container, 0, null);
  gomokuGame.handleMove({ row: 7, col: 9 }, s0, 1);
  renderer.render(s0, container, 0, null);
  canvas.dispatch('click', pt(7, 8)); // must only re-arm ghost, not place immediately
  assert.equal(env.moves.length, 1);
});
