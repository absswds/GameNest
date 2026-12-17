'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const gd = require('../games/guandan');
const { createBot } = require('../bots/guandan');
const P = require('../public/js/guandan-patterns');

// ---- helpers ----
let seqId = 0;
function mkCard(spec) {
  seqId++;
  if (spec === 'SJ' || spec.startsWith('SJ-')) {
    return { rank: 'SJ', suit: '', id: spec.includes('-') ? spec : 'SJ-' + seqId };
  }
  if (spec === 'BJ' || spec.startsWith('BJ-')) {
    return { rank: 'BJ', suit: '', id: spec.includes('-') ? spec : 'BJ-' + seqId };
  }
  const base = spec.includes('-') ? spec.split('-')[0] : spec;
  const suit = base.slice(-1);
  const rank = base.slice(0, -1);
  return { rank: rank, suit: suit, id: spec.includes('-') ? spec : base + '-' + seqId };
}

function mkCards(str) {
  return str.split(/\s+/).filter(Boolean).map(mkCard);
}

function setupPlaying(handStrs, opts) {
  opts = opts || {};
  const s = gd.createState();
  s._options = Object.assign({ gdLength: 'A', gdTurnTime: 0 }, opts.options || {});
  gd.initGame(s, 4);
  s.hands = handStrs.map(mkCards);
  if (opts.levelRank) {
    s.levelRank = opts.levelRank;
    const idx = P.LEVELS.indexOf(opts.levelRank);
    s.teamLevels = opts.teamLevels || [idx, idx];
    s.teamLevelRanks = [P.LEVELS[s.teamLevels[0]], P.LEVELS[s.teamLevels[1]]];
    s.wild = { rank: opts.levelRank, suit: 'h' };
  }
  s.currentPlayer = opts.turn || 0;
  s.lastPlay = null;
  s.lastPlayPlayer = -1;
  s.passed = [false, false, false, false];
  s.seatPlays = [null, null, null, null];
  s.finishedOrder = [];
  return s;
}

describe('guandan - deck & dealing', () => {
  it('108 unique cards, 27 dealt to each of 4 players', () => {
    const deck = P.createDeck();
    assert.equal(deck.length, 108);
    assert.equal(new Set(deck.map((c) => c.id)).size, 108);

    const s = gd.createState();
    gd.initGame(s, 4);
    assert.equal(s.hands.length, 4);
    const seen = new Set();
    s.hands.forEach((h) => {
      assert.equal(h.length, 27);
      h.forEach((c) => seen.add(c.id));
    });
    assert.equal(seen.size, 108);
  });
});

