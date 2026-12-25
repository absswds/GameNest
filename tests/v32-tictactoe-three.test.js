'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ttt = require('../games/tictactoe');
const tttBot = require('../bots/tictactoe');
const matchLib = require('../games/lib/match');

function makeThreeState(optVal = true) {
  const s = ttt.createState();
  s._options = { tttThree: optVal };
  return s;
}

test('tictactoe classic mode is unchanged when tttThree is off', () => {
  for (const opts of [undefined, {}, { tttThree: false }, { tttThree: 'false' }]) {
    const s = ttt.createState();
    if (opts) s._options = opts;
    // Draw sequence:
    // X O X  (0 1 2)
    // X O O  (3 4 5)
    // O X X  (6 7 8)
    const seq = [0, 1, 2, 4, 3, 5, 7, 6, 8];
    seq.forEach((cell, i) => {
      assert.equal(ttt.handleMove({ cell }, s, i % 2), null);
    });
    assert.equal(s.winner, -1);
    assert.equal(s.marks, undefined);
    assert.equal(s.moves, undefined);
    assert.equal(ttt.handleMove({ cell: 0 }, s, 1), 'g_game_over');
  }
});

test('tttThree accepts string true and removes oldest mark before checking win', () => {
  const s = makeThreeState('true');
  // P0 places 0, 1, 6; P1 places 3, 4, 7
  const opening = [[0, 0], [1, 3], [0, 1], [1, 4], [0, 6], [1, 7]];
  for (const [p, cell] of opening) {
    assert.equal(ttt.handleMove({ cell }, s, p), null);
  }
  assert.deepEqual(s.marks, [[0, 1, 6], [3, 4, 7]]);
  assert.equal(s.moves, 6);

  // Cannot place on own oldest occupied cell
  const snap = JSON.stringify(s);
  assert.equal(ttt.handleMove({ cell: 0 }, s, 0), 'ttt_position_occupied');
  assert.equal(JSON.stringify(s), snap);

  // Cannot place on opponent occupied cell
  assert.equal(ttt.handleMove({ cell: 3 }, s, 0), 'ttt_position_occupied');

  // Playing 2 removes 0 FIRST, so line [0, 1, 2] does NOT win
  assert.equal(ttt.handleMove({ cell: 2 }, s, 0), null);
  assert.equal(s.winner, null);
  assert.equal(s.board[0], null);
  assert.equal(s.board[2], 0);
  assert.deepEqual(s.marks[0], [1, 6, 2]);
  assert.equal(s.moves, 7);
  assert.equal(s.currentPlayer, 1);
});

test('tttThree wins when 4th mark completes a line with the 2 surviving marks', () => {
  const s = makeThreeState(true);
  // P0 places 6 (oldest), 0, 1; P1 places 3, 4, 8
  const seq = [[0, 6], [1, 3], [0, 0], [1, 4], [0, 1], [1, 8]];
  for (const [p, cell] of seq) {
    assert.equal(ttt.handleMove({ cell }, s, p), null);
  }
  assert.equal(ttt.handleMove({ cell: 2 }, s, 0), null);
  assert.equal(s.board[6], null);
  assert.equal(s.winner, 0);
  assert.deepEqual(s.marks[0], [0, 1, 2]);
  assert.equal(s.moves, 7);
});

test('tttThree draws after 40 marks with no winner', () => {
  const s = makeThreeState(true);
  // Disjoint 4-cycles: no 3-subset forms a winning line
  const c0 = [0, 2, 5, 7];
  const c1 = [1, 3, 6, 8];
  for (let m = 0; m < 40; m++) {
    const p = m % 2;
    const k = Math.floor(m / 2);
    const cell = p === 0 ? c0[k % 4] : c1[k % 4];
    assert.equal(ttt.handleMove({ cell }, s, p), null, 'move ' + m);
    if (m < 39) assert.equal(s.winner, null, 'not over at move ' + (m + 1));
  }
  assert.equal(s.moves, 40);
  assert.equal(s.winner, -1);
  assert.equal(ttt.handleMove({ cell: 4 }, s, 0), 'g_game_over');
});

