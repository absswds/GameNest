'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const uno = require('../games/uno');
const unoBot = require('../bots/uno');

function startMercy(n, extraOpts) {
  const state = uno.createState();
  state._options = Object.assign({ unoMercy: true }, extraOpts || {});
  uno.initGame(state, n);
  return state;
}

test('unoMercy off keeps classic 108-card deck and no mercy cards', () => {
  const state = uno.createState();
  state._options = { unoMercy: false };
  uno.initGame(state, 4);
  const all = state.deck.concat(state.discard, ...state.hands);
  assert.equal(all.length, 108);
  assert.equal(all.some((c) => c.value === 'skipall' || c.value === 'discardall' || c.value === 'roulette' || c.value === '+6' || c.value === '+10'), false);
  assert.equal(all.some((c) => c.value === '+4' && c.color !== 'wild'), false);
});

test('unoMercy on accepts string "true" and builds 144-card deck (288 for 7+)', () => {
  const s4 = startMercy(4, { unoMercy: 'true' });
  const all4 = s4.deck.concat(s4.discard, ...s4.hands);
  assert.equal(all4.length, 144);
  assert.equal(new Set(all4.map((c) => c.id)).size, 144);
  assert.equal(all4.filter((c) => c.value === '+4' && c.color !== 'wild').length, 8);
  assert.equal(all4.filter((c) => c.value === '+4' && c.color === 'wild').length, 4);
  assert.equal(all4.filter((c) => c.value === '+6' && c.color === 'wild').length, 4);
  assert.equal(all4.filter((c) => c.value === '+10' && c.color === 'wild').length, 4);
  assert.equal(all4.filter((c) => c.value === 'skipall').length, 8);
  assert.equal(all4.filter((c) => c.value === 'discardall').length, 8);
  assert.equal(all4.filter((c) => c.value === 'roulette').length, 4);
  assert.equal(all4.filter((c) => c.value === '+2').length, 8);

  const s7 = startMercy(7);
  const all7 = s7.deck.concat(s7.discard, ...s7.hands);
  assert.equal(all7.length, 288);
  assert.equal(new Set(all7.map((c) => c.id)).size, 288);
});

test('unoMercy forces stacking of equal or higher value only (no +4 challenge)', () => {
  const state = startMercy(3, { unoStack: false });
  state.discard = [{ color: 'red', value: '5', id: 'top-r5' }];
  state.currentColor = 'red';
  state.currentPlayer = 0;
  state.hands = [
    [{ color: 'red', value: '+2', id: 'r+2' }, { color: 'blue', value: '9', id: 'b9' }],
    [{ color: 'blue', value: '+4', id: 'b+4' }, { color: 'green', value: '2', id: 'g2' }],
    [{ color: 'yellow', value: '+2', id: 'y+2' }, { color: 'wild', value: '+6', id: 'w+6' }, { color: 'red', value: '1', id: 'r1' }],
  ];

  // Seat 0 plays red +2
  assert.equal(uno.handleMove({ cardId: 'r+2' }, state, 0), null);
  assert.equal(state.drawStack, 2);
  assert.equal(state.drawStackMin, 2);
  assert.equal(state.currentPlayer, 1);

  // Seat 1 stacks coloured +4 (no challenge window in mercy mode)
  assert.equal(uno.handleMove({ cardId: 'b+4' }, state, 1), null);
  assert.equal(state.pendingChallenge, null);
  assert.equal(state.drawStack, 6);
  assert.equal(state.drawStackMin, 4);
  assert.equal(state.currentColor, 'blue');
  assert.equal(state.currentPlayer, 2);

  // Seat 2 cannot stack +2 on top of +4
  assert.equal(uno.handleMove({ cardId: 'y+2' }, state, 2), 'uno_must_draw_or_stack_higher');

  // Seat 2 stacks wild +6
  assert.equal(uno.handleMove({ cardId: 'w+6', chosenColor: 'green' }, state, 2), null);
  assert.equal(state.drawStack, 12);
  assert.equal(state.drawStackMin, 6);
  assert.equal(state.currentColor, 'green');
  assert.equal(state.currentPlayer, 0);

  // Seat 0 has no >=+6 card, draws 12 and loses turn
  const before = state.hands[0].length;
  assert.equal(uno.handleMove({}, state, 0), null);
  assert.equal(state.hands[0].length, before + 12);
  assert.equal(state.drawStack, 0);
  assert.equal(state.drawStackMin, 0);
  assert.equal(state.currentPlayer, 1);
});

