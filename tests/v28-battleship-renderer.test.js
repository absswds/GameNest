// Renderer tests for battleship: sea cache, top-down ship drawing, no-leak enemy board,
// placing/shooting/sunk/spectator phases, shot animation & reduced motion.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const battleship = require('../games/battleship');

function createMockEnv(opts) {
  let now = 10000;
  let nextTimerId = 1;
  const rafQueue = [];
  const moves = [];
  const announced = [];
  const resizeListeners = [];
  const createdCanvases = [];
  let reducedMotion = !!(opts && opts.reduced);
  let innerWidth = (opts && opts.width) || 900;

  function makeCtx() {
    const calls = [];
    const gradient = { addColorStop(_, colour) { calls.push(colour); } };
    return {
      calls,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
      globalAlpha: 1,
      lineCap: 'round',
      save() { calls.push('save'); },
      restore() { calls.push('restore'); },
      translate() {},
      rotate() {},
      scale() {},
      setTransform() {},
      clearRect() { calls.length = 0; },
      fillRect() {},
      strokeRect() {},
      rect() {},
      clip() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arcTo() {},
      arc() {},
      quadraticCurveTo() {},
      bezierCurveTo() {},
      fill() {},
      stroke() {},
      setLineDash() {},
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return gradient; },
      fillText() {},
      drawImage() { calls.push('drawImage'); },
    };
  }

  function makeEl(tag) {
    const elCtx = tag === 'canvas' ? makeCtx() : null;
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      innerHTML: '',
      style: {},
      width: 0,
      height: 0,
      children: [],
      listeners: {},
      appendChild(child) { this.children.push(child); return child; },
      addEventListener(ev, fn) {
        if (!this.listeners[ev]) this.listeners[ev] = [];
        this.listeners[ev].push(fn);
      },
      dispatch(ev, payload) {
        for (const fn of (this.listeners[ev] || [])) fn(payload || {});
      },
      setPointerCapture() {},
      getContext() { return elCtx; },
      getBoundingClientRect() {
        const w = parseFloat(this.style.width) || innerWidth;
        const h = parseFloat(this.style.height) || 560;
        return { left: 0, top: 0, width: w, height: h };
      },
    };
    if (tag === 'canvas') createdCanvases.push(el);
    return el;
  }

  const document = {
    createElement(tag) { return makeEl(tag); },
    querySelector() { return { clientWidth: innerWidth }; },
  };

  const windowObj = {
    get innerWidth() { return innerWidth; },
    set innerWidth(v) { innerWidth = v; },
    innerHeight: 800,
    devicePixelRatio: 1,
    __ACTIVE_LANG: 'zh',
    gameRenderers: new Map(),
    gamePlayers: [{ index: 0, name: 'Alice' }, { index: 1, name: 'Bob' }],
    _t: (k) => k,
    _tf: (k, ...a) => k + ':' + a.join(','),
    Motion: {
      reduced: () => reducedMotion,
      announce(text) { announced.push(text); },
    },
    addEventListener(ev, fn) {
      if (ev === 'resize') resizeListeners.push(fn);
    },
    removeEventListener(ev, fn) {
      const idx = resizeListeners.indexOf(fn);
      if (idx >= 0) resizeListeners.splice(idx, 1);
    },
    makeGameMove(mv) { moves.push(mv); },
    showToast() {},
  };

  const sandbox = {
    window: windowObj,
    document,
    performance: { now: () => now },
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    JSON,
    Map,
    _t: windowObj._t,
    _tf: windowObj._tf,
    requestAnimationFrame(fn) {
      const id = nextTimerId++;
      rafQueue.push({ id, fn });
      return id;
    },
    cancelAnimationFrame(id) {
      const idx = rafQueue.findIndex((r) => r.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    },
  };

  vm.runInNewContext(require('./util-source'), sandbox);
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'renderers', 'battleship.js'), 'utf8');
  vm.runInNewContext(src, sandbox, { filename: 'public/js/renderers/battleship.js' });

  const container = makeEl('div');
  const renderer = windowObj.gameRenderers.get('battleship');
  assert.ok(renderer, 'battleship renderer registered');
  renderer.init(container);
  const mainCanvas = container.children[0];
  assert.ok(mainCanvas, 'main canvas appended');

  return {
    windowObj,
    renderer,
    container,
    mainCanvas,
    createdCanvases,
    moves,
    announced,
    rafQueue,
    setWidth(w) { innerWidth = w; },
    setReduced(v) { reducedMotion = !!v; },
    triggerResize() { for (const fn of resizeListeners.slice()) fn(); },
    stepRaf(dt) {
      now += dt;
      const batch = rafQueue.splice(0, rafQueue.length);
      for (const item of batch) item.fn(now);
    },
  };
}