test('tttThree checks win before 40-move draw', () => {
  const s = makeThreeState(true);
  s.board = [null, 0, 0, 1, null, 0, 1, 1, null];
  s.marks = [[1, 2, 5], [7, 3, 6]];
  s.moves = 39;
  s.currentPlayer = 1;
  // P1 removes 7 and places 0, completing column [0, 3, 6]
  assert.equal(ttt.handleMove({ cell: 0 }, s, 1), null);
  assert.equal(s.moves, 40);
  assert.equal(s.board[7], null);
  assert.equal(s.winner, 1);
});

test('tttThree hard bot takes winning 4th move and ignores vanished mark', () => {
  const bot = tttBot.createBot(0);
  const state = {
    board: [0, 0, null, 1, 0, 1, null, null, 1],
    marks: [[0, 1, 4], [3, 5, 8]],
    moves: 6,
    currentPlayer: 0,
    winner: null,
    _options: { tttThree: true, difficulty: 'hard' },
  };
  const before = JSON.stringify(state);
  const move = bot.getMove(state);
  assert.equal(JSON.stringify(state), before, 'bot must not mutate state');
  // Removing 0 breaks [0,1,2]; playing 7 completes [1,4,7]
  assert.equal(move.cell, 7);
});

test('tttThree hard bot blocks opponent threat on surviving marks', () => {
  const bot = tttBot.createBot(1);
  const state = {
    board: [null, 1, 0, 0, 0, null, 1, null, 1],
    marks: [[2, 3, 4], [6, 1, 8]],
    moves: 6,
    currentPlayer: 1,
    winner: null,
    _options: { tttThree: true, difficulty: 'hard' },
  };
  const before = JSON.stringify(state);
  const move = bot.getMove(state);
  assert.equal(JSON.stringify(state), before, 'bot must not mutate state');
  // Only cell 5 stops P0 from playing 5 to complete [3,4,5]
  assert.equal(move.cell, 5);
});

test('tttThree bot works without state.marks or state.moves', () => {
  const bot = tttBot.createBot(0);
  const state = {
    board: [0, 1, null, null, 0, null, null, null, 1],
    currentPlayer: 0,
    winner: null,
    _options: { tttThree: true, difficulty: 'hard' },
  };
  const before = JSON.stringify(state);
  const move = bot.getMove(state);
  assert.equal(JSON.stringify(state), before);
  assert.ok(Number.isInteger(move.cell) && move.cell >= 0 && move.cell <= 8);
  assert.equal(state.board[move.cell], null);
});

test('tttThree bots finish whole games across all difficulties', () => {
  const pairs = [
    ['hard', 'hard'],
    ['normal', 'normal'],
    ['easy', 'easy'],
    ['hard', 'easy'],
  ];
  for (const [d0, d1] of pairs) {
    for (let g = 0; g < 10; g++) {
      const s = makeThreeState(true);
      const bots = [tttBot.createBot(0), tttBot.createBot(1)];
      const diffs = [d0, d1];
      let steps = 0;
      while (s.winner === null && steps < 45) {
        const turn = s.currentPlayer;
        s._options.difficulty = diffs[turn];
        const snap = JSON.stringify(s);
        const move = bots[turn].getMove(s);
        assert.equal(JSON.stringify(s), snap, 'bot mutated state');
        const err = ttt.handleMove(move, s, turn);
        assert.equal(err, null, `illegal bot move ${JSON.stringify(move)} error=${err}`);
        steps++;
      }
      assert.ok(s.winner === 0 || s.winner === 1 || s.winner === -1, 'game must finish');
      assert.ok(s.moves <= 40);
    }
  }
});