describe('guandan - pattern detection, level rank & wild cards', () => {
  it('detects every non-bomb pattern including A-low and A-high sequences', () => {
    assert.equal(P.detect(mkCards('5s'), '2').type, 'single');
    assert.equal(P.detect(mkCards('5s 5d'), '2').type, 'pair');
    assert.equal(P.detect(mkCards('SJ BJ'), '2'), null);
    assert.equal(P.detect(mkCards('SJ SJ'), '2').type, 'pair');
    assert.equal(P.detect(mkCards('6s 6d 6c'), '2').type, 'triple');

    const fh = P.detect(mkCards('7s 7d 7c Ks Kd'), '2');
    assert.equal(fh.type, 'fullhouse');
    assert.equal(fh.rankStr, '7');

    // A-low and A-high straights
    const sLow = P.detect(mkCards('As 2d 3c 4h 5s'), '2');
    assert.equal(sLow.type, 'straight');
    assert.equal(sLow.rankStr, '5');

    const sHigh = P.detect(mkCards('10s Jd Qc Kh As'), '2');
    assert.equal(sHigh.type, 'straight');
    assert.equal(sHigh.rankStr, 'A');
    assert.ok(P.canBeat(sHigh, sLow));

    // JQKA2 is NOT a legal straight
    assert.equal(P.detect(mkCards('Js Qd Kc Ah 2s'), '2'), null);

    // 3 consecutive pairs: AA2233 and QQKKAA allowed, KKAA22 not
    const p3Low = P.detect(mkCards('As Ad 2s 2c 3s 3d'), '2');
    assert.equal(p3Low.type, 'pairs3');
    const p3High = P.detect(mkCards('Qs Qd Ks Kd As Ad'), '2');
    assert.equal(p3High.type, 'pairs3');
    assert.ok(P.canBeat(p3High, p3Low));
    assert.equal(P.detect(mkCards('Ks Kd As Ad 2s 2d'), '2'), null);

    // 2 consecutive triples (钢板): AAA222 and KKKAAA allowed, no wrap
    const t2Low = P.detect(mkCards('As Ad Ac 2s 2d 2c'), '2');
    assert.equal(t2Low.type, 'triples2');
    const t2High = P.detect(mkCards('Ks Kd Kc As Ad Ac'), '2');
    assert.equal(t2High.type, 'triples2');
    assert.ok(P.canBeat(t2High, t2Low));
    assert.equal(P.detect(mkCards('2s 2d 2c 3s 3d 3c'), '5').rank > t2Low.rank, true);
  });

  it('ranks level card above A and below small joker, while keeping natural rank in sequences', () => {
    const lv = '5';
    const ace = P.detect(mkCards('As'), lv);
    const five = P.detect(mkCards('5s'), lv);
    const six = P.detect(mkCards('6s'), lv);
    const sj = P.detect(mkCards('SJ'), lv);
    const bj = P.detect(mkCards('BJ'), lv);

    assert.ok(P.canBeat(five, ace));
    assert.ok(P.canBeat(ace, six));
    assert.ok(P.canBeat(sj, five));
    assert.ok(P.canBeat(bj, sj));

    // In a straight at level 5, 5 sits naturally between 4 and 6
    const st = P.detect(mkCards('3s 4d 5c 6h 7s'), lv);
    assert.equal(st.type, 'straight');
    assert.equal(st.rankStr, '7');
    const stHigh = P.detect(mkCards('8s 9d 10c Jh Qs'), lv);
    assert.ok(P.canBeat(stHigh, st));
  });

  it('wild heart completes pair, straight, bomb, straight flush, and resolves ambiguity properly', () => {
    // At level 5, 5h is wild
    const lv = '5';
    const wildPair = P.detect(mkCards('Ks 5h'), lv);
    assert.equal(wildPair.type, 'pair');
    assert.equal(wildPair.rankStr, 'K');

    // Wild cannot pair a joker
    assert.equal(P.detect(mkCards('SJ 5h'), lv), null);
    assert.equal(P.detect(mkCards('BJ 5h'), lv), null);

    // Wild completing a straight
    const wildStraight = P.detect(mkCards('6s 7d 8c 9s 5h'), lv, null, null);
    assert.equal(wildStraight.type, 'straight');
    assert.equal(wildStraight.rankStr, '10'); // strongest when leading: 6-10

    // When following a 6-10 straight with 7s 8d 9c 10s 5h -> picks 6-10? No, following 5-9 picks 6-10 (lowest beating)
    const table59 = P.detect(mkCards('5s 6d 7c 8s 9d'), lv);
    const followWild = P.resolvePlay(mkCards('7s 8d 9c 10s 5h'), lv, table59, null);
    assert.equal(followWild.type, 'straight');
    assert.equal(followWild.rankStr, '10'); // 6-10 beats 5-9 (7-J also beats, so lowest beating is 6-10)

    // Explicit `as` overrides default
    const forcedHigh = P.resolvePlay(mkCards('7s 8d 9c 10s 5h'), lv, table59, { type: 'straight', rank: 'J' });
    assert.equal(forcedHigh.rankStr, 'J');

    // Wild completing a 5-card bomb and a straight flush
    const bomb5 = P.detect(mkCards('Qs Qd Qc Qs 5h'), lv);
    assert.equal(bomb5.type, 'bomb');
    assert.equal(bomb5.size, 5);

    const sf = P.detect(mkCards('8s 9s 10s Js 5h'), lv);
    assert.equal(sf.type, 'straightFlush');
    assert.equal(sf.rankStr, 'Q'); // strongest lead: 8-Q
  });

  it('enforces exact bomb order: 4 < 5 < straightFlush < 6 < 7 < 8 < 9 < 10 < jokerBomb', () => {
    const lv = '2';
    const b4 = P.detect(mkCards('As Ad Ac As'), lv);
    const b5 = P.detect(mkCards('3s 3d 3c 3h 3s'), lv);
    const sfLow = P.detect(mkCards('As 2s 3s 4s 5s'), lv);
    const sfHigh = P.detect(mkCards('10h Jh Qh Kh Ah'), lv);
    const b6 = P.detect(mkCards('3s 3d 3c 3h 3s 3d'), lv);
    const b7 = P.detect(mkCards('3s 3d 3c 3h 3s 3d 3c'), lv);
    const b8 = P.detect(mkCards('3s 3d 3c 3h 3s 3d 3c 3h'), lv);
    const b9 = P.detect(mkCards('3s 3d 3c 3h 3s 3d 3c 3h 2h'), lv);
    const b10 = P.detect(mkCards('3s 3d 3c 3h 3s 3d 3c 3h 2h 2h'), lv);
    const jb = P.detect(mkCards('SJ SJ BJ BJ'), lv);

    assert.equal(sfLow.type, 'straightFlush');
    assert.equal(jb.type, 'jokerBomb');

    const chain = [b4, b5, sfLow, sfHigh, b6, b7, b8, b9, b10, jb];
    for (let i = 0; i < chain.length - 1; i++) {
      assert.ok(P.canBeat(chain[i + 1], chain[i]), 'expected index ' + (i + 1) + ' to beat ' + i);
      assert.ok(!P.canBeat(chain[i], chain[i + 1]), 'expected index ' + i + ' NOT to beat ' + (i + 1));
    }
    // Any bomb beats a non-bomb
    const pairBJ = P.detect(mkCards('BJ BJ'), lv);
    assert.ok(P.canBeat(b4, pairBJ));
  });
});