function makeFullPlacedState() {
  const s = battleship.createState();
  const sizes = s.shipSizes;
  for (let i = 0; i < sizes.length; i++) {
    // Player 0: mix horizontal and vertical placements
    if (i < 3) {
      assert.equal(battleship.handleMove({ r: i * 2, c: 0, orientation: 'h', size: sizes[i] }, s, 0), null);
    } else {
      assert.equal(battleship.handleMove({ r: 6, c: i, orientation: 'v', size: sizes[i] }, s, 0), null);
    }
    assert.equal(battleship.handleMove({ r: i, c: 0, orientation: 'h', size: sizes[i] }, s, 1), null);
  }
  return s;
}

test('battleship renderer: placing phase renders without throwing across phone/landscape/desktop', () => {
  for (const width of [375, 812, 1280]) {
    const env = createMockEnv({ width });
    const s = battleship.createState();
    battleship.handleMove({ r: 0, c: 0, orientation: 'h', size: 5 }, s, 0);
    const view = battleship.playerView(s, 0);

    env.windowObj._bsDrawShipCount = 0;
    assert.doesNotThrow(() => env.renderer.render(view, env.container, 0, null));
    // 1 placed ship on myBoard + 1 next ship in tray
    assert.equal(env.windowObj._bsDrawShipCount, 2, 'draws placed ship and tray ship at width ' + width);

    // Resize should also redraw cleanly
    env.setWidth(width === 375 ? 812 : 375);
    assert.doesNotThrow(() => env.triggerResize());
  }
});

test('battleship renderer: shooting phase never draws unrevealed enemy ships', () => {
  const env = createMockEnv({ width: 900 });
  const s = makeFullPlacedState();
  // Fire a hit (not sunk) and a miss
  assert.equal(battleship.handleMove({ r: 0, c: 0 }, s, 0), null); // hits P1 carrier (unsunk)
  assert.equal(battleship.handleMove({ r: 9, c: 9 }, s, 1), null); // misses P0

  const view = battleship.playerView(s, 0);
  env.windowObj._bsDrawShipCount = 0;
  env.windowObj._bsEnemyDrawShipCount = 0;

  assert.doesNotThrow(() => env.renderer.render(view, env.container, 0, null));
  assert.equal(env.windowObj._bsDrawShipCount, 5, 'draws only my 5 ships');
  assert.equal(env.windowObj._bsEnemyDrawShipCount, 0, 'never draws unrevealed enemy ships');
});

test('battleship renderer: sunk enemy ships (cruiser + submarine) and over phase render cleanly', () => {
  const env = createMockEnv({ width: 375 }); // also covers compact phone layout
  const s = makeFullPlacedState();
  // Sink P1's cruiser (row 2, c=0..2) and submarine (row 3, c=0..2)
  for (let c = 0; c < 3; c++) {
    s.currentPlayer = 0;
    assert.equal(battleship.handleMove({ r: 2, c }, s, 0), null);
  }
  for (let c = 0; c < 3; c++) {
    s.currentPlayer = 0;
    assert.equal(battleship.handleMove({ r: 3, c }, s, 0), null);
  }

  const view = battleship.playerView(s, 0);
  env.windowObj._bsDrawShipCount = 0;
  env.windowObj._bsEnemyDrawShipCount = 0;
  assert.doesNotThrow(() => env.renderer.render(view, env.container, 0, null));
  assert.equal(env.windowObj._bsEnemyDrawShipCount, 2, 'draws the 2 sunk enemy ships');
  assert.equal(env.windowObj._bsDrawShipCount, 7, 'draws 5 own ships + 2 sunk enemy ships');

  // Game over state
  s.phase = 'over';
  s.winner = 0;
  const overView = battleship.playerView(s, 0);
  assert.doesNotThrow(() => env.renderer.render(overView, env.container, 0, 0));
});

