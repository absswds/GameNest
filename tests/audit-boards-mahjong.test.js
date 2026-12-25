// tests/audit-boards-mahjong.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const cantonese = require('../games/mahjong-cantonese');

function t(k, n, id) {
  return { k, n, id };
}

test('cantonese playerView: exposes own concealed kong tile and hides it from opponents', () => {
  const s = cantonese.createState();
  cantonese.initGame(s, 4);
  s.hands[0] = [
    t('wan', 1, 'w1a'), t('wan', 1, 'w1b'), t('wan', 1, 'w1c'), t('wan', 1, 'w1d'),
    t('wan', 2, 'w2a'), t('wan', 3, 'w3a'), t('tong', 1, 'o1a'), t('tong', 2, 'o2a'),
    t('tong', 3, 'o3a'), t('tiao', 1, 'i1a'), t('tiao', 2, 'i2a'), t('tiao', 3, 'i3a'),
    t('feng', 1, 'f1a'), t('feng', 2, 'f2a'),
  ];
  s.melds[0] = [];
  s.currentPlayer = 0;
  s.hasDrawn = true;
  s._afterClaim = false;
  s.phase = 'play';
  s.winner = null;
  s.wall = [t('wan', 9, 'rep')];

  assert.equal(cantonese.handleMove({ type: 'selfkong', suit: 'wan', num: 1 }, s, 0), null);

  const ownView = cantonese.playerView(s, 0);
  const oppView = cantonese.playerView(s, 1);
  assert.deepEqual(ownView.melds[0][0].tile, { k: 'wan', n: 1 });
  assert.equal(ownView.melds[0][0].concealed, undefined);
  assert.equal(oppView.melds[0][0].concealed, true);
  assert.deepEqual(oppView.melds[0][0].tiles, []);
  assert.equal(oppView.melds[0][0].tile, undefined);
});

test('cantonese selfkong and addkong with empty wall clear gangShangHua and set _afterClaim', () => {
  // selfkong with empty wall
  const s1 = cantonese.createState();
  cantonese.initGame(s1, 4);
  s1.hands[0] = [
    t('wan', 1, 'w1a'), t('wan', 1, 'w1b'), t('wan', 1, 'w1c'), t('wan', 1, 'w1d'),
    t('wan', 2, 'w2a'), t('wan', 3, 'w3a'), t('tong', 1, 'o1a'), t('tong', 2, 'o2a'),
    t('tong', 3, 'o3a'), t('tiao', 1, 'i1a'), t('tiao', 2, 'i2a'), t('tiao', 3, 'i3a'),
    t('feng', 1, 'f1a'), t('feng', 2, 'f2a'),
  ];
  s1.melds[0] = [];
  s1.wall = [];
  s1.currentPlayer = 0;
  s1.hasDrawn = true;
  s1.drawn = 'w1d';
  s1._gangShangHua = true;
  s1._afterClaim = false;
  s1.phase = 'play';
  s1.winner = null;

  assert.equal(cantonese.handleMove({ type: 'selfkong', suit: 'wan', num: 1 }, s1, 0), null);
  assert.equal(s1.drawn, null);
  assert.equal(s1._gangShangHua, false);
  assert.equal(s1._afterClaim, true);
  assert.equal(cantonese.handleMove({ type: 'win' }, s1, 0), 'mj_not_winning');

  // addkong with empty wall
  const s2 = cantonese.createState();
  cantonese.initGame(s2, 4);
  s2.melds[0] = [
    { type: 'pung', from: 1, tiles: [t('wan', 1, 'w1a'), t('wan', 1, 'w1b'), t('wan', 1, 'w1c')] },
  ];
  s2.hands[0] = [
    t('wan', 1, 'w1d'),
    t('wan', 2, 'w2a'), t('wan', 3, 'w3a'), t('tong', 1, 'o1a'), t('tong', 2, 'o2a'),
    t('tong', 3, 'o3a'), t('tiao', 1, 'i1a'), t('tiao', 2, 'i2a'), t('tiao', 3, 'i3a'),
    t('feng', 1, 'f1a'), t('feng', 2, 'f2a'),
  ];
  s2.wall = [];
  s2.currentPlayer = 0;
  s2.hasDrawn = true;
  s2.drawn = 'w1d';
  s2._gangShangHua = true;
  s2._afterClaim = false;
  s2.phase = 'play';
  s2.winner = null;

  assert.equal(cantonese.handleMove({ type: 'addkong', suit: 'wan', num: 1 }, s2, 0), null);
  assert.equal(s2.drawn, null);
  assert.equal(s2._gangShangHua, false);
  assert.equal(s2._afterClaim, true);
  assert.equal(cantonese.handleMove({ type: 'win' }, s2, 0), 'mj_not_winning');
});

test('cantonese scoreHand: scores 对对和 when red dragon wildcard fills a pung', () => {
  const s = cantonese.createState();
  s._options = { mj_wildcard: true, mj_buyTiles: false };
  cantonese.initGame(s, 4);
  s.hands[0] = [
    t('wan', 1, 'w1a'), t('wan', 1, 'w1b'), t('wan', 1, 'w1c'),
    t('wan', 2, 'w2a'), t('wan', 2, 'w2b'),
    t('jian', 1, 'j1a'),
    t('tong', 3, 'o3a'), t('tong', 3, 'o3b'), t('tong', 3, 'o3c'),
    t('tiao', 4, 'i4a'), t('tiao', 4, 'i4b'), t('tiao', 4, 'i4c'),
    t('wan', 5, 'w5a'), t('wan', 5, 'w5b'),
  ];
  s.melds[0] = [];
  s.wall = [t('wan', 9, 'wall1')];
  s.currentPlayer = 0;
  s.hasDrawn = true;
  s._afterClaim = false;
  s._gangShangHua = false;
  s.phase = 'play';
  s.winner = null;

  assert.equal(cantonese.handleMove({ type: 'win' }, s, 0), null);
  assert.equal(s.winner, 0);
  assert.equal(s.winInfo.details.some(d => d.name === '对对和'), true);
});
