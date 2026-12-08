const test = require('node:test');
const assert = require('node:assert/strict');
const uno = require('../games/uno');
const unoBot = require('../bots/uno');

function card(color, value, suffix = 'a') {
  return { color, value, id: `${color}-${value}-${suffix}` };
}

function makeState(n, options) {
  const s = uno.createState();
  s._options = options || {};
  uno.initGame(s, n);
  return s;
}

test('unoStack on (default) still allows stacking +2 on drawStack', () => {
  const s = makeState(2); // unoStack undefined => default ON
  s.hands = [
    [card('red', '+2'), card('blue', '3')],
    [card('green', '+2'), card('yellow', '5')],
  ];
  s.discard = [card('red', '1')];
  s.currentColor = 'red';
  s.currentPlayer = 0;

  assert.equal(uno.handleMove({ cardId: 'red-+2-a' }, s, 0), null);
  assert.equal(s.drawStack, 2);
  assert.equal(s.currentPlayer, 1);

  assert.equal(uno.handleMove({ cardId: 'green-+2-a' }, s, 1), null);
  assert.equal(s.drawStack, 4);
  assert.equal(s.currentPlayer, 0);
});

test('unoStack off refuses playing +2 on a pending stack and allows drawing it', () => {
  const s = makeState(2, { unoStack: false });
  s.hands = [
    [card('red', '+2'), card('blue', '3')],
    [card('green', '+2'), card('yellow', '5')],
  ];
  s.discard = [card('red', '1')];
  s.currentColor = 'red';
  s.currentPlayer = 0;

  assert.equal(uno.handleMove({ cardId: 'red-+2-a' }, s, 0), null);
  assert.equal(s.drawStack, 2);
  assert.equal(s.currentPlayer, 1);

  assert.equal(uno.handleMove({ cardId: 'green-+2-a' }, s, 1), 'uno_must_draw_or_play');
  assert.equal(s.drawStack, 2);
  assert.equal(s.hands[1].length, 2);

  // Drawing clears the stack and draws 2 cards
  assert.equal(uno.handleMove({}, s, 1), null);
  assert.equal(s.drawStack, 0);
  assert.equal(s.hands[1].length, 4);
  assert.equal(s.currentPlayer, 0);
});

test('unoSevenZero: playing 7 swaps hands with chosen player and rejects missing/self target', () => {
  const s = makeState(3, { unoSevenZero: true });
  const h0Rest = [card('blue', '4'), card('green', '9')];
  const h1 = [card('yellow', '2')];
  const h2 = [card('red', '8'), card('blue', '6'), card('green', '1')];
  s.hands = [
    [card('red', '7'), ...h0Rest],
    h1.slice(),
    h2.slice(),
  ];
  s.discard = [card('red', '3')];
  s.currentColor = 'red';
  s.currentPlayer = 0;
  s.unoCalled = [true, true, true];

  // Missing or invalid swapWith rejected without mutating state
  assert.equal(uno.handleMove({ cardId: 'red-7-a' }, s, 0), 'uno_need_swap_target');
  assert.equal(uno.handleMove({ cardId: 'red-7-a', swapWith: 0 }, s, 0), 'uno_need_swap_target');
  assert.equal(uno.handleMove({ cardId: 'red-7-a', swapWith: 5 }, s, 0), 'uno_need_swap_target');
  assert.equal(s.hands[0].length, 3);

  // Swap with player 1 (who held 1 card)
  assert.equal(uno.handleMove({ cardId: 'red-7-a', swapWith: 1 }, s, 0), null);
  assert.deepEqual(s.hands[0], h1);
  assert.deepEqual(s.hands[1], h0Rest);
  assert.deepEqual(s.hands[2], h2);
  assert.equal(s.unoCalled[0], true, 'player receiving 1 card via swap gets unoCalled = true');
  assert.equal(s.unoCalled[1], true);
  assert.deepEqual(s.lastSwap, { type: 'seven', by: 0, with: 1 });

  // Next move clears lastSwap
  assert.equal(uno.handleMove({}, s, 1), null);
  assert.equal(s.lastSwap, null);
});