test('tttThree works cleanly with best-of-N match helper', () => {
  const m = matchLib.createMatch(3);
  let swap = false;
  while (!m.over) {
    const s = makeThreeState(true);
    s._options.difficulty = 'hard';
    const b0 = tttBot.createBot(0);
    const b1 = tttBot.createBot(1);
    while (s.winner === null) {
      const p = s.currentPlayer;
      const move = (p === 0 ? b0 : b1).getMove(s);
      assert.equal(ttt.handleMove(move, s, p), null);
    }
    const matchWinner = s.winner < 0 ? -1 : (swap ? 1 - s.winner : s.winner);
    matchLib.recordResult(m, matchWinner);
    swap = !swap;
  }
  assert.equal(m.over, true);
  assert.ok(m.played >= 2 && m.played <= 3);
  assert.ok(m.winner === 0 || m.winner === 1 || m.winner === -1);
});

function makeRendererEnv(reduced = false) {
  const timers = [];
  const styles = {};
  const byId = new Map();

  class FakeEl {
    constructor(tag) {
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.id = '';
      this.className = '';
      this.dataset = {};
      this.hidden = false;
      this.disabled = false;
      this.textContent = '';
      this._innerHTML = '';
      this.children = [];
      this.listeners = {};
      this.classList = {
        add: (c) => {
          const s = new Set(this.className.split(/\s+/).filter(Boolean));
          s.add(c);
          this.className = [...s].join(' ');
        },
        remove: (c) => {
          const s = new Set(this.className.split(/\s+/).filter(Boolean));
          s.delete(c);
          this.className = [...s].join(' ');
        },
        contains: (c) => this.className.split(/\s+/).includes(c),
      };
    }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(html) {
      this._innerHTML = String(html);
      this.children = [];
      if (this._innerHTML.includes('id="tttWrap"')) {
        const wrap = new FakeEl('div'); wrap.id = 'tttWrap'; wrap.className = 'ttt-wrap';
        const info = new FakeEl('div'); info.id = 'tttInfo'; info.className = 'ttt-info'; info.hidden = true;
        const board = new FakeEl('div'); board.id = 'tttBoard'; board.className = 'ttt-grid';
        byId.set('tttWrap', wrap);
        byId.set('tttInfo', info);
        byId.set('tttBoard', board);
        wrap.appendChild(info);
        wrap.appendChild(board);
        this.children.push(wrap);
      }
    }
    appendChild(el) {
      this.children.push(el);
      if (el.id) byId.set(el.id, el);
      return el;
    }
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
    insertAdjacentHTML(_pos, html) { this._innerHTML += String(html); }
    querySelector(sel) {
      if (sel === '.ttt-strike') return this._innerHTML.includes('ttt-strike') ? {} : null;
      const m = /^\[data-cell="(\d+)"\]$/.exec(sel);
      if (m) {
        const board = byId.get('tttBoard');
        return board ? board.children.find((c) => String(c.dataset.cell) === m[1]) || null : null;
      }
      return null;
    }
  }

  const document = {
    createElement: (tag) => new FakeEl(tag),
    getElementById: (id) => byId.get(id) || null,
    querySelectorAll: (sel) => {
      if (sel === '.ttt-cell') {
        const board = byId.get('tttBoard');
        return board ? board.children : [];
      }
      return [];
    },
    querySelector: (sel) => {
      const m = /^\[data-cell="(\d+)"\]$/.exec(sel);
      if (m) {
        const board = byId.get('tttBoard');
        return board ? board.children.find((c) => String(c.dataset.cell) === m[1]) || null : null;
      }
      return null;
    },
  };

  const window = {
    document,
    gameRenderers: new Map(),
    injectStylesOnce: (id, css) => { styles[id] = css; },
    reducedMotion: () => reduced,
    makeGameMove: () => {},
    _t: (k) => k === 'ttt_three_badge' ? '3 marks · %s/40' : k,
  };
  window.window = window;
  window.setTimeout = (fn) => {
    const id = timers.length + 1;
    timers.push({ id, fn, cleared: false });
    return id;
  };
  window.clearTimeout = (id) => {
    const t = timers.find((x) => x.id === id);
    if (t) t.cleared = true;
  };

  const sandbox = { window, document, _t: window._t, setTimeout: window.setTimeout, clearTimeout: window.clearTimeout };
  vm.runInNewContext(require('./util-source'), sandbox);
  // Restore custom reducedMotion mock after util-source defines the default
  window.reducedMotion = () => reduced;
  const rendererPath = path.join(__dirname, '../public/js/renderers/tictactoe.js');
  vm.runInNewContext(fs.readFileSync(rendererPath, 'utf8'), sandbox, { filename: 'tictactoe.js' });

  return {
    renderer: window.gameRenderers.get('tictactoe'),
    container: new FakeEl('div'),
    byId,
    timers,
    styles,
  };
}