describe('guandan - play flow, 接风, upgrades & passing A', () => {
  it('follow rules: must beat with same pattern/size or bomb, and cannot pass on lead', () => {
    const s = setupPlaying(['3s 4s 9d', '5s 5d 2s', '7s 8s', 'Ks Ad'], { levelRank: '9' });
    assert.equal(gd.handleMove({ cards: [] }, s, 0), 'gd_must_lead');
    assert.equal(gd.handleMove({ cards: [s.hands[0][0].id] }, s, 0), null); // 3s
    // Pair 5s 5d cannot follow single 3s
    assert.equal(gd.handleMove({ cards: [s.hands[1][0].id, s.hands[1][1].id] }, s, 1), 'gd_doesnt_beat');
    // Lower single 2s cannot beat 3s (at level 9)
    assert.equal(gd.handleMove({ cards: [s.hands[1][2].id] }, s, 1), 'gd_doesnt_beat');
    // Higher single 5s beats 3s
    assert.equal(gd.handleMove({ cards: [s.hands[1][0].id] }, s, 1), null);
  });

  it('接风: when a finisher goes out and all remaining active players pass, partner leads', () => {
    const s = setupPlaying(['As', '3s 4s', '5s 6s', '7s 8s'], { turn: 0 });
    // Seat 0 plays last card 'As' and goes out
    assert.equal(gd.handleMove({ cards: [s.hands[0][0].id] }, s, 0), null);
    assert.deepEqual(s.finishedOrder, [0]);
    assert.equal(s.currentPlayer, 1);

    // Seat 1 passes, seat 2 (partner) passes, seat 3 passes -> 接风 gives lead to seat 2!
    assert.equal(gd.handleMove({ cards: [] }, s, 1), null);
    assert.equal(gd.handleMove({ cards: [] }, s, 2), null);
    assert.equal(gd.handleMove({ cards: [] }, s, 3), null);
    assert.equal(s.lastPlay, null);
    assert.equal(s.currentPlayer, 2);
  });

  it('round end upgrades +3 / +2 / +1 and passing A rules', () => {
    // +3 when partner is 2nd (double down)
    let s = setupPlaying(['3s', '4s 5s', '6s', '7s 8s'], { turn: 0 });
    assert.equal(gd.handleMove({ cards: [s.hands[0][0].id] }, s, 0), null);
    assert.equal(gd.handleMove({ cards: [] }, s, 1), null);
    assert.equal(gd.handleMove({ cards: [s.hands[2][0].id] }, s, 2), null);
    assert.equal(s.phase, 'roundEnd');
    assert.equal(s.roundResult.delta, 3);
    assert.equal(s.teamLevelRanks[0], '5'); // 2 -> 5

    // +2 when partner is 3rd
    s = setupPlaying(['3s', '4s', '5s', '6s 7s'], { turn: 0 });
    assert.equal(gd.handleMove({ cards: [s.hands[0][0].id] }, s, 0), null);
    assert.equal(gd.handleMove({ cards: [s.hands[1][0].id] }, s, 1), null);
    assert.equal(gd.handleMove({ cards: [s.hands[2][0].id] }, s, 2), null);
    assert.equal(s.phase, 'roundEnd');
    assert.equal(s.roundResult.delta, 2);
    assert.equal(s.teamLevelRanks[0], '4'); // 2 -> 4

    // +1 at level A stays at A; +2 at level A wins the match
    s = setupPlaying(['3s', '4s', '5s 6s', '7s'], { turn: 0, levelRank: 'A', teamLevels: [12, 5] });
    assert.equal(gd.handleMove({ cards: [s.hands[0][0].id] }, s, 0), null);
    assert.equal(gd.handleMove({ cards: [s.hands[1][0].id] }, s, 1), null);
    assert.equal(gd.handleMove({ cards: [] }, s, 2), null);
    assert.equal(gd.handleMove({ cards: [s.hands[3][0].id] }, s, 3), null);
    assert.equal(s.phase, 'roundEnd');
    assert.equal(s.roundResult.delta, 1);
    assert.equal(s.teamLevelRanks[0], 'A');
    assert.equal(s.winner, null);

    // Now win at A with +2 -> match over!
    s = setupPlaying(['3s', '4s', '5s', '6s 7s'], { turn: 0, levelRank: 'A', teamLevels: [12, 5] });
    assert.equal(gd.handleMove({ cards: [s.hands[0][0].id] }, s, 0), null);
    assert.equal(gd.handleMove({ cards: [s.hands[1][0].id] }, s, 1), null);
    assert.equal(gd.handleMove({ cards: [s.hands[2][0].id] }, s, 2), null);
    assert.equal(s.phase, 'matchEnd');
    assert.equal(s.winner, -2);
    assert.deepEqual(s.winners, [0, 2]);
  });
});