test('unoSevenZero: playing 0 rotates all hands in current direction (both directions)', () => {
  // Direction = 1
  const s1 = makeState(3, { unoSevenZero: true });
  const a0 = [card('blue', '4')];
  const a1 = [card('yellow', '2'), card('green', '3')];
  const a2 = [card('red', '8'), card('blue', '6'), card('green', '1')];
  s1.hands = [
    [card('red', '0'), ...a0],
    a1.slice(),
    a2.slice(),
  ];
  s1.discard = [card('red', '5')];
  s1.currentColor = 'red';
  s1.currentPlayer = 0;
  s1.direction = 1;

  assert.equal(uno.handleMove({ cardId: 'red-0-a' }, s1, 0), null);
  assert.deepEqual(s1.hands[1], a0);
  assert.deepEqual(s1.hands[2], a1);
  assert.deepEqual(s1.hands[0], a2);
  assert.equal(s1.unoCalled[1], true, 'player who rotated into 1 card gets unoCalled = true');
  assert.deepEqual(s1.lastSwap, { type: 'zero', by: 0 });

  // Direction = -1
  const s2 = makeState(3, { unoSevenZero: true });
  s2.hands = [
    [card('red', '0'), ...a0],
    a1.slice(),
    a2.slice(),
  ];
  s2.discard = [card('red', '5')];
  s2.currentColor = 'red';
  s2.currentPlayer = 0;
  s2.direction = -1;

  assert.equal(uno.handleMove({ cardId: 'red-0-a' }, s2, 0), null);
  assert.deepEqual(s2.hands[2], a0);
  assert.deepEqual(s2.hands[0], a1);
  assert.deepEqual(s2.hands[1], a2);
});

test('unoSevenZero: last-card 7 wins without swapping', () => {
  const s = makeState(2, { unoSevenZero: true });
  const h1 = [card('yellow', '2'), card('blue', '9')];
  s.hands = [
    [card('red', '7')],
    h1.slice(),
  ];
  s.discard = [card('red', '5')];
  s.currentColor = 'red';
  s.currentPlayer = 0;
  s.unoCalled = [true, true];

  assert.equal(uno.handleMove({ cardId: 'red-7-a' }, s, 0), null);
  assert.equal(s.winner, 0);
  assert.equal(s.hands[0].length, 0);
  assert.deepEqual(s.hands[1], h1);
  assert.equal(s.lastSwap, null);
});

test('playerView after a 7 swap shows each player their own new hand and masks others', () => {
  const s = makeState(3, { unoSevenZero: true });
  const h0New = [card('yellow', '2')];
  const h1New = [card('blue', '4'), card('green', '9')];
  const h2Keep = [card('red', '8'), card('blue', '6')];
  s.hands = [
    [card('red', '7'), ...h1New],
    h0New.slice(),
    h2Keep.slice(),
  ];
  s.discard = [card('red', '5')];
  s.currentColor = 'red';
  s.currentPlayer = 0;

  assert.equal(uno.handleMove({ cardId: 'red-7-a', swapWith: 1 }, s, 0), null);

  const v0 = uno.playerView(s, 0);
  assert.deepEqual(v0.hands[0], h0New);
  assert.equal(v0.hands[1].length, h1New.length);
  assert.ok(v0.hands[1].every((c) => c === null));
  assert.ok(v0.hands[2].every((c) => c === null));

  const v1 = uno.playerView(s, 1);
  assert.deepEqual(v1.hands[1], h1New);
  assert.equal(v1.hands[0].length, h0New.length);
  assert.ok(v1.hands[0].every((c) => c === null));
  assert.ok(v1.hands[2].every((c) => c === null));
});

test('uno bot picks opponent with fewest cards for swapWith and does not stack when unoStack is off', () => {
  const bot = unoBot.createBot(0);
  const state7 = {
    hands: [
      [card('red', '7'), card('green', '4')],
      [card('blue', '1'), card('blue', '2'), card('blue', '3')],
      [card('yellow', '9')], // fewest cards (1)
    ],
    discard: [card('red', '5')],
    currentColor: 'red',
    currentPlayer: 0,
    direction: 1,
    drawStack: 0,
    unoCalled: [true, true, true],
    _options: { difficulty: 'hard', unoSevenZero: true },
  };
  const move7 = bot.getMove(state7);
  assert.equal(move7.cardId, 'red-7-a');
  assert.equal(move7.swapWith, 2);

  const stateStackOff = {
    hands: [
      [card('red', '+2'), card('green', '4')],
      [card('blue', '1'), card('blue', '2')],
    ],
    discard: [card('red', '+2', 'b')],
    currentColor: 'red',
    currentPlayer: 0,
    direction: 1,
    drawStack: 2,
    unoCalled: [true, true],
    _options: { difficulty: 'hard', unoStack: false },
  };
  assert.deepEqual(bot.getMove(stateStackOff), {});
});
