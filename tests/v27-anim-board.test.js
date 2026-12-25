'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const chessGame = require('../games/chess');
const xiangqiGame = require('../games/chinesechess');
const checkersGame = require('../games/checkers');
const reversiGame = require('../games/reversi');
const gomokuGame = require('../games/gomoku');

const clone = (x) => JSON.parse(JSON.stringify(x));

function createAnimEnv(opts) {
  let now = 10000;
  let nextId = 1;
  let reduced = !!(opts && opts.reduced);
  const raf = [];
  const byId = new Map();
  const drawnArcs = [];
  const drawnFills = [];
  const drawnPaths = [];
  const drawnTexts = [];
  const stateStack = [];
  let gState = { tx: 0, ty: 0, sx: 1, sy: 1, alpha: 1 };

  const voidTags = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']);
  function unregisterTree(node) {
    for (const child of node.children) {
      if (child.id && byId.get(child.id) === child) byId.delete(child.id);
      unregisterTree(child);
      child.parentNode = null;
    }
  }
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
        if (idMatch) {
          node.id = idMatch[1] ?? idMatch[2];
          byId.set(node.id, node);
        }
        stack[stack.length - 1].appendChild(node);
        if (!raw.endsWith('/>') && !voidTags.has(tag)) stack.push(node);
      }
    }
  }

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    lineCap: 'round',
    lineJoin: 'round',
    save() {
      stateStack.push({ ...gState, globalAlpha: this.globalAlpha });
    },
    restore() {
      const prev = stateStack.pop();
      if (prev) {
        gState = { tx: prev.tx, ty: prev.ty, sx: prev.sx, sy: prev.sy, alpha: prev.alpha };
        this.globalAlpha = prev.globalAlpha;
      }
    },
    translate(x, y) {
      gState.tx += x * gState.sx;
      gState.ty += y * gState.sy;
    },
    scale(sx, sy) {
      gState.sx *= sx;
      gState.sy *= sy;
    },
    setTransform() {
      gState = { tx: 0, ty: 0, sx: 1, sy: 1, alpha: 1 };
    },
    clip() {},
    clearRect() {
      drawnArcs.length = 0;
      drawnFills.length = 0;
      drawnPaths.length = 0;
      drawnTexts.length = 0;
    },
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    ellipse() {},
    arc(x, y, r) {
      drawnArcs.push({
        x: gState.tx + x * gState.sx,
        y: gState.ty + y * gState.sy,
        r,
        sx: gState.sx,
        sy: gState.sy,
        alpha: this.globalAlpha,
        fill: this.fillStyle,
        stroke: this.strokeStyle,
      });
    },
    fill() {
      drawnFills.push({
        tx: gState.tx,
        ty: gState.ty,
        sx: gState.sx,
        sy: gState.sy,
        alpha: this.globalAlpha,
        fill: this.fillStyle,
      });
    },
    stroke(p) {
      if (p && p.d) {
        drawnPaths.push({
          d: p.d,
          tx: gState.tx,
          ty: gState.ty,
          sx: gState.sx,
          sy: gState.sy,
          alpha: this.globalAlpha,
          stroke: this.strokeStyle,
          fill: this.fillStyle,
        });
      }
    },
    setLineDash() {},
    measureText(t) { return { width: String(t).length * 8 }; },
    createLinearGradient() {
      const stops = [];
      return { stops, addColorStop(o, c) { stops.push([o, c]); } };
    },
    createRadialGradient() {
      const stops = [];
      return { stops, addColorStop(o, c) { stops.push([o, c]); } };
    },
    fillText(txt, x, y) {
      drawnTexts.push({
        txt: String(txt),
        x: gState.tx + x * gState.sx,
        y: gState.ty + y * gState.sy,
        alpha: this.globalAlpha,
      });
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
      _innerHTML: '',
      set innerHTML(v) {
        const str = String(v);
        this._innerHTML = str;
        unregisterTree(this);
        this.children = [];
        if (str.includes('<')) parseHtmlInto(this, str);
      },
      get innerHTML() { return this._innerHTML; },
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
      getContext() { return ctx; },
      getBoundingClientRect() {
        return { left: 0, top: 0, width: parseFloat(this.style.width) || 400, height: parseFloat(this.style.height) || 400 };
      },
    };
    return el;
  }

  const resizeListeners = [];
  const document = {
    head: makeEl('head'),
    body: makeEl('body'),
    createElement(tag) { return makeEl(tag); },
    getElementById(id) { return byId.get(id) || null; },
    addEventListener() {},
  };

  const windowObj = {
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 1,
    gameRenderers: new Map(),
    gamePlayers: [{ name: 'P1' }, { name: 'P2' }],
    _t: (k) => k,
    _tf: (k, ...a) => k + ':' + a.join(','),
    Motion: { reduced: () => reduced, announce() {} },
    matchMedia: () => ({ matches: false }),
    boardFit: () => ({ w: 360, h: 520 }),
    drawCheckRing: () => false,
    findKingCell: () => null,
    addEventListener(ev, fn) { if (ev === 'resize') resizeListeners.push(fn); },
    removeEventListener(ev, fn) {
      if (ev === 'resize') {
        const i = resizeListeners.indexOf(fn);
        if (i >= 0) resizeListeners.splice(i, 1);
      }
    },
    makeGameMove() {},
    showToast() {},
    setStageHint() {},
  };

  const sandbox = {
    Path2D: class { constructor(d) { this.d = d; } },
    window: windowObj,
    document,
    performance: { now: () => now },
    sessionStorage: { getItem: () => '0' },
    _t: windowObj._t,
    _tf: windowObj._tf,
    requestAnimationFrame(fn) {
      const id = nextId++;
      raf.push({ id, fn });
      return id;
    },
    cancelAnimationFrame(id) {
      const idx = raf.findIndex((r) => r.id === id);
      if (idx >= 0) raf.splice(idx, 1);
    },
    setTimeout() { return 0; },
    clearTimeout() {},
    Math, Object, Array, Number, String, JSON, Map,
  };

  function load(relPath) {
    const src = fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');
    vm.runInNewContext(require('./util-source'), sandbox);
    vm.runInNewContext(src, sandbox);
  }

  function step(ms) {
    now += ms;
    const batch = raf.splice(0, raf.length);
    for (const item of batch) item.fn(now);
  }

  function flush(maxSteps = 40, stepMs = 30) {
    let steps = 0;
    while (raf.length > 0 && steps < maxSteps) {
      step(stepMs);
      steps++;
    }
    return steps;
  }

  return {
    sandbox, window: windowObj, raf, byId, makeEl,
    drawnArcs, drawnFills, drawnPaths, drawnTexts,
    load, step, flush,
    setReduced(v) { reduced = !!v; },
    triggerResize() { resizeListeners.forEach((fn) => fn()); },
  };
}