test('battleship renderer: spectator view renders without throwing and leaks zero unrevealed ships', () => {
  const env = createMockEnv({ width: 900 });
  const s = makeFullPlacedState();
  // One hit (not sunk) + one miss
  assert.equal(battleship.handleMove({ r: 0, c: 0 }, s, 0), null);
  assert.equal(battleship.handleMove({ r: 9, c: 9 }, s, 1), null);

  const specView = battleship.playerView(s, -1);
  env.windowObj._bsDrawShipCount = 0;
  env.windowObj._bsEnemyDrawShipCount = 0;
  assert.doesNotThrow(() => env.renderer.render(specView, env.container, -1, null));
  assert.equal(env.windowObj._bsDrawShipCount, 0, 'spectator sees 0 ships when none are sunk');

  // Sink one ship (destroyer at row 4, c=0..1) -> spectator sees only that 1 sunk ship
  s.currentPlayer = 0;
  assert.equal(battleship.handleMove({ r: 4, c: 0 }, s, 0), null);
  s.currentPlayer = 0;
  assert.equal(battleship.handleMove({ r: 4, c: 1 }, s, 0), null);
  const specView2 = battleship.playerView(s, -1);
  env.windowObj._bsDrawShipCount = 0;
  assert.doesNotThrow(() => env.renderer.render(specView2, env.container, -1, null));
  assert.equal(env.windowObj._bsDrawShipCount, 1, 'spectator sees only the 1 sunk ship');
});

test('battleship renderer: shot animation finishes within 700ms, stops rAF, and honors Motion.reduced()', () => {
  const env = createMockEnv({ width: 900, reduced: false });
  const s = makeFullPlacedState();
  const v0 = battleship.playerView(s, 0);
  env.renderer.render(v0, env.container, 0, null);

  // Opponent shoots my board -> triggers incoming shot animation
  assert.equal(battleship.handleMove({ r: 0, c: 0 }, s, 0), null); // P0 shoots
  assert.equal(battleship.handleMove({ r: 9, c: 9 }, s, 1), null); // P1 shoots miss at (9,9)
  const v1 = battleship.playerView(s, 0);
  env.renderer.render(v1, env.container, 0, null);
  assert.ok(env.rafQueue.length > 0, 'animation schedules rAF');

  // Advance frames up to 700ms total; loop must terminate cleanly
  for (let i = 0; i < 6 && env.rafQueue.length > 0; i++) {
    env.stepRaf(150);
  }
  assert.equal(env.rafQueue.length, 0, 'rAF loop stops when shot animation completes <= 700ms');

  // Reduced motion: simple fade-in finishes quickly and stops rAF
  env.setReduced(true);
  s.currentPlayer = 0;
  assert.equal(battleship.handleMove({ r: 1, c: 0 }, s, 0), null);
  assert.equal(battleship.handleMove({ r: 0, c: 0 }, s, 1), null); // P1 hits P0 at (0,0)
  const v2 = battleship.playerView(s, 0);
  env.renderer.render(v2, env.container, 0, null);
  assert.ok(env.rafQueue.length > 0, 'reduced motion runs brief fade-in');
  env.stepRaf(120);
  env.stepRaf(150);
  assert.equal(env.rafQueue.length, 0, 'reduced motion fade-in finishes cleanly');
});