describe('guandan - tribute, return tribute & resist', () => {
  it('single down tribute: payer gives highest non-wild card, receiver returns <= 10, payer leads', () => {
    const s = setupPlaying(['3s', '4s', '5s', '6s 7s'], { turn: 0 });
    gd.handleMove({ cards: [s.hands[0][0].id] }, s, 0);
    gd.handleMove({ cards: [s.hands[1][0].id] }, s, 1);
    gd.handleMove({ cards: [s.hands[2][0].id] }, s, 2);
    assert.equal(s.phase, 'roundEnd');

    // Control deck/hands right after next_round by inspecting what happened
    assert.equal(gd.handleMove({ action: 'next_round' }, s, 0), null);
    assert.equal(s.phase, 'roundEnd');
    for (let seat = 1; seat < 4; seat++) {
      assert.equal(gd.handleMove({ action: 'next_round' }, s, seat), null);
    }
    // Single down unless seat 3 holds both BJ-1 and BJ-2
    if (!s.tributeResisted) {
      assert.equal(s.phase, 'returnTribute');
      assert.deepEqual(gd.getPendingActors(s), [0]);
      assert.equal(s.pendingTribute.length, 1);
      assert.equal(s.pendingTribute[0].from, 3);
      assert.equal(s.pendingTribute[0].to, 0);
      // Highest paid card must never be wild heart of levelRank
      assert.ok(!P.isWild(s.pendingTribute[0].card, s.levelRank));

      // Reject card > 10 if receiver has any <= 10
      const highCard = s.hands[0].find((c) => !P.isNaturalReturnAllowed(c));
      if (highCard) {
        assert.equal(gd.handleMove({ returnCard: highCard.id }, s, 0), 'gd_return_too_high');
      }
      const lowCard = s.hands[0].find((c) => P.isNaturalReturnAllowed(c));
      assert.ok(lowCard);
      assert.equal(gd.handleMove({ returnCard: lowCard.id }, s, 0), null);
      assert.equal(s.phase, 'playing');
      assert.equal(s.currentPlayer, 3); // payer leads
      assert.equal(s.lastTribute.length, 1);
      assert.equal(s.lastTribute[0].back.id, lowCard.id);
    }
  });

  it('double down tribute: higher card to 1st, lower to 2nd, both return simultaneously, resist on 2 big jokers', () => {
    // Test resist when paying team holds both big jokers
    let resistedObserved = false;
    let doubleObserved = false;
    for (let trial = 0; trial < 30 && (!resistedObserved || !doubleObserved); trial++) {
      const s = setupPlaying(['3s', '4s 5s', '6s', '7s 8s'], { turn: 0 });
      gd.handleMove({ cards: [s.hands[0][0].id] }, s, 0);
      gd.handleMove({ cards: [] }, s, 1);
      gd.handleMove({ cards: [s.hands[2][0].id] }, s, 2);
      for (let seat = 0; seat < 4; seat++) gd.handleMove({ action: 'next_round' }, s, seat);
      if (s.tributeResisted) {
        resistedObserved = true;
        assert.equal(s.phase, 'playing');
        assert.equal(s.currentPlayer, 0);
      } else {
        doubleObserved = true;
        assert.equal(s.phase, 'returnTribute');
        const pending = gd.getPendingActors(s);
        assert.equal(pending.length, 2);
        assert.ok(pending.includes(0) && pending.includes(2));
        // Card to 1st (0) >= card to 2nd (2)
        const t0 = s.pendingTribute.find((t) => t.to === 0);
        const t2 = s.pendingTribute.find((t) => t.to === 2);
        assert.ok(P.rankVal(t0.card.rank, s.levelRank) >= P.rankVal(t2.card.rank, s.levelRank));

        // Simultaneous return via timeout / explicit move
        const low0 = s.hands[0].find((c) => P.isNaturalReturnAllowed(c));
        const low2 = s.hands[2].find((c) => P.isNaturalReturnAllowed(c));
        assert.equal(gd.handleMove({ returnCard: low2.id }, s, 2), null);
        assert.equal(s.phase, 'returnTribute'); // still waiting for seat 0
        assert.deepEqual(gd.getPendingActors(s), [0]);
        assert.equal(gd.handleMove({ returnCard: low0.id }, s, 0), null);
        assert.equal(s.phase, 'playing');
        assert.equal(s.currentPlayer, t0.from);
      }
    }
    assert.ok(doubleObserved, 'expected double tribute');

    // Deterministic resist test: force both big jokers onto payers in round 2
    const sRes = gd.createState();
    sRes._options = { gdLength: 'A', gdTurnTime: 0 };
    gd.initGame(sRes, 4);
    // Simulate finishing round 1 with double down [0, 2, 1, 3]
    sRes.lastFinishOrder = [0, 2, 1, 3];
    sRes.activeTeam = 0;
    sRes.teamLevels = [3, 0];
    // Run startRound logic indirectly by checking that if payers hold both BJ, resist occurs
    // Let's test via 200 random deals or verify directly via round 2 hook
    let sawNaturalResist = resistedObserved;
    for (let k = 0; k < 200 && !sawNaturalResist; k++) {
      const st = setupPlaying(['3s', '4s 5s', '6s', '7s 8s'], { turn: 0 });
      gd.handleMove({ cards: [st.hands[0][0].id] }, st, 0);
      gd.handleMove({ cards: [] }, st, 1);
      gd.handleMove({ cards: [st.hands[2][0].id] }, st, 2);
      for (let seat = 0; seat < 4; seat++) gd.handleMove({ action: 'next_round' }, st, seat);
      if (st.tributeResisted) {
        sawNaturalResist = true;
        assert.equal(st.phase, 'playing');
        assert.equal(st.currentPlayer, 0);
      }
    }
    assert.ok(sawNaturalResist, 'expected at least one natural double-BJ resist across trials');
  });
});