const BOARD_CASES = [
  {
    name: 'chess',
    file: 'public/js/renderers/chess.js',
    canvasId: 'chessCanvas',
    game: chessGame,
    moves: [
      { from: { row: 6, col: 4 }, to: { row: 4, col: 4 } },
      { from: { row: 1, col: 4 }, to: { row: 3, col: 4 } },
      { from: { row: 7, col: 6 }, to: { row: 5, col: 5 } },
    ],
  },
  {
    name: 'chinesechess',
    file: 'public/js/renderers/chinesechess.js',
    canvasId: 'ccCanvas',
    game: xiangqiGame,
    moves: [
      { from: { row: 7, col: 1 }, to: { row: 7, col: 4 } },
      { from: { row: 2, col: 1 }, to: { row: 2, col: 4 } },
      { from: { row: 9, col: 1 }, to: { row: 7, col: 2 } },
    ],
  },
  {
    name: 'checkers',
    file: 'public/js/renderers/checkers.js',
    canvasId: 'ckCanvas',
    game: checkersGame,
    moves: [
      { from: { row: 5, col: 0 }, to: { row: 4, col: 1 } },
      { from: { row: 2, col: 1 }, to: { row: 3, col: 0 } },
      { from: { row: 5, col: 2 }, to: { row: 4, col: 3 } },
    ],
  },
  {
    name: 'reversi',
    file: 'public/js/renderers/reversi.js',
    canvasId: 'rvCanvas',
    game: reversiGame,
    moves: [
      { row: 2, col: 3 },
      { row: 2, col: 2 },
      { row: 2, col: 1 },
    ],
  },
  {
    name: 'gomoku',
    file: 'public/js/renderers/gomoku.js',
    canvasId: 'gomokuCanvas',
    game: gomokuGame,
    moves: [
      { row: 7, col: 7 },
      { row: 7, col: 8 },
      { row: 8, col: 7 },
    ],
  },
];