test('battleship renderer: offscreen sea background cache is reused across renders', () => {
  const env = createMockEnv({ width: 900 });
  const s = makeFullPlacedState();
  const view = battleship.playerView(s, 0);
  env.renderer.render(view, env.container, 0, null);
  const countAfterFirst = env.createdCanvases.length;
  // 1 main canvas + 2 offscreen sea caches (myBoard + enemyBoard)
  assert.equal(countAfterFirst, 3);

  env.renderer.render(view, env.container, 0, null);
  assert.equal(env.createdCanvases.length, countAfterFirst, 'subsequent renders reuse cached offscreen canvases');
});

test('battleship renderer: the shell waits for the server before it bursts or splashes', () => {
  const env = createMockEnv({ width: 900 });
  const s = makeFullPlacedState();
  env.renderer.render(battleship.playerView(s, 0), env.container, 0, null);
  const flash = () => env.mainCanvas.getContext('2d').calls.some((c) => c.startsWith('rgba(255, 250, 225'));

  // Fire at (9,9) of the enemy grid, which is open water
  const cs = 38, W = parseFloat(env.mainCanvas.style.width);
  const size = Math.max(18, Math.min(Math.floor((W - 64 - 40) / 20), cs));
  const at = { clientX: 32 + size * 10 + 40 + 9.5 * size, clientY: 76 + 9.5 * size };
  env.mainCanvas.dispatch('click', at);
  assert.deepEqual(JSON.parse(JSON.stringify(env.moves)), [{ r: 9, c: 9 }]);
  for (let i = 0; i < 8; i++) {
    env.stepRaf(100);
    assert.equal(flash(), false, 'no explosion is shown while the result is unknown');
  }
  assert.equal(battleship.handleMove({ r: 9, c: 9 }, s, 0), null);
  env.renderer.render(battleship.playerView(s, 0), env.container, 0, null);
  for (let i = 0; i < 12 && env.rafQueue.length; i++) {
    env.stepRaf(80);
    assert.equal(flash(), false, 'a miss never flashes');
  }
  assert.equal(env.rafQueue.length, 0);
});

// ---- Captain skills (room option bsSkills) ----

function skillsBattle(captain) {
  const s = battleship.createState();
  s._options = { bsSkills: true };
  battleship.initGame(s, 2);
  for (const seat of [0, 1]) {
    s.shipSizes.forEach((size, i) => assert.equal(battleship.handleMove({ r: i, c: 0, orientation: 'h', size }, s, seat), null));
    assert.equal(battleship.handleMove({ type: 'captain', captain }, s, seat), null);
  }
  assert.equal(s.phase, 'shooting');
  return s;
}

// Tap a button of the skill panel, the way its delegated click handler sees it
function tapSkill(env, act, val) {
  const panel = env.container.children[1];
  const attrs = { 'data-bss-act': act, 'data-bss-val': String(val) };
  panel.dispatch('click', { target: { getAttribute: (k) => attrs[k], parentNode: panel } });
}