test('skipall lets the player act again; discardall discards all same-colour cards', () => {
  const state = startMercy(3);
  state.discard = [{ color: 'blue', value: '3', id: 'top-b3' }];
  state.currentColor = 'blue';
  state.currentPlayer = 0;
  state.hands = [
    [
      { color: 'blue', value: 'skipall', id: 'b-sa' },
      { color: 'blue', value: 'discardall', id: 'b-da' },
      { color: 'blue', value: '7', id: 'b-7' },
      { color: 'wild', value: 'wild', id: 'w-0' },
      { color: 'red', value: '4', id: 'r-4' },
    ],
    [{ color: 'green', value: '1', id: 'g-1' }, { color: 'yellow', value: '2', id: 'y-2' }],
    [{ color: 'red', value: '8', id: 'r-8' }, { color: 'green', value: '5', id: 'g-5' }],
  ];

  assert.equal(uno.handleMove({ cardId: 'b-sa' }, state, 0), null);
  assert.equal(state.currentPlayer, 0);

  // Discard all blue cards (keeps wild and red)
  assert.equal(uno.handleMove({ cardId: 'b-da' }, state, 0), null);
  assert.deepEqual(state.hands[0].map((c) => c.id).sort(), ['r-4', 'w-0']);
  assert.equal(state.discard[0].id, 'b-da');
  assert.equal(state.lastDiscardAll.count, 2);
  assert.equal(state.currentPlayer, 1);

  // Discard all winning when last cards are all the same colour
  state.currentPlayer = 0;
  state.hands[0] = [
    { color: 'red', value: 'discardall', id: 'r-da' },
    { color: 'red', value: '2', id: 'r-2' },
  ];
  state.discard = [{ color: 'red', value: '9', id: 'top-r9' }];
  state.currentColor = 'red';
  state.unoCalled[0] = false;
  assert.equal(uno.handleMove({ cardId: 'r-da' }, state, 0), null);
  assert.equal(state.winner, 0);
  assert.equal(state.endReason, 'empty');
});

test('colour roulette forces next alive player to pick colour, draw until match, and lose turn', () => {
  const state = startMercy(3);
  state.discard = [{ color: 'red', value: '2', id: 'top-r2' }];
  state.currentColor = 'red';
  state.currentPlayer = 0;
  state.hands = [
    [{ color: 'wild', value: 'roulette', id: 'rl-0' }, { color: 'green', value: '1', id: 'g-1' }],
    [{ color: 'blue', value: '3', id: 'b-3' }],
    [{ color: 'yellow', value: '4', id: 'y-4' }],
  ];
  // Put cards on top of deck (pop() takes from the end)
  state.deck = [
    { color: 'red', value: '8', id: 'd-red' },
    { color: 'green', value: '5', id: 'd-green' },
    { color: 'wild', value: 'wild', id: 'd-wild' },
    { color: 'blue', value: '7', id: 'd-blue' },
  ];

  assert.equal(uno.handleMove({ cardId: 'rl-0' }, state, 0), null);
  assert.equal(uno.getCurrentActor(state), 1);
  assert.equal(uno.handleMove({ rouletteColor: 'green' }, state, 0), 'g_not_your_turn');
  assert.equal(uno.handleMove({ rouletteColor: 'purple' }, state, 1), 'uno_invalid_color');

  // Seat 1 picks green: draws blue, wild (does not match green), then green -> stops and loses turn
  assert.equal(uno.handleMove({ rouletteColor: 'green' }, state, 1), null);
  assert.equal(state.hands[1].length, 4);
  assert.equal(state.currentColor, 'green');
  assert.equal(state.pendingRoulette, null);
  assert.equal(state.lastRoulette.drawn, 3);
  assert.equal(state.currentPlayer, 2);
});