function newGameState(game) {
  const s = game.createState();
  if (game.initGame) game.initGame(s);
  return s;
}

function viewOf(game, s, pi) {
  return clone(game.playerView ? game.playerView(s, pi) : s);
}

for (const cfg of BOARD_CASES) {
  test(`${cfg.name}: first render/undo/rematch/reconnect/resize/reduced skip anims; single move animates and stops cleanly`, () => {
    const env = createAnimEnv();
    env.load(cfg.file);
    const renderer = env.window.gameRenderers.get(cfg.name);
    const container = env.makeEl('div');
    renderer.init(container);

    // 1. First render must NOT request an animation frame
    const s0 = newGameState(cfg.game);
    renderer.render(viewOf(cfg.game, s0, 0), container, 0, null);
    assert.equal(env.raf.length, 0, 'first render does not request frame');

    // Duplicate broadcast must NOT animate
    renderer.render(viewOf(cfg.game, s0, 0), container, 0, null);
    assert.equal(env.raf.length, 0, 'duplicate render does not request frame');

    // 2. One real move requests a frame and stops once finished
    const s1 = clone(s0);
    assert.equal(cfg.game.handleMove(cfg.moves[0], s1, s1.currentPlayer), null);
    renderer.render(viewOf(cfg.game, s1, 0), container, 0, null);
    assert.equal(env.raf.length, 1, 'single move requests one frame');
    // room-client fires a resize right after every state, so a resize must not cut the animation short
    env.step(20);
    env.triggerResize();
    assert.equal(env.raf.length, 1, 'resize mid-move keeps the animation running');
    env.flush();
    assert.equal(env.raf.length, 0, 'animation stops after duration elapses');

    // 3. Resize does NOT animate
    env.triggerResize();
    assert.equal(env.raf.length, 0, 'resize does not request frame');

    // 4. Undo (returning to earlier state with shorter moveHistory) does NOT animate
    renderer.render(viewOf(cfg.game, s0, 0), container, 0, null);
    assert.equal(env.raf.length, 0, 'undo does not animate');

    // Play move 0 then move 1 + move 2 in a batch -> reconnect/jump does NOT animate
    const s3 = clone(s0);
    assert.equal(cfg.game.handleMove(cfg.moves[0], s3, s3.currentPlayer), null);
    assert.equal(cfg.game.handleMove(cfg.moves[1], s3, s3.currentPlayer), null);
    assert.equal(cfg.game.handleMove(cfg.moves[2], s3, s3.currentPlayer), null);
    renderer.render(viewOf(cfg.game, s3, 0), container, 0, null);
    assert.equal(env.raf.length, 0, 'multi-turn jump/reconnect does not animate');

    // 5. Rematch (fresh game state) does NOT animate
    const sFresh = newGameState(cfg.game);
    renderer.render(viewOf(cfg.game, sFresh, 0), container, 0, null);
    assert.equal(env.raf.length, 0, 'rematch / fresh game does not animate');

    // 6. Reduced motion does NOT animate
    env.setReduced(true);
    const sRed = clone(sFresh);
    assert.equal(cfg.game.handleMove(cfg.moves[0], sRed, sRed.currentPlayer), null);
    renderer.render(viewOf(cfg.game, sRed, 0), container, 0, null);
    assert.equal(env.raf.length, 0, 'reduced motion does not request frame');

    // 7. Disconnected canvas stops running animation immediately
    env.setReduced(false);
    const sNext = clone(sRed);
    assert.equal(cfg.game.handleMove(cfg.moves[1], sNext, sNext.currentPlayer), null);
    renderer.render(viewOf(cfg.game, sNext, 0), container, 0, null);
    assert.equal(env.raf.length, 1, 'next move starts animation');
    const canvas = env.byId.get(cfg.canvasId);
    canvas.isConnected = false;
    env.step(20);
    assert.equal(env.raf.length, 0, 'disconnected canvas cancels animation loop');
  });
}

