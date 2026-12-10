const test = require('node:test');
const assert = require('node:assert/strict');
const uno = require('../games/uno');

function card(color, value, suffix = 'a') {
  return { color, value, id: `${color}-${value}-${suffix}` };
}

function makeState(n) {
  const s = uno.createState();
  s._options = {};
  uno.initGame(s, n);
  s.discard = [card('red', '1')];
  s.currentColor = 'red';
  s.currentPlayer = 0;
  s.direction = 1;
  return s;
}

test('reverse with 3 players flips direction and passes the turn backwards', () => {
  const s = makeState(3);
  s.hands = [[card('red', 'reverse'), card('blue', '3')], [card('green', '5')], [card('yellow', '5')]];
  assert.equal(uno.handleMove({ cardId: 'red-reverse-a' }, s, 0), null);
  assert.equal(s.direction, -1);
  assert.equal(s.currentPlayer, 2);
});

test('reverse with 2 players acts as a skip', () => {
  const s = makeState(2);
  s.hands = [[card('red', 'reverse'), card('blue', '3')], [card('green', '5')]];
  assert.equal(uno.handleMove({ cardId: 'red-reverse-a' }, s, 0), null);
  assert.equal(s.currentPlayer, 0);
});
