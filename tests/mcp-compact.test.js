'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compactState } = require('../mcp/compact');

test('compactState trims long histories without mutating input', () => {
  const hist = Array.from({ length: 15 }, (_, i) => ({ n: i }));
  const input = { moveHistory: hist, legalMoves: [{ from: 0, to: 1 }], currentPlayer: 0 };
  const before = structuredClone(input);
  const out = compactState('chess', input);
  assert.deepStrictEqual(input, before);
  assert.strictEqual(out.moveHistory.length, 10);
  assert.strictEqual(out.moveHistory[0].n, 5);
  assert.strictEqual(out.moveHistoryTotal, 15);
  assert.deepStrictEqual(out.legalMoves, [{ from: 0, to: 1 }]);
});

test('compactState keeps all unanswered turtlesoup questions plus last 10 entries', () => {
  const feed = [];
  for (let i = 0; i < 15; i++) {
    feed.push({ id: i + 1, kind: 'q', p: 1, text: 'q' + i, a: i === 1 ? null : 'yes' });
  }
  const input = { phase: 'ask', feed };
  const before = structuredClone(input);
  const out = compactState('turtlesoup', input);
  assert.deepStrictEqual(input, before);
  assert.strictEqual(out.feedTotal, 15);
  assert.strictEqual(out.feed.length, 11);
  assert.strictEqual(out.feed[0].id, 2);
  assert.strictEqual(out.feed[1].id, 6);
  assert.strictEqual(out.feed[10].id, 15);
});

test('compactState strips animation frames, strokes, undoStack, board duplicate, and finished sheeptile levels', () => {
  const pool = { lastShot: { seq: 3, foul: null, frames: [[1, 2], [3, 4]] } };
  const poolOut = compactState('pool', pool);
  assert.strictEqual(poolOut.lastShot.frames, undefined);
  assert.strictEqual(poolOut.lastShot.seq, 3);
  assert.strictEqual(pool.lastShot.frames.length, 2);

  const golf = { lastShot: { seq: 1, frames: [[0, 0]], others: [{ seat: 1, frames: [[5, 5]], result: 'stop' }] } };
  const golfOut = compactState('minigolf', golf);
  assert.strictEqual(golfOut.lastShot.frames, undefined);
  assert.strictEqual(golfOut.lastShot.others[0].frames, undefined);
  assert.strictEqual(golfOut.lastShot.others[0].result, 'stop');
  assert.strictEqual(golf.lastShot.others[0].frames.length, 1);

  const dg = {
    mode: 'whisper',
    strokes: [{ pts: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }],
    myTask: { canDraw: true, strokes: [{}, {}] },
    chain: [{ type: 'draw', content: [{}, {}, {}] }, { type: 'guess', content: 'cat' }],
  };
  const dgOut = compactState('drawguess', dg);
  assert.strictEqual(dgOut.strokes, undefined);
  assert.strictEqual(dgOut.strokeCount, 1);
  assert.strictEqual(dgOut.myTask.strokes, undefined);
  assert.strictEqual(dgOut.myTask.strokeCount, 2);
  assert.deepStrictEqual(dgOut.chain[0].content, { strokeCount: 3 });
  assert.strictEqual(dgOut.chain[1].content, 'cat');
  assert.strictEqual(dg.myTask.strokes.length, 2);

  const rk = { undoStack: [{ a: 1 }, { a: 2 }, { a: 3 }], table: [] };
  const rkOut = compactState('rummikub', rk);
  assert.strictEqual(rkOut.undoStack, undefined);
  assert.strictEqual(rkOut.undoStackLength, 3);
  assert.strictEqual(rk.undoStack.length, 3);

  const ddz = { board: { hands: [] }, hands: [[], [], []] };
  const ddzOut = compactState('doudizhu', ddz);
  assert.strictEqual('board' in ddzOut, false);
  assert.strictEqual('board' in ddz, true);

  const st = {
    levelTileIds: { 1: [0], 2: [1] },
    players: [{ level: 2, eliminated: false }, { level: 1, eliminated: true }],
    layout: [
      { id: 0, x: 0, y: 0, z: 0, level: 1, faceDown: false },
      { id: 1, x: 1, y: 1, z: 0, level: 2, faceDown: false },
      { id: 2, x: 2, y: 2, z: 1, level: 2, faceDown: true },
    ],
  };
  const stOut = compactState('sheeptile', st);
  assert.strictEqual('levelTileIds' in stOut, false);
  assert.strictEqual(stOut.layout.length, 2);
  assert.strictEqual('faceDown' in stOut.layout[0], false);
  assert.strictEqual(stOut.layout[1].faceDown, true);
  assert.strictEqual(st.layout[0].faceDown, false);
});

test('uno: a face-down deck becomes a count and the discard pile is cut to its top', () => {
  const view = { deck: Array(80).fill(null), discard: Array.from({ length: 30 }, (_, i) => ({ id: i })) };
  const out = compactState('uno', view);
  assert.strictEqual(out.deck, undefined);
  assert.strictEqual(out.deckCount, 80);
  assert.strictEqual(out.discard.length, 10);
  assert.strictEqual(out.discard[0].id, 0); // the top card stays
  assert.strictEqual(out.discardTotal, 30);
});