test('drawing with no playable card keeps drawing until playable (stays on turn)', () => {
  const state = startMercy(2);
  state.discard = [{ color: 'red', value: '1', id: 'top-r1' }];
  state.currentColor = 'red';
  state.currentPlayer = 0;
  state.hands = [
    [{ color: 'blue', value: '2', id: 'b-2' }],
    [{ color: 'green', value: '3', id: 'g-3' }],
  ];
  state.deck = [
    { color: 'yellow', value: '5', id: 'd-y5' },
    { color: 'red', value: '4', id: 'd-r4' },
    { color: 'green', value: '9', id: 'd-g9' },
  ];

  assert.equal(uno.handleMove({}, state, 0), null);
  assert.deepEqual(state.hands[0].map((c) => c.id), ['b-2', 'd-g9', 'd-r4']);
  assert.equal(state.currentPlayer, 0);
  assert.equal(uno.handleMove({ cardId: 'd-r4' }, state, 0), null);
  assert.equal(state.currentPlayer, 1);
});

test('25+ cards eliminates player, returns cards under deck, and skips them in turns and 0/7', () => {
  const state = startMercy(3, { unoSevenZero: false });
  state.discard = [{ color: 'red', value: '5', id: 'top-r5' }];
  state.currentColor = 'red';
  state.currentPlayer = 0;
  state.hands = [
    [{ color: 'wild', value: '+10', id: 'w+10' }, { color: 'red', value: '7', id: 'r-7' }, { color: 'red', value: '0', id: 'r-0' }],
    Array.from({ length: 16 }, (_, i) => ({ color: 'blue', value: String((i % 9) + 1), id: 'p1-' + i })),
    [{ color: 'green', value: '2', id: 'g-2' }, { color: 'yellow', value: '3', id: 'y-3' }],
  ];
  state.deck = Array.from({ length: 20 }, (_, i) => ({ color: 'yellow', value: '1', id: 'dk-' + i }));

  // Seat 0 plays +10 -> seat 1 draws 10 -> 26 cards -> eliminated!
  assert.equal(uno.handleMove({ cardId: 'w+10', chosenColor: 'red' }, state, 0), null);
  assert.equal(state.currentPlayer, 1);
  assert.equal(uno.handleMove({}, state, 1), null);
  assert.equal(state.eliminated[1], true);
  assert.equal(state.hands[1].length, 0);
  assert.equal(state.currentPlayer, 2);
  // Returned 26 cards are under the original deck top cards
  assert.equal(state.deck.length, 20 - 10 + 26);
  assert.equal(state.deck[state.deck.length - 1].id, 'dk-9');

  // Seat 2 acts -> turn skips eliminated seat 1 and goes to seat 0
  state.hands[2].push({ color: 'red', value: '6', id: 'r-6' });
  assert.equal(uno.handleMove({ cardId: 'r-6' }, state, 2), null);
  assert.equal(state.currentPlayer, 0);

  // Seat 0 cannot swap 7 with eliminated seat 1
  assert.equal(uno.handleMove({ cardId: 'r-7', swapWith: 1 }, state, 0), 'uno_target_eliminated');

  // Seat 0 swaps 7 with alive seat 2
  const s0Before = state.hands[0].length - 1;
  const s2Before = state.hands[2].length;
  assert.equal(uno.handleMove({ cardId: 'r-7', swapWith: 2 }, state, 0), null);
  assert.equal(state.hands[0].length, s2Before);
  assert.equal(state.hands[2].length, s0Before);
  assert.equal(state.hands[1].length, 0);

  // Seat 2 plays 0 (forced on in mercy mode): hands swap between alive seats 0 and 2, seat 1 untouched
  state.hands[2].push({ color: 'red', value: '0', id: 'r-0-b' });
  const h0 = state.hands[0].map((c) => c.id);
  const h2 = state.hands[2].filter((c) => c.id !== 'r-0-b').map((c) => c.id);
  assert.equal(uno.handleMove({ cardId: 'r-0-b' }, state, 2), null);
  assert.deepEqual(state.hands[0].map((c) => c.id), h2);
  assert.deepEqual(state.hands[2].map((c) => c.id), h0);
  assert.equal(state.hands[1].length, 0);
  assert.equal(state.eliminated[1], true);

  // Last survivor wins when only 1 seat remains
  state.hands[2] = Array.from({ length: 24 }, (_, i) => ({ color: 'blue', value: '1', id: 'p2-' + i }));
  state.discard = [{ color: 'red', value: '2', id: 'top-r2' }];
  state.currentColor = 'red';
  state.currentPlayer = 2;
  state.deck = [{ color: 'green', value: '8', id: 'dk-last' }];
  assert.equal(uno.handleMove({}, state, 2), null);
  assert.equal(state.eliminated[2], true);
  assert.equal(state.winner, 0);
  assert.equal(state.endReason, 'elimination');
});

