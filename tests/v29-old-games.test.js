'use strict';
// Rule fixes for the older card, tile and board games (v2.9). Each test fails on the code before its fix.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// What the result overlay says for one seat: runs the decision part of showResult() from room-client.js.
function resultFor(game, state, winner, playerIndex) {
  const src = read('public/js/room-client.js');
  const from = src.indexOf('function showResult(winner) {') + 'function showResult(winner) {'.length;
  const body = src.slice(from, src.indexOf('resultEl.textContent = txt;', from));
  const run = new Function('game', 'state', 'winner', 'playerIndex', 'match', 'SIDE_LAYOUT_GAMES', 'el', '_t', 'esc',
    'exitFullscreen', 'txResultTable', 'scoreRankTable', 'window', body + '\nreturn { txt, sub, isWin, subHtml };');
  return run(game, state, winner, playerIndex, null, [], {}, (k) => k, String, () => {}, () => 'table',
    (winners, a, b, c, totals) => 'table:' + winners + ':' + totals, {});
}

// ---- texas ----
function texasShowdown(hands, chips, totalBet, community) {
  const tx = require('../games/texas');
  const card = (s) => ({ rank: s.slice(0, -1), suit: s.slice(-1), id: s });
  const s = tx.createState();
  tx.initGame(s, hands.length);
  Object.assign(s, {
    phase: 'river', dealer: 0, hands: hands.map((h) => h.map(card)), communityCards: community.map(card),
    chips: chips.slice(), totalBet: totalBet.slice(), pot: totalBet.reduce((a, b) => a + b, 0),
    bets: hands.map(() => 0), currentBet: 0, folded: hands.map(() => false), out: hands.map(() => false),
    allIn: chips.map((c) => c === 0), acted: hands.map(() => false), raiseClosed: hands.map(() => false),
  });
  return { tx, s };
}

test('texas: unmatched chips coming back do not make the loser a winner', () => {
  // seat 0 covers seat 1; seat 1 is all in with aces and takes the only contested pot
  const { tx, s } = texasShowdown([['2c', '7d'], ['As', 'Ah']], [1, 0], [999, 500], ['Kc', '9d', '8s', '4h', '3c']);
  s.currentPlayer = 0;
  assert.equal(tx.handleMove({ action: 'check' }, s, 0), null);
  assert.deepEqual(s.chips, [500, 1000]);
  assert.deepEqual(s.showdownWinners, [1]);
  assert.equal(s.winner, 1);
  assert.equal(resultFor('texas', s, s.winner, 0).txt, 'you_lose');
  assert.equal(resultFor('texas', s, s.winner, 1).txt, 'you_win');
});

test('texas: everyone who splits the pot sees a win', () => {
  const { tx, s } = texasShowdown([['2c', '3d'], ['2d', '3h'], ['2h', '3s']], [100, 100, 100], [50, 50, 50], ['As', 'Kd', 'Qc', 'Jh', '10s']);
  for (let i = 0; i < 3; i++) assert.equal(tx.handleMove({ action: 'check' }, s, s.currentPlayer), null);
  assert.deepEqual(s.showdownWinners, [0, 1, 2]);
  for (const seat of [0, 1, 2]) assert.equal(resultFor('texas', s, s.winner, seat).isWin, true, 'seat ' + seat);
  // once one seat holds every chip, only that champion wins
  assert.equal(resultFor('texas', { chips: [0, 900], sessionOver: true, showdownWinners: [0, 1] }, 1, 0).isWin, false);
});

// ---- mahjong ----
const tile = (k, n, i = 0) => ({ k, n, id: k + n + '#' + i });
const pungOf = (k, n, type = 'pung') => ({ type, tile: { k, n }, tiles: [0, 1, 2].map((i) => tile(k, n, i)) });

test('cantonese mahjong: claimed dragon and wind pungs count towards the big hands', () => {
  const core = require('../games/lib/mahjong-core');
  const rest = [tile('jian', 3), tile('jian', 3, 1), tile('jian', 3, 2), tile('wan', 1), tile('wan', 2), tile('wan', 3), tile('tong', 5), tile('tong', 5, 1)];
  assert.equal(core.huCheck(rest, [pungOf('jian', 1), pungOf('jian', 2, 'kong')], core.CANTONESE).type, 'dasanyuan');
  assert.equal(core.huCheck(rest, [pungOf('jian', 1), pungOf('tong', 9)], core.CANTONESE).type, 'standard');
  const winds = [tile('feng', 4), tile('feng', 4, 1), tile('feng', 4, 2), tile('tong', 5), tile('tong', 5, 1)];
  assert.equal(core.huCheck(winds, [1, 2, 3].map((n) => pungOf('feng', n)), core.CANTONESE).type, 'dasixi');

  // through the lobby entry: the self-drawn hand really scores 8 fan for it
  const mj = require('../games/mahjong-sichuan');
  const s = mj.createState();
  s._options = { mahjongMode: 'cantonese', mj_buyTiles: false };
  mj.initGame(s, 4);
  s.melds[0] = [pungOf('jian', 1), pungOf('jian', 2)];
  s.hands[0] = rest;
  s.currentPlayer = 0;
  assert.equal(mj.handleMove({ type: 'win' }, s, 0), null);
  assert.ok(s.winInfo.details.some((d) => d.name === '大三元' && d.fan === 8), JSON.stringify(s.winInfo.details));
});