test('reversi: flips stagger by distance, switch color past halfway, finish within 500ms with exact final color', () => {
  const env = createAnimEnv();
  env.load('public/js/renderers/reversi.js');
  const renderer = env.window.gameRenderers.get('reversi');
  const container = env.makeEl('div');
  renderer.init(container);

  const s = newGameState(reversiGame);
  const setupMoves = [
    { row: 2, col: 3 }, // B
    { row: 2, col: 2 }, // W
    { row: 2, col: 1 }, // B
    { row: 5, col: 3 }, // W -> (3,3),(4,3),(5,3) are White, (2,3) is Black
  ];
  renderer.render(viewOf(reversiGame, s, 0), container, 0, null);
  for (const mv of setupMoves) {
    assert.equal(reversiGame.handleMove(mv, s, s.currentPlayer), null);
    renderer.render(viewOf(reversiGame, s, 0), container, 0, null);
    env.flush();
  }

  // Black plays (6, 3): flips (5, 3) [dist 1], (4, 3) [dist 2], (3, 3) [dist 3] from White(1) to Black(0)
  assert.equal(reversiGame.handleMove({ row: 6, col: 3 }, s, 0), null);
  renderer.render(viewOf(reversiGame, s, 0), container, 0, null);
  assert.equal(env.raf.length, 1);

  const canvas = env.byId.get('rvCanvas');
  const W = parseFloat(canvas.style.width);
  const margin = 14;
  const cs = (W - margin * 2) / 8;
  const centerOf = (r, c) => ({ x: margin + c * cs + cs / 2, y: margin + r * cs + cs / 2 });
  const pieceFillAt = (r, c) => {
    const pt = centerOf(r, c);
    return env.drawnFills.find((f) => f.fill && Array.isArray(f.fill.stops) &&
      Math.abs(f.tx - pt.x) < 1 && Math.abs(f.ty - pt.y) < 1);
  };
  const isBlackFill = (f) => f && f.fill.stops.some((st) => st[1] === '#111');
  const isWhiteFill = (f) => f && f.fill.stops.some((st) => st[1] === '#ccc');

  // At +185ms: placement (150ms) done; dist-1 (5,3) already started flipping (still white, squished), dist-3 (3,3) still waiting (sx === 1)
  env.step(185);
  const nearEarly = pieceFillAt(5, 3);
  const farEarly = pieceFillAt(3, 3);
  assert.ok(isWhiteFill(nearEarly) && nearEarly.sx < 1, 'near piece begins squishing while still white');
  assert.ok(isWhiteFill(farEarly) && Math.abs(farEarly.sx - 1) < 0.01, 'far piece waits for stagger delay');

  // At +115ms (total 300ms): near (5,3) is past midpoint -> switched to black; far (3,3) is before midpoint -> still white
  env.step(115);
  const nearMid = pieceFillAt(5, 3);
  const farMid = pieceFillAt(3, 3);
  assert.ok(isBlackFill(nearMid), 'near piece switched to black past flip midpoint');
  assert.ok(isWhiteFill(farMid), 'far piece is still white before its midpoint');

  // At +200ms (total 500ms): entire animation finished and stopped within 500ms, all 3 pieces full-width black
  env.step(200);
  assert.equal(env.raf.length, 0, 'reversi animation completes within 500ms');
  for (const r of [3, 4, 5]) {
    const fin = pieceFillAt(r, 3);
    assert.ok(isBlackFill(fin) && Math.abs(fin.sx - 1) < 0.01, `flipped piece (${r},3) ends full-width black`);
  }
});