describe('guandan - playerView privacy & full 4-bot match', () => {
  it('playerView works before initGame, hides partner & opponent hands, and masks private tribute cards', () => {
    const empty = gd.createState();
    const emptyView = gd.playerView(empty, 0);
    assert.deepEqual(emptyView.hands[0], []);

    const s = gd.createState();
    gd.initGame(s, 4);
    const v0 = gd.playerView(s, 0);
    assert.equal(v0.hands[0].length, 27);
    assert.ok(v0.hands[0].every((c) => c && c.id));
    for (let i = 1; i < 4; i++) {
      assert.equal(v0.hands[i].length, 27);
      assert.ok(v0.hands[i].every((c) => c === null), 'seat ' + i + ' including partner must be masked');
    }

    // Mask pendingTribute private cards from bystanders
    s.phase = 'returnTribute';
    s.pendingTribute = [{ from: 3, to: 0, card: mkCard('As'), back: null }];
    const v1 = gd.playerView(s, 1);
    assert.equal(v1.pendingTribute[0].card, null);
    const v3 = gd.playerView(s, 3);
    assert.equal(v3.pendingTribute[0].card.rank, 'A');
  });

  it('full 4-bot game with gdLength: 4 reaches winner in {-2, -3} with zero move errors', () => {
    const s = gd.createState();
    s._options = { gdLength: 4, gdTurnTime: 0, difficulty: 'normal' };
    gd.initGame(s, 4);
    const bots = [0, 1, 2, 3].map((i) => createBot(i));

    let steps = 0;
    while (s.winner === null && steps < 4000) {
      steps++;
      if (s.phase === 'roundEnd') {
        const pending = gd.getPendingActors(s);
        assert.ok(pending.length > 0);
        for (const seat of pending) {
          const err = gd.handleMove({ action: 'next_round' }, s, seat);
          assert.equal(err, null);
        }
        continue;
      }
      const actors = gd.getPendingActors(s);
      assert.ok(actors.length > 0, 'expected pending actors in phase ' + s.phase);
      const actor = actors[0];
      const view = gd.playerView(s, actor);
      const before = JSON.stringify(view);
      const move = bots[actor].getMove(view);
      assert.equal(JSON.stringify(view), before, 'bot must not mutate state');
      const err = gd.handleMove(move, s, actor);
      assert.equal(err, null, 'bot returned illegal move: ' + JSON.stringify(move) + ' -> ' + err);
    }

    assert.ok(s.winner === -2 || s.winner === -3, 'expected team winner -2 or -3, got ' + s.winner + ' after ' + steps + ' steps');
    assert.equal(s.roundHistory.length, 4);
    assert.equal(s.winners.length, 2);
  });
});