test('draw pile never runs dry in unoMercy even with empty deck and single discard', () => {
  const state = startMercy(2);
  state.deck = [];
  state.discard = [{ color: 'red', value: '2', id: 'top-r2' }];
  state.currentColor = 'red';
  state.currentPlayer = 0;
  state.drawStack = 10;
  state.drawStackMin = 10;
  state.hands = [
    [{ color: 'blue', value: '3', id: 'b-3' }],
    [{ color: 'green', value: '4', id: 'g-4' }],
  ];

  assert.equal(uno.handleMove({}, state, 0), null);
  assert.equal(state.hands[0].length, 11);
  assert.ok(state.deck.length > 0);
});

test('playerView guards uninitialized state and hides private info in unoMercy', () => {
  const empty = uno.createState();
  const emptyView = uno.playerView(empty, 0);
  assert.ok(emptyView);

  const state = startMercy(3);
  state.pendingRoulette = { by: 0, target: 1 };
  const before = JSON.stringify(state);
  const v = uno.playerView(state, 0);
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(v.hands[0], state.hands[0]);
  assert.ok(v.hands[1].every((c) => c === null));
  assert.ok(v.hands[2].every((c) => c === null));
  assert.ok(v.deck.every((c) => c === null));
  assert.deepEqual(v.pendingRoulette, { by: 0, target: 1 });
});

test('setCurrentActor and botFallback resolve pending roulette and skip eliminated seats', () => {
  const state = startMercy(3);
  state.pendingRoulette = { by: 0, target: 1 };
  const fb = uno.botFallback(state, 1);
  assert.ok(['red', 'blue', 'green', 'yellow'].includes(fb.rouletteColor));
  uno.setCurrentActor(state, 2);
  assert.equal(state.pendingRoulette, null);
  assert.equal(state.currentPlayer, 2);

  state.eliminated = [false, true, false];
  uno.setCurrentActor(state, 1);
  assert.equal(state.currentPlayer, 2);
});

test('bots finish whole unoMercy games from playerView without mutating state', () => {
  for (const difficulty of ['easy', 'normal', 'hard', 'nightmare']) {
    for (const playerCount of [2, 4, 6]) {
      const state = startMercy(playerCount, { difficulty });
      const bots = Array.from({ length: playerCount }, (_, i) => unoBot.createBot(i));
      let steps = 0;
      while (state.winner === null && steps < 2500) {
        const actor = uno.getCurrentActor(state);
        assert.equal(!!state.eliminated[actor], false, 'eliminated player must never act');
        const view = uno.playerView(state, actor);
        const snap = JSON.stringify(view);
        const move = bots[actor].getMove(view);
        assert.equal(JSON.stringify(view), snap, 'bot must not mutate view');
        const err = uno.handleMove(move, state, actor);
        assert.equal(err, null, `illegal bot move (${difficulty}, ${playerCount}p): ${JSON.stringify(move)} -> ${err}`);
        steps++;
      }
      assert.notEqual(state.winner, null, `game did not finish (${difficulty}, ${playerCount}p)`);
      assert.equal(!!state.eliminated[state.winner], false);
    }
  }
});
