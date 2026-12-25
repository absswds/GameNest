'use strict';
// v3.1: Jungle Chess and Wall Race rules, bots and picture steps
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const jungle = require('../games/jungle');
const wall = require('../games/wallrace');
const J = require('../games/lib/jungle-core');
const W = require('../public/js/wallrace-core');

function jg(pieces, turn = 0) {
  const s = jungle.createState();
  jungle.initGame(s);
  s.board = new Array(63).fill(0);
  for (const [r, c, p] of pieces) s.board[J.at(r, c)] = p;
  s.currentPlayer = turn;
  return s;
}
const go = (s, f, t, seat = s.currentPlayer) => jungle.handleMove({ from: J.at(...f), to: J.at(...t) }, s, seat);

test('jungle: the opening has eight different animals a side, point-symmetric', () => {
  const s = jungle.createState(); jungle.initGame(s);
  for (const sign of [1, -1]) assert.deepEqual(s.board.filter((p) => p * sign > 0).map(Math.abs).sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
  for (let i = 0; i < 63; i++) assert.equal(s.board[i] + s.board[62 - i], 0);
});

test('jungle: big takes small, equals trade, the rat takes the elephant and not the other way round', () => {
  const far = [[8, 0, 2], [0, 0, -2]];
  assert.equal(go(jg([[6, 0, 5], [6, 1, -4], ...far]), [6, 0], [6, 1]), null);
  assert.equal(go(jg([[6, 0, 4], [6, 1, -4], ...far]), [6, 0], [6, 1]), null);
  assert.equal(go(jg([[6, 0, 3], [6, 1, -4], ...far]), [6, 0], [6, 1]), 'jg_illegal_move');
  assert.equal(go(jg([[6, 0, 1], [6, 1, -8], ...far]), [6, 0], [6, 1]), null);
  assert.equal(go(jg([[6, 0, 8], [6, 1, -1], ...far]), [6, 0], [6, 1]), 'jg_illegal_move');
});

test('jungle: river, leaps, traps and dens', () => {
  const far = [[8, 0, 2], [0, 0, -2]];
  assert.equal(go(jg([[2, 1, 1], ...far]), [2, 1], [3, 1]), null, 'the rat swims');
  assert.equal(go(jg([[2, 1, 5], ...far]), [2, 1], [3, 1]), 'jg_illegal_move', 'the leopard does not');
  assert.equal(go(jg([[2, 1, 7], ...far]), [2, 1], [6, 1]), null, 'the lion leaps down the board');
  assert.equal(go(jg([[4, 0, 6], [4, 3, -5], ...far]), [4, 0], [4, 3]), null, 'the tiger leaps across and captures');
  assert.equal(go(jg([[4, 0, 6], [4, 2, -1], ...far]), [4, 0], [4, 3]), 'jg_illegal_move', 'a rat in the water blocks it');
  assert.equal(go(jg([[3, 1, 1], [2, 1, -8], ...far]), [3, 1], [2, 1]), 'jg_illegal_move', 'no capture out of the water');
  assert.equal(go(jg([[7, 2, 2], [7, 3, -8], ...far]), [7, 2], [7, 3]), null, 'an elephant in our trap falls to a cat');
  assert.equal(go(jg([[7, 3, 2], ...far]), [7, 3], [8, 3]), 'jg_illegal_move', 'not into the own den');
  const s = jg([[1, 3, 2], ...far]);
  assert.equal(go(s, [1, 3], [0, 3]), null);
  assert.deepEqual([s.winner, s.endReason], [0, 'den']);
});

test('jungle: a side with nothing left or no move loses; repetition is a draw', () => {
  let s = jg([[6, 0, 5], [6, 1, -4]]);
  go(s, [6, 0], [6, 1]);
  assert.deepEqual([s.winner, s.endReason], [0, 'captured']);
  s = jg([[8, 0, 8], [0, 0, -8]]);
  for (let k = 0; k < 8 && s.winner === null; k++) {
    const out = k % 4 < 2, seat = k % 2, r = seat ? 0 : 8;
    assert.equal(go(s, [r, out ? 0 : 1], [r, out ? 1 : 0], seat), null);
  }
  assert.equal(s.endReason, null, 'the starting position was placed by hand, so it counts from the first return');
  go(s, [8, 0], [8, 1]);
  assert.deepEqual([s.winner, s.endReason], [-1, 'repeat']);
});

test('jungle: a refused move changes nothing; bad input is refused', () => {
  const s = jungle.createState(); jungle.initGame(s);
  const before = JSON.stringify(s);
  for (const m of [null, {}, { from: 1.5, to: 2 }, { from: -1, to: 0 }, { from: 0, to: 7 }, { from: 62, to: 55 }]) {
    const seat = m && m.from === 62 ? 1 : 0;
    assert.equal(typeof jungle.handleMove(m, s, seat), 'string');
  }
  assert.equal(JSON.stringify(s), before);
  assert.equal(jungle.playerView(jungle.createState(), 0).legalMoves.length, 0, 'view before the game starts');
});

function wr(n = 2) { const s = wall.createState(); wall.initGame(s, n); return s; }

test('wall race: 2, 3 and 4 seats start on different sides with 10, 7 and 5 walls', () => {
  for (const [n, left] of [[2, 10], [3, 7], [4, 5]]) {
    const s = wr(n);
    assert.equal(new Set(s.pawns).size, n);
    assert.equal(new Set(s.goals).size, n);
    assert.deepEqual(s.left, new Array(n).fill(left));
    assert.ok(wall.playerView(s, 0).dist.every((d) => d === 8));
  }
});

test('wall race: walls do not cross, overlap or shut anybody in', () => {
  const s = wr();
  const put = (r, c, d) => wall.handleMove({ type: 'wall', r, c, d }, s, s.currentPlayer);
  assert.equal(put(3, 3, 'h'), null);
  for (const [r, c, d] of [[3, 3, 'h'], [3, 3, 'v'], [3, 4, 'h'], [3, 2, 'h']]) assert.equal(put(r, c, d), 'wr_wall_blocked');
  assert.equal(put(3, 5, 'h'), null, 'end to end is fine');
  assert.equal(put(8, 0, 'h'), 'g_invalid_action');
  // Close the board from side to side: the last gap must stay open
  assert.equal(put(3, 1, 'h'), null);
  assert.equal(put(3, 7, 'h'), null);
  assert.equal(put(3, 0, 'v'), null);
  assert.equal(put(4, 0, 'h'), 'wr_must_leave_path');
  s.left[s.currentPlayer] = 0;
  assert.equal(put(6, 6, 'h'), 'wr_no_walls');
});

test('wall race: a pawn jumps over a neighbour, or goes round it when its back is blocked', () => {
  const s = wr();
  s.pawns = [40, 31];
  assert.ok(wall.playerView(s, 0).legalSteps.includes(22));
  assert.ok(!wall.playerView(s, 0).legalSteps.includes(30));
  s.walls.push({ r: 2, c: 4, d: 'h', by: 1 });
  const steps = wall.playerView(s, 0).legalSteps;
  assert.ok(!steps.includes(22) && steps.includes(30) && steps.includes(32));
  assert.equal(wall.handleMove({ type: 'move', to: 22 }, s, 0), 'wr_illegal_step');
  assert.equal(wall.handleMove({ pass: true }, s, 0), 'g_invalid_action');
});

test('wall race: reaching the own side wins', () => {
  const s = wr();
  s.pawns = [13, 60];
  assert.equal(wall.handleMove({ type: 'move', to: 4 }, s, 0), null);
  assert.equal(s.winner, 0);
});

test('both bots finish games on their own view without a refused move, and leave the state alone', () => {
  for (const [mod, id, sizes] of [[jungle, 'jungle', [2]], [wall, 'wallrace', [2, 3, 4]]]) {
    const botMod = require('../bots/' + id);
    for (const n of sizes) for (const difficulty of ['easy', 'hard']) {
      const s = mod.createState();
      s._options = { difficulty };
      mod.initGame(s, n);
      const bots = Array.from({ length: n }, (_, i) => botMod.createBot(i));
      let k = 0;
      while (s.winner === null && k++ < 60) {
        const seat = s.currentPlayer, view = mod.playerView(s, seat);
        const before = JSON.stringify(view);
        const move = bots[seat].getMove(view);
        assert.equal(JSON.stringify(view), before, id + ' bot changed its view');
        assert.equal(mod.handleMove(move, s, seat), null, id + ' ' + JSON.stringify(move));
      }
    }
  }
});

test('the picture steps of both games are legal positions', () => {
  const win = {}; win.window = win;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/rule-demos.js'), 'utf8'), win);
  // Jungle: only a rat may stand in the river (middle column, both middle rows)
  for (const st of win.RULE_DEMOS.jungle.steps) for (const it of st.items) {
    if (it.k === 'xq' && it.x === 50 && (it.y === 40 || it.y === 60)) assert.equal(it.text, '鼠');
  }
  // Wall Race: nobody shares a cell, and between two steps each pawn moves one cell or jumps two
  const steps = win.RULE_DEMOS.wallrace.steps;
  for (let i = 0; i < steps.length; i++) {
    const at = (id, k) => steps[k].items.find((x) => x.id === id);
    assert.ok(at('me', i).x !== at('op', i).x || at('me', i).y !== at('op', i).y);
    if (i) for (const id of ['me', 'op']) {
      const d = Math.abs(at(id, i).x - at(id, i - 1).x) / 12 + Math.abs(at(id, i).y - at(id, i - 1).y) / 20;
      assert.ok(d === 0 || d === 1 || (d === 2 && i === steps.length - 1), `${id} moves ${d} cells into step ${i + 1}`);
    }
  }
  assert.ok(W.validWall({ r: 1, c: 2, d: 'h' }));
});