test('battleship renderer: the ultimate button casts or arms the ultimate of every captain', () => {
  const cast = (captain) => {
    const env = createMockEnv({ width: 900 });
    const s = skillsBattle(captain);
    s.energy[0] = 6;
    env.renderer.render(battleship.playerView(s, 0), env.container, 0, null);
    tapSkill(env, 'skill', 'ult');
    return env;
  };
  const sent = (env) => JSON.parse(JSON.stringify(env.moves));
  assert.deepEqual(sent(cast('air')), [{ type: 'skill', skill: 'air' }]);
  assert.deepEqual(sent(cast('scout')), [{ type: 'skill', skill: 'scout' }]);
  const shield = cast('shield');
  assert.match(shield.container.children[1].innerHTML, /data-bss-act="shieldShip"/, 'the ships to protect are offered');
  tapSkill(shield, 'shieldShip', 2);
  assert.deepEqual(sent(shield), [{ type: 'skill', skill: 'shield', shipId: 2 }]);
  assert.match(cast('torpedo').container.children[1].innerHTML, /is-active" data-bss-act="skill" data-bss-val="ult"/);
});

test('battleship renderer: a sunk ship is announced once, also when a sonar follows or a bomb sank it', () => {
  const env = createMockEnv({ width: 900 });
  const s = skillsBattle('air');
  const go = (move, seat) => {
    assert.equal(battleship.handleMove(move, s, seat), null);
    env.renderer.render(battleship.playerView(s, 0), env.container, 0, null);
  };
  const count = (key) => env.announced.filter((t) => t.startsWith(key)).length;
  env.renderer.render(battleship.playerView(s, 0), env.container, 0, null);
  go({ r: 9, c: 9 }, 0);
  go({ r: 4, c: 0 }, 1);
  go({ r: 9, c: 8 }, 0);
  go({ r: 4, c: 1 }, 1); // my destroyer goes down
  assert.equal(count('bs_ann_sunk_yours'), 1);
  s.energy = [8, 8];
  go({ type: 'skill', skill: 'sonar', r: 5, c: 5 }, 0);
  go({ type: 'skill', skill: 'sonar', r: 5, c: 5 }, 1);
  assert.equal(count('bs_ann_sunk_yours'), 1, 'no shot was fired, so nothing sank again');

  // The bomb's first two cells sink the destroyer, its last cell is a miss
  go({ r: 4, c: 0 }, 0);
  go({ r: 9, c: 9 }, 1);
  go({ type: 'skill', skill: 'bomb', r: 4, c: 1 }, 0);
  assert.equal(s.lastShotResult.result, 'miss');
  assert.equal(count('bs_ann_sank'), 0, 'the sinking shot is still in the air');
  for (let i = 0; i < 40 && env.rafQueue.length; i++) env.stepRaf(100);
  assert.equal(count('bs_ann_sank'), 1);
});

const hitMarkers = (env) => env.mainCanvas.getContext('2d').calls.filter((c) => c.startsWith('rgba(255, 110, 40')).length;

test('battleship renderer: the shots of a skill land one after another, on either board', () => {
  for (const shooter of [0, 1]) {
    const env = createMockEnv({ width: 900 });
    const s = skillsBattle('air');
    s.currentPlayer = shooter;
    s.energy = [8, 8];
    env.renderer.render(battleship.playerView(s, 0), env.container, 0, null);
    assert.equal(battleship.handleMove({ type: 'skill', skill: 'bomb', r: 1, c: 1 }, s, shooter), null);
    assert.deepEqual(s.lastSkill.shots.map((x) => x.result), Array(5).fill('hit'));
    env.renderer.render(battleship.playerView(s, 0), env.container, 0, null);
    let idle = false;
    env.renderer.whenIdle(() => { idle = true; });
    const seen = [];
    for (let i = 0; i < 60 && env.rafQueue.length; i++) {
      env.stepRaf(50);
      const n = hitMarkers(env);
      if (n !== seen[seen.length - 1]) seen.push(n);
      if (n < 5) assert.equal(idle, false, 'the result page waits');
    }
    assert.deepEqual(seen, [0, 1, 2, 3, 4, 5], 'seat ' + shooter);
    assert.equal(idle, true);
  }
});

test('battleship renderer: a shot that arrives during my skill waits for it and both are shown in the end', () => {
  const env = createMockEnv({ width: 900 });
  const s = skillsBattle('air');
  s.energy = [8, 8];
  const show = () => env.renderer.render(battleship.playerView(s, 0), env.container, 0, null);
  show();
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'bomb', r: 1, c: 1 }, s, 0), null);
  show();
  env.stepRaf(50);
  assert.equal(battleship.handleMove({ r: 0, c: 0 }, s, 1), null);
  show();
  env.stepRaf(50);
  assert.equal(hitMarkers(env), 0, 'neither the bomb nor the answer is shown early');
  for (let i = 0; i < 80 && env.rafQueue.length; i++) env.stepRaf(50);
  assert.equal(hitMarkers(env), 6);
});