function sichuan(voidSuit, hands) {
  const mj = require('../games/mahjong-sichuan');
  const s = mj.createState();
  s._options = { mahjongMode: 'sichuan', mj_rain: true, difficulty: 'hard' };
  mj.initGame(s, 4);
  s.voidSuit = voidSuit;
  s.phase = 'play';
  s.currentPlayer = 0;
  Object.keys(hands).forEach((p) => { s.hands[p] = hands[p]; });
  return { mj, s };
}
const filler = (n) => Array.from({ length: n }, (_, i) => tile('tiao', (i * 2) % 9 + 1, 'f' + i));

test('sichuan mahjong: a discard of my void suit cannot be punged or konged', () => {
  const three = [tile('wan', 1, 1), tile('wan', 1, 2), tile('wan', 1, 3)];
  const hands = { 0: [tile('wan', 1), ...filler(13)], 1: [...three, ...filler(10)], 2: filler(13), 3: filler(13) };
  let { mj, s } = sichuan(['tong', 'wan', 'wan', 'wan'], hands);
  assert.equal(mj.handleMove({ type: 'discard', tileId: 'wan1#0' }, s, 0), null);
  assert.equal(s.phase, 'play', 'nobody is asked, the next player just draws');
  assert.equal(s.melds[1].length, 0);
  // the same tiles with another void suit still give the choice
  ({ mj, s } = sichuan(['tong', 'tong', 'wan', 'wan'], { ...hands, 0: [tile('wan', 1), ...filler(13)], 1: [...three, ...filler(10)] }));
  assert.equal(mj.handleMove({ type: 'discard', tileId: 'wan1#0' }, s, 0), null);
  assert.equal(s.phase, 'claim');
  // and a forced claim is refused by the move handler too
  s.voidSuit[1] = 'wan';
  assert.equal(mj.handleMove({ type: 'pung' }, s, 1), 'mj_cannot_pung');
  assert.equal(mj.handleMove({ type: 'kong' }, s, 1), 'mj_cannot_kong');
});

test('sichuan mahjong: concealed and added kongs of the void suit are refused', () => {
  const quad = [0, 1, 2, 3].map((i) => tile('wan', 1, i));
  const { mj, s } = sichuan(['wan', 'tong', 'tong', 'tong'], { 0: [...quad, ...filler(10)] });
  assert.equal(mj.handleMove({ type: 'selfkong', suit: 'wan', num: 1 }, s, 0), 'mj_cannot_kong');
  s.melds[0] = [pungOf('wan', 1)];
  s.hands[0] = [tile('wan', 1, 3), ...filler(10)];
  assert.equal(mj.handleMove({ type: 'addkong', suit: 'wan', num: 1 }, s, 0), 'mj_cannot_kong');
  // the bot does not ask for it either (a refused move would stall it)
  s.melds[0] = [];
  s.hands[0] = [...quad, ...filler(10)];
  assert.notEqual(require('../bots/mahjong-sichuan').createBot(0).getMove(s).type, 'selfkong');
});

// ---- davinci ----
function davinciRow(row, drawn) {
  const dv = require('../games/davinci');
  const num = (c, n) => ({ color: c, num: n, id: c[0] + n });
  const s = dv.createState();
  dv.initGame(s, 2);
  s.tiles[0] = row.map((v) => (v === 'J' ? { color: 'black', num: -1, id: 'joker-0', wild: true, locked: true } : num('black', v)));
  s.numRevealed[0] = row.map((v) => v === 8);
  s.tiles[1] = [num('white', 1), num('white', 2)];
  s.numRevealed[1] = [false, false];
  Object.assign(s, { phase: 'guess', currentPlayer: 0, initJokerQueue: [], drawnTile: num('white', drawn), pool: [num('white', 11)] });
  assert.equal(dv.handleMove({ targetPlayer: 1, tileIndex: 0, guessNum: 1 }, s, 0), null);
  assert.equal(s.numRevealed[0].filter(Boolean).length, row.includes(8) ? 1 : 0);
  if (row.includes(8)) assert.ok(s.numRevealed[0][s.tiles[0].findIndex((t) => t.num === 8)], 'the revealed flag stays on the 8');
  return s.tiles[0].map((t) => (t.wild ? 'J' : t.num)).join(' ');
}