test('chess: en passant fades out the captured pawn square, castling slides king & rook, promotion switches after arrival', () => {
  const env = createAnimEnv();
  env.load('public/js/renderers/chess.js');
  const renderer = env.window.gameRenderers.get('chess');
  const container = env.makeEl('div');
  renderer.init(container);

  const canvas = env.byId.get('chessCanvas');
  const W = parseFloat(canvas.style.width);
  const cs = (W - 16) / 8;
  const margin = 8 + cs * 0.5;
  const centerOf = (r, c) => ({ x: margin + c * cs, y: margin + r * cs });
  const pieceCenters = (dPrefix) => env.drawnPaths
    .filter((p) => p.d.startsWith(dPrefix))
    .map((p) => ({ cx: p.tx + 50 * p.sx, cy: p.ty + 50 * p.sy, scale: p.sx / (cs * 0.98 / 100), alpha: p.alpha }));

  // 1. En passant: e2-e4, a7-a6, e4-e5, d7-d5, e5xd6
  const sEp = newGameState(chessGame);
  renderer.render(viewOf(chessGame, sEp, 0), container, 0, null);
  const epSetup = [
    { from: { row: 6, col: 4 }, to: { row: 4, col: 4 } },
    { from: { row: 1, col: 0 }, to: { row: 2, col: 0 } },
    { from: { row: 4, col: 4 }, to: { row: 3, col: 4 } },
    { from: { row: 1, col: 3 }, to: { row: 3, col: 3 } },
  ];
  for (const mv of epSetup) {
    assert.equal(chessGame.handleMove(mv, sEp, sEp.currentPlayer), null);
    renderer.render(viewOf(chessGame, sEp, 0), container, 0, null);
    env.flush();
  }
  assert.equal(chessGame.handleMove({ from: { row: 3, col: 4 }, to: { row: 2, col: 3 } }, sEp, 0), null);
  renderer.render(viewOf(chessGame, sEp, 0), container, 0, null);
  assert.equal(env.raf.length, 1);

  // Mid-slide (+135ms): captured pawn at (3,3) is still intact (alpha 1)
  env.step(135);
  const capPt = centerOf(3, 3);
  const destPt = centerOf(2, 3);
  const pawnsMid = pieceCenters('M50 19');
  assert.ok(pawnsMid.some((p) => Math.abs(p.cx - capPt.x) < 1 && Math.abs(p.cy - capPt.y) < 1 && p.alpha === 1),
    'captured en-passant pawn stays visible while attacker slides');

  // After landing (+180ms -> total 315ms): captured pawn at (3,3) shrinks & fades out; (2,3) has solid white pawn
  env.step(180);
  const pawnsFade = pieceCenters('M50 19');
  const fadingCap = pawnsFade.find((p) => Math.abs(p.cx - capPt.x) < 1 && Math.abs(p.cy - capPt.y) < 1);
  const fadingDest = pawnsFade.find((p) => Math.abs(p.cx - destPt.x) < 1 && Math.abs(p.cy - destPt.y) < 1 && p.alpha < 1);
  assert.ok(fadingCap && fadingCap.alpha < 1 && fadingCap.scale < 1, 'en passant fades out at captured square (3,3)');
  assert.ok(!fadingDest, 'destination square (2,3) does not fade out');
  env.flush();
  assert.equal(env.raf.length, 0);

  // 2. Castling: e2-e4, e7-e5, g1-f3, b8-c6, f1-c4, a7-a6, O-O
  const c2 = env.makeEl('div');
  renderer.init(c2);
  const sCastle = newGameState(chessGame);
  renderer.render(viewOf(chessGame, sCastle, 0), c2, 0, null);
  const castleSetup = [
    { from: { row: 6, col: 4 }, to: { row: 4, col: 4 } },
    { from: { row: 1, col: 4 }, to: { row: 3, col: 4 } },
    { from: { row: 7, col: 6 }, to: { row: 5, col: 5 } },
    { from: { row: 0, col: 1 }, to: { row: 2, col: 2 } },
    { from: { row: 7, col: 5 }, to: { row: 4, col: 2 } },
    { from: { row: 1, col: 0 }, to: { row: 2, col: 0 } },
  ];
  for (const mv of castleSetup) {
    assert.equal(chessGame.handleMove(mv, sCastle, sCastle.currentPlayer), null);
    renderer.render(viewOf(chessGame, sCastle, 0), c2, 0, null);
    env.flush();
  }
  assert.equal(chessGame.handleMove({ from: { row: 7, col: 4 }, to: { row: 7, col: 6 } }, sCastle, 0), null);
  renderer.render(viewOf(chessGame, sCastle, 0), c2, 0, null);
  env.step(135);
  const kFromX = centerOf(7, 4).x, kToX = centerOf(7, 6).x;
  const rFromX = centerOf(7, 7).x, rToX = centerOf(7, 5).x;
  const movingKing = pieceCenters('M47 6H53').find((p) => p.cx > kFromX + 2 && p.cx < kToX - 2);
  const movingRook = pieceCenters('M29 17C29').find((p) => p.cx < rFromX - 2 && p.cx > rToX + 2);
  assert.ok(movingKing && movingRook, 'castling slides both king and rook simultaneously');
  env.flush();
  assert.equal(env.raf.length, 0);

  // 3. Promotion: g2-g4, h7-h5, g4xh5, g7-g5, h5xg6, g8-f6, g6-g7, a7-a6, g7-g8=Q
  const c3 = env.makeEl('div');
  renderer.init(c3);
  const sPromo = newGameState(chessGame);
  renderer.render(viewOf(chessGame, sPromo, 0), c3, 0, null);
  const promoSetup = [
    { from: { row: 6, col: 6 }, to: { row: 4, col: 6 } },
    { from: { row: 1, col: 7 }, to: { row: 3, col: 7 } },
    { from: { row: 4, col: 6 }, to: { row: 3, col: 7 } },
    { from: { row: 1, col: 6 }, to: { row: 3, col: 6 } },
    { from: { row: 3, col: 7 }, to: { row: 2, col: 6 } },
    { from: { row: 0, col: 6 }, to: { row: 2, col: 5 } },
    { from: { row: 2, col: 6 }, to: { row: 1, col: 6 } },
    { from: { row: 1, col: 0 }, to: { row: 2, col: 0 } },
  ];
  for (const mv of promoSetup) {
    assert.equal(chessGame.handleMove(mv, sPromo, sPromo.currentPlayer), null);
    renderer.render(viewOf(chessGame, sPromo, 0), c3, 0, null);
    env.flush();
  }
  assert.equal(chessGame.handleMove({ from: { row: 1, col: 6 }, to: { row: 0, col: 6 }, promote: 'q' }, sPromo, 0), null);
  renderer.render(viewOf(chessGame, sPromo, 0), c3, 0, null);
  env.step(135);
  const g7Y = centerOf(1, 6).y, g8Y = centerOf(0, 6).y, gColX = centerOf(0, 6).x;
  const slidingPawn = pieceCenters('M50 19').find((p) => Math.abs(p.cx - gColX) < 1 && p.cy < g7Y - 2 && p.cy > g8Y + 2);
  const earlyQueen = pieceCenters('M33 70C33.5').find((p) => Math.abs(p.cx - gColX) < 1 && Math.abs(p.cy - g8Y) < 1);
  assert.ok(slidingPawn && !earlyQueen, 'promotion slides as a pawn before landing');
  env.flush();
  const landedQueen = pieceCenters('M33 70C33.5').find((p) => Math.abs(p.cx - gColX) < 1 && Math.abs(p.cy - g8Y) < 1);
  assert.ok(landedQueen, 'promoted queen appears after pawn reaches promotion square');
});

