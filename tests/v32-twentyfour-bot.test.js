'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('../games/twentyfour');
const { createBot } = require('../bots/twentyfour');

test('the 24 bot also answers when every look at the table is a fresh copy', () => {
  const state = game.createState();
  state._options = { difficulty: 'easy' };
  game.initGame(state, 1);
  const bot = createBot(0);
  let move = {};
  for (let i = 0; i < 4 && !move.expression; i++) move = bot.getMove(JSON.parse(JSON.stringify(state)));
  assert.ok(move.expression, 'easy answers by the 4th look');
  assert.equal(game.handleMove(move, state, 0), null);
});