test('davinci: a placed joker keeps its neighbours when a tile is added elsewhere', () => {
  assert.equal(davinciRow([5, 'J', 8, 10], 3), '3 5 J 8 10');
  assert.equal(davinciRow([5, 'J', 8, 10], 9), '5 J 8 9 10');
  assert.equal(davinciRow([5, 'J', 8, 10], 6), '5 J 6 8 10');
  assert.equal(davinciRow(['J', 8, 10], 3), 'J 3 8 10');
  assert.equal(davinciRow([5, 8, 'J'], 11), '5 8 J 11');
});

test('davinci: the joker placement queue does not tell others who holds which joker', () => {
  const dv = require('../games/davinci');
  const s = dv.createState();
  dv.initGame(s, 3);
  s.phase = 'init_place';
  s.currentPlayer = 0;
  s.initJokerQueue = [{ playerIdx: 0, jokerTileId: 'joker-0' }, { playerIdx: 2, jokerTileId: 'joker-1' }];
  assert.deepEqual(dv.playerView(s, 0).initJokerQueue, [{ playerIdx: 0, jokerTileId: 'joker-0' }]);
  assert.deepEqual(dv.playerView(s, 1).initJokerQueue, [{ playerIdx: 0 }]);
});

// ---- rummikub ----
test('rummikub: the table can only be rearranged after the 30-point meld', () => {
  const rk = require('../games/rummikub');
  const T = (c, n) => ({ color: c, num: n, id: c + '-' + n + '-a' });
  const start = (options, broken) => {
    const s = rk.createState();
    s._options = options;
    rk.initGame(s, 2);
    s.table = [[T('red', 7), T('red', 8), T('red', 9)]];
    s.hands[0] = [T('red', 10), T('red', 11), T('red', 12), T('blue', 1)];
    s.hasBroken = [broken, true];
    s.currentPlayer = 0;
    return rk.handleMove({ action: 'start_manipulate' }, s, 0);
  };
  assert.equal(start({}, false), 'rk_need_break_ice');
  assert.equal(start({}, true), null);
  assert.equal(start({ requireBreak: false }, false), null);
});

// ---- doudizhu ----
test('doudizhu: the result line names the side that won, for winners and losers alike', () => {
  for (const seat of [0, 1, 2]) {
    const lord = resultFor('doudizhu', { landlord: 0, totalRounds: 1 }, -2, seat);
    const farmers = resultFor('doudizhu', { landlord: 0, totalRounds: 1 }, -3, seat);
    assert.equal(lord.sub, 'landlord_win');
    assert.equal(farmers.sub, 'farmer_win');
    assert.equal(lord.isWin, seat === 0);
    assert.equal(farmers.isWin, seat !== 0);
  }
});

const ranks = (spec) => spec.match(/10|./g).map((r, i, all) => ({ rank: r, suit: 'shcd'[all.slice(0, i).filter((x) => x === r).length], id: r + i }));

test('doudizhu: a plane may carry three singles of one rank, in the game and in the client', () => {
  const { detectType } = require('../games/doudizhu');
  const src = read('public/js/renderers/doudizhu.js');
  const from = src.indexOf('  function _isConsecutive(');
  const clientDetect = new Function('_t', '_rankVal', src.slice(from, src.indexOf('  function _canBeat(', from)) + '\nreturn _detectType;')(
    (k) => k, (r) => ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'].indexOf(r));
  const cases = {
    '333444555777': ['plane_wings_1', 0, 3],
    '333444555222': ['plane_wings_1', 0, 3],
    '333555666777': ['plane_wings_1', 2, 3],
    '3334445556667775': null,
    '33344456': ['plane_wings_1', 0, 2],
    '3334445566': ['plane_wings_2', 0, 2],
    '333444555666': ['plane', 0, 4],
    '333444777': null,
    'KKKAAA222345': null,
    'AAA22234': null,
    '55556677': ['four_two_pairs', 2, undefined],
  };
  delete cases['3334445556667775']; // five 5s cannot happen
  for (const [spec, want] of Object.entries(cases)) {
    for (const detect of [detectType, clientDetect]) {
      const got = detect(ranks(spec));
      assert.deepEqual(got && [got.type, got.rank, got.length], want, spec);
    }
  }
});

function ddzLastRound(totalRounds, before, farmersWin) {
  const g = require('../games/doudizhu');
  const s = g.createState();
  s._playerCount = 3;
  s._options = { totalRounds };
  g.initGame(s, 3);
  const p = farmersWin ? 1 : 0;
  Object.assign(s, { phase: 'playing', landlord: 0, currentPlayer: p, lastPlay: null, currentRound: totalRounds, cumulativeScore: before.slice() });
  s.hands[p] = [{ rank: '3', suit: 's', id: '3s' }];
  assert.equal(g.handleMove({ cards: ['3s'] }, s, p), null);
  return s;
}

test('doudizhu: a match of several rounds goes to the highest total, ties share it', () => {
  const s = ddzLastRound(3, [3200, -1600, -1600], true);
  assert.deepEqual(s.cumulativeScore, [3000, -1500, -1500]);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 0, 'the landlord lost the last round but leads the match');
  assert.deepEqual(s.winners, [0]);
  assert.equal(resultFor('doudizhu', s, s.winner, 0).txt, 'you_win');
  assert.equal(resultFor('doudizhu', s, s.winner, 1).txt, 'you_lose');

  const tied = ddzLastRound(3, [-200, 100, 100], true);
  assert.deepEqual(tied.winners, [1, 2]);
  for (const seat of [1, 2]) assert.equal(resultFor('doudizhu', tied, tied.winner, seat).isWin, true);
  assert.match(resultFor('doudizhu', tied, tied.winner, 2).subHtml, /ddz_result_tie/);
  assert.equal(resultFor('doudizhu', tied, tied.winner, 0).isWin, false);

  const single = ddzLastRound(1, [0, 0, 0], true);
  assert.equal(single.winner, -3, 'one round keeps the team result');
  assert.equal(single.winners, null);
});