test('checkers: multi-jump slides each hop and fades captured pieces on landing', () => {
  const env = createAnimEnv();
  env.load('public/js/renderers/checkers.js');
  const renderer = env.window.gameRenderers.get('checkers');
  const container = env.makeEl('div');
  renderer.init(container);

  const s = newGameState(checkersGame);
  renderer.render(viewOf(checkersGame, s, 0), container, 0, null);
  const setup = [
    { from: { row: 5, col: 0 }, to: { row: 4, col: 1 } },
    { from: { row: 2, col: 7 }, to: { row: 3, col: 6 } },
    { from: { row: 5, col: 6 }, to: { row: 4, col: 7 } },
    { from: { row: 1, col: 6 }, to: { row: 2, col: 7 } },
    { from: { row: 6, col: 5 }, to: { row: 5, col: 6 } },
    { from: { row: 2, col: 1 }, to: { row: 3, col: 2 } },
    { from: { row: 6, col: 1 }, to: { row: 5, col: 0 } },
    { from: { row: 3, col: 2 }, to: { row: 4, col: 3 } },
  ];
  for (const mv of setup) {
    assert.equal(checkersGame.handleMove(mv, s, s.currentPlayer), null);
    renderer.render(viewOf(checkersGame, s, 0), container, 0, null);
    env.flush();
  }

  // Execute a 2-hop capture: (5,2)->(3,4)->(1,6)
  assert.equal(checkersGame.handleMove({ from: { row: 5, col: 2 }, to: { row: 3, col: 4 } }, s, 0), null);
  assert.equal(s.mustCapture, true);
  assert.equal(checkersGame.handleMove({ from: { row: 3, col: 4 }, to: { row: 1, col: 6 } }, s, 0), null);
  assert.equal(s.mustCapture, false);

  renderer.render(viewOf(checkersGame, s, 0), container, 0, null);
  assert.equal(env.raf.length, 1);

  const canvas = env.byId.get('ckCanvas');
  const W = parseFloat(canvas.style.width);
  const cs = (W - 20) / 8;
  const margin = 10 + cs * 0.5;
  const pt = (r, c) => ({ x: margin + c * cs, y: margin + r * cs });

  // During hop 1 (135ms), jumper is between (5,2) and (3,4)
  env.step(135);
  const p52 = pt(5, 2), p34 = pt(3, 4), p16 = pt(1, 6), cap1 = pt(4, 3);
  const hop1Arc = env.drawnArcs.find((a) => a.x > p52.x + 2 && a.x < p34.x - 2 && a.y < p52.y - 2 && a.y > p34.y - cs * 0.5);
  assert.ok(hop1Arc, 'hop 1 slides from (5,2) to (3,4)');

  // After hop 1 lands (total 335ms): cap1 (4,3) fades out and hop 2 slides between (3,4) and (1,6)
  env.step(200);
  const fadingCap1 = env.drawnArcs.find((a) => Math.abs(a.x - cap1.x) < 1 && Math.abs(a.y - cap1.y) < 1 && a.alpha < 1);
  const hop2Arc = env.drawnArcs.find((a) => a.x > p34.x + 2 && a.x < p16.x - 2 && a.y < p34.y - 2 && a.y > p16.y - cs * 0.5);
  assert.ok(fadingCap1, 'first captured piece fades out after hop 1 lands');
  assert.ok(hop2Arc, 'hop 2 slides from (3,4) to (1,6)');

  env.flush();
  assert.equal(env.raf.length, 0, 'multi-jump stops rAF after all hops complete');
});