test('tictactoe renderer shows vanishing marks, animates removal, and respects reduced motion', () => {
  const env = makeRendererEnv(false);
  env.renderer.init(env.container);
  assert.ok(env.styles['ttt-three-css'], 'injects ttt styles');

  // Classic mode hides info badge
  env.renderer.render({ board: Array(9).fill(null), currentPlayer: 0, winner: null }, env.container, 0, null);
  assert.equal(env.byId.get('tttInfo').hidden, true);

  // tttThree with 3 marks each
  const s1 = {
    board: [0, 0, null, 1, 1, null, 0, 1, null],
    marks: [[0, 1, 6], [3, 4, 7]],
    moves: 6,
    currentPlayer: 0,
    winner: null,
    _options: { tttThree: true },
  };
  env.renderer.render(s1, env.container, 0, null);
  assert.equal(env.byId.get('tttInfo').hidden, false);
  assert.equal(env.byId.get('tttInfo').textContent, '3 marks · 6/40');

  const cells = env.byId.get('tttBoard').children;
  assert.ok(cells[0].classList.contains('ttt-vanish'), 'own oldest mark fades');
  assert.ok(cells[0].classList.contains('ttt-vanish-pulse'), 'own oldest mark pulses on own turn');
  assert.ok(cells[3].classList.contains('ttt-vanish'), 'opponent oldest mark fades');
  assert.equal(cells[3].classList.contains('ttt-vanish-pulse'), false, 'opponent oldest mark does not pulse');

  // P0 plays 2, removing 0
  const s2 = {
    board: [null, 0, 0, 1, 1, null, 0, 1, null],
    marks: [[1, 6, 2], [3, 4, 7]],
    moves: 7,
    currentPlayer: 1,
    winner: null,
    _options: { tttThree: true },
  };
  env.renderer.render(s2, env.container, 0, null);
  assert.ok(cells[0].innerHTML.includes('ttt-ghost'), 'removed cell shows fading ghost');
  assert.equal(cells[0].disabled, false, 'newly vacated cell is not disabled');
  assert.ok(cells[2].classList.contains('ttt-new'), 'newly placed mark animates in');

  // Run ghost cleanup timer
  const activeTimers = env.timers.filter((t) => !t.cleared);
  assert.equal(activeTimers.length, 1);
  activeTimers[0].fn();
  assert.equal(cells[0].innerHTML, '');

  // Re-rendering unchanged state does not trigger another ghost
  env.renderer.render(s2, env.container, 0, null);
  assert.equal(cells[0].innerHTML, '');

  // Reduced motion skips ghost element
  const rmEnv = makeRendererEnv(true);
  rmEnv.renderer.init(rmEnv.container);
  rmEnv.renderer.render(s1, rmEnv.container, 0, null);
  rmEnv.renderer.render(s2, rmEnv.container, 0, null);
  assert.equal(rmEnv.byId.get('tttBoard').children[0].innerHTML, '');
});