// ---- chess ----
test('chess: an en passant square nobody can use does not make a new position', () => {
  const chess = require('../games/chess');
  const at = (sq) => ({ row: 8 - Number(sq[1]), col: 'abcdefgh'.indexOf(sq[0]) });
  const play = (moves) => {
    const s = chess.createState();
    chess.initGame(s);
    moves.split(' ').forEach((m, i) => {
      assert.equal(s.winner, null, 'still running before move ' + (i + 1));
      assert.equal(chess.handleMove({ from: at(m.slice(0, 2)), to: at(m.slice(2)) }, s, i % 2), null, m);
    });
    return s;
  };
  const shuffle = 'g1f3 g8f6 f3g1 f6g8';
  assert.equal(play('e2e4 e7e5 ' + shuffle + ' ' + shuffle).winner, -1, 'third time the position after 1...e5 stands');
  // a real en passant chance does make the first occurrence different (exd6 was possible)
  assert.equal(play('e2e4 a7a6 e4e5 d7d5 ' + shuffle + ' ' + shuffle).winner, null);
});

// ---- exploding kittens ----
test('exploding-kittens: attacking while attacked hands over the owed turns plus two', () => {
  const ek = require('../games/exploding-kittens');
  const s = ek.createState();
  ek.initGame(s, 3);
  s.hands = [0, 1, 2].map((p) => [{ type: 'attack', id: 'a' + p }, { type: 'skip', id: 's' + p }]);
  const turnsLeft = () => s.extraTurns[s.currentPlayer] + 1;
  assert.equal(ek.handleMove({ cardId: 'a0' }, s, 0), null);
  assert.deepEqual([s.currentPlayer, turnsLeft()], [1, 2]);
  assert.equal(require('../bots/exploding-kittens').createBot(1).getMove(s).cardId, 'a1', 'the bot passes the whole debt on');
  assert.equal(ek.handleMove({ cardId: 'a1', targetPlayer: 2 }, s, 1), null);
  assert.deepEqual([s.currentPlayer, turnsLeft()], [2, 4]);
  assert.deepEqual(s.extraTurns, [0, 0, 3]);
  assert.equal(ek.handleMove({ cardId: 's2' }, s, 2), null);
  assert.deepEqual([s.currentPlayer, turnsLeft()], [2, 3]);
  // on the last owed turn nothing is left over, so the next attack is a plain one
  s.extraTurns = [0, 0, 0];
  assert.equal(ek.handleMove({ cardId: 'a2', targetPlayer: 0 }, s, 2), null);
  assert.deepEqual([s.currentPlayer, turnsLeft()], [0, 2]);
});

// ---- liars bar ----
test('liarsbar: the player after the challenged one leads the next round', () => {
  const lb = require('../games/liarsbar');
  for (const n of [2, 3, 4]) {
    for (let k = 0; k < 20; k++) {
      const s = lb.createState();
      lb.initGame(s, n);
      s._bulletChamber = s._bulletChamber.map(() => 6);
      const p = s.currentPlayer;
      assert.equal(lb.handleMove({ action: 'play', cardIds: [s.hands[p][0].id] }, s, p), null);
      assert.equal(lb.handleMove({ action: 'suspect' }, s, s.currentPlayer), null);
      while (s.phase === 'shooting') assert.equal(lb.handleMove({ action: 'shoot' }, s, s.currentShooter), null);
      assert.equal(s.currentPlayer, (p + 1) % n, n + ' players');
    }
  }
});