test('gomoku: last-move pulse runs once after stone lands and does not replay on redraw', () => {
  const env = createAnimEnv();
  env.load('public/js/renderers/gomoku.js');
  const renderer = env.window.gameRenderers.get('gomoku');
  const container = env.makeEl('div');
  renderer.init(container);

  const s = newGameState(gomokuGame);
  renderer.render(viewOf(gomokuGame, s, 0), container, 0, null);
  assert.equal(env.raf.length, 0);

  assert.equal(gomokuGame.handleMove({ row: 7, col: 7 }, s, 0), null);
  renderer.render(viewOf(gomokuGame, s, 0), container, 0, null);
  assert.equal(env.raf.length, 1);

  // Advance past placement (220ms) into pulse window (220..400ms)
  env.step(260);
  const pulseArc = env.drawnArcs.find((a) => /rgba\(218,\s*165,\s*65/.test(a.stroke));
  assert.ok(pulseArc, 'expanding pulse ring renders after placement lands');

  env.flush();
  assert.equal(env.raf.length, 0, 'pulse finishes and stops rAF');
  const postPulseArc = env.drawnArcs.find((a) => /rgba\(218,\s*165,\s*65/.test(a.stroke));
  assert.ok(!postPulseArc, 'pulse does not persist after finishing');

  // Re-rendering the same state does not replay the pulse
  renderer.render(viewOf(gomokuGame, s, 0), container, 0, null);
  assert.equal(env.raf.length, 0);
  assert.ok(!env.drawnArcs.find((a) => /rgba\(218,\s*165,\s*65/.test(a.stroke)));
});
