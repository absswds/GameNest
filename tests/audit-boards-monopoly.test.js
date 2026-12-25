// tests/audit-boards-monopoly.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const monopoly = require('../games/monopoly');

test('monopoly chance birthday: receiver only collects what bankrupt payer can cover', () => {
  const state = monopoly.createState();
  monopoly.initGame(state, 3);
  state.cash = [1500, 20, 1500];

  // Dice roll [1, 1] lands on space 2 (chance); 4.5/20 selects CHANCE_CARDS[4] (birthday, $50 each).
  const seq = [0.01, 0.01, 4.5 / 20];
  let idx = 0;
  const origRandom = Math.random;
  Math.random = () => seq[idx++];
  let err;
  try {
    err = monopoly.handleMove({ type: 'roll' }, state, 0);
  } finally {
    Math.random = origRandom;
  }

  assert.equal(err, null);
  assert.equal(state.lastCard.type, 'birthday');
  assert.equal(state.eliminated[1], true);
  assert.equal(state.cash[1], -30);
  assert.equal(state.cash[2], 1450);
  assert.equal(state.cash[0], 1570);
  assert.equal(state.lastCardEffect.delta, 70);
});

test('monopoly trade_offer: rejects duplicate property IDs in offerProps or requestProps', () => {
  const state = monopoly.createState();
  monopoly.initGame(state, 2);
  state.properties[1] = { owner: 0, houses: 0 };
  state.properties[6] = { owner: 1, houses: 0 };

  assert.equal(
    monopoly.handleMove({ type: 'trade_offer', to: 1, offerProps: [1, 1], requestProps: [] }, state, 0),
    'mp_invalid_trade_assets'
  );
  assert.equal(
    monopoly.handleMove({ type: 'trade_offer', to: 1, offerProps: [], requestProps: [6, 6] }, state, 0),
    'mp_invalid_trade_assets'
  );
  assert.equal(
    monopoly.handleMove({ type: 'trade_offer', to: 1, offerProps: [1, '1'], requestProps: [] }, state, 0),
    'mp_invalid_trade_assets'
  );
  assert.equal(state.tradeOffer, null);
  assert.equal(state.tradeTries, 0);
});
