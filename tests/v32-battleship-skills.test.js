'use strict';
// Tests for Battleship captain skills mode (room option bsSkills).
const test = require('node:test');
const assert = require('node:assert/strict');

const battleship = require('../games/battleship');
const battleshipBot = require('../bots/battleship');

function makeSkillsState(opts) {
  const s = battleship.createState();
  s._options = Object.assign({ bsSkills: true }, opts || {});
  battleship.initGame(s, 2);
  return s;
}

function placeFleet(state, idx) {
  const sizes = state.shipSizes;
  for (let i = 0; i < sizes.length; i++) {
    const err = battleship.handleMove(
      { r: i, c: 0, orientation: 'h', size: sizes[i] },
      state,
      idx
    );
    assert.equal(err, null);
  }
}

function setupBattle(c0, c1, opts) {
  const s = makeSkillsState(opts);
  placeFleet(s, 0);
  placeFleet(s, 1);
  assert.equal(battleship.handleMove({ type: 'captain', captain: c0 || 'air' }, s, 0), null);
  assert.equal(s.phase, 'placing');
  assert.equal(battleship.handleMove({ type: 'captain', captain: c1 || 'torpedo' }, s, 1), null);
  assert.equal(s.phase, 'shooting');
  assert.equal(s.currentPlayer, 0);
  return s;
}

test('bsSkills OFF keeps classic mode and rejects captain/skill moves', () => {
  const s = battleship.createState();
  s._options = { bsSkills: false };
  battleship.initGame(s, 2);
  placeFleet(s, 0);
  assert.equal(battleship.handleMove({ type: 'captain', captain: 'air' }, s, 0), 'bs_skills_off');
  placeFleet(s, 1);
  assert.equal(s.phase, 'shooting');
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'sonar', r: 0, c: 0 }, s, 0), 'bs_skills_off');
  const view = battleship.playerView(s, 0);
  assert.equal(view.bsSkills, undefined);
});

test('bsSkills accepts string true option', () => {
  const s = battleship.createState();
  s._options = { bsSkills: 'true' };
  battleship.initGame(s, 2);
  placeFleet(s, 0);
  placeFleet(s, 1);
  // Still placing because captains are not chosen yet
  assert.equal(s.phase, 'placing');
  assert.equal(battleship.needsPlacementAction(s, 0), true);
  assert.equal(battleship.needsPlacementAction(s, 1), true);
  assert.equal(battleship.handleMove({ type: 'captain', captain: 'air' }, s, 0), null);
  assert.equal(battleship.needsPlacementAction(s, 0), false);
  assert.equal(battleship.handleMove({ type: 'captain', captain: 'shield' }, s, 1), null);
  assert.equal(s.phase, 'shooting');
  assert.equal(s.energy[0], 1);
});

test('playerView guards unset fields before initGame', () => {
  assert.doesNotThrow(() => battleship.playerView({}, 0));
  assert.doesNotThrow(() => battleship.playerView({}, -1));
  assert.doesNotThrow(() => battleship.playerView(battleship.createState(), 0));
  assert.equal(battleship.playerView(null, 0), null);
});

test('captains are hidden during placing and public once shooting starts', () => {
  const s = makeSkillsState();
  assert.equal(battleship.handleMove({ type: 'captain', captain: 'scout' }, s, 0), null);
  const v0 = battleship.playerView(s, 0);
  const v1 = battleship.playerView(s, 1);
  const vs = battleship.playerView(s, -1);
  assert.equal(v0.myCaptain, 'scout');
  assert.equal(v0.captains[1], null);
  assert.equal(v1.captains[0], null);
  assert.equal(vs.captains[0], null);

  placeFleet(s, 0);
  placeFleet(s, 1);
  assert.equal(battleship.handleMove({ type: 'captain', captain: 'shield' }, s, 1), null);
  assert.deepEqual(battleship.playerView(s, 0).captains, ['scout', 'shield']);
  assert.deepEqual(battleship.playerView(s, 1).captains, ['scout', 'shield']);
  assert.deepEqual(battleship.playerView(s, -1).captains, ['scout', 'shield']);
});

test('energy gains +1 at start of each turn and caps at 8', () => {
  const s = setupBattle('air', 'torpedo');
  assert.equal(s.energy[0], 1);
  assert.equal(s.energy[1], 0);
  // Turn 0 -> P0 shoots, turn passes to P1 (energy becomes 1)
  assert.equal(battleship.handleMove({ r: 9, c: 9 }, s, 0), null);
  assert.equal(s.energy[1], 1);
  // Turn 1 -> P1 shoots, turn passes to P0 (energy becomes 2)
  assert.equal(battleship.handleMove({ r: 9, c: 9 }, s, 1), null);
  assert.equal(s.energy[0], 2);

  s.energy[0] = 8;
  assert.equal(battleship.handleMove({ r: 9, c: 8 }, s, 0), null);
  assert.equal(battleship.handleMove({ r: 9, c: 8 }, s, 1), null);
  assert.equal(s.energy[0], 8, 'energy capped at 8');
});

test('sonar (2 energy) scans 3x3 privately for unhit ship cells only', () => {
  const s = setupBattle('air', 'torpedo');
  s.energy[0] = 2;
  // Area around (1,1) contains P1 ships on rows 0,1,2
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'sonar', r: 1, c: 1 }, s, 0), null);
  assert.equal(s.energy[0], 0);
  assert.equal(s.currentPlayer, 1);

  const v0 = battleship.playerView(s, 0);
  const v1 = battleship.playerView(s, 1);
  const vs = battleship.playerView(s, -1);
  assert.equal(v0.mySonarResults.length, 1);
  assert.equal(v0.mySonarResults[0].found, true);
  assert.deepEqual(v1.mySonarResults, []);
  assert.deepEqual(vs.mySonarResults, []);
  assert.equal(v1.lastSkill.found, undefined);
  assert.equal(v1.lastSkill.r, undefined);
  assert.equal(vs.lastSkill.found, undefined);

  // Area around (8,8) has no ships
  s.currentPlayer = 0;
  s.energy[0] = 2;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'sonar', r: 8, c: 8 }, s, 0), null);
  const v0b = battleship.playerView(s, 0);
  assert.equal(v0b.mySonarResults[1].found, false);

  // Hit cells do not count as unhit ship cells
  s.ships[1].forEach((sh) => sh.cells.forEach((cl) => { cl.hit = true; }));
  s.ships[1][4].cells[0].hit = false; // only (4,0) remains unhit
  s.currentPlayer = 0;
  s.energy[0] = 2;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'sonar', r: 1, c: 1 }, s, 0), null);
  const v0c = battleship.playerView(s, 0);
  const updated = v0c.mySonarResults.find((x) => x.r === 1 && x.c === 1);
  assert.equal(updated.found, false);
});

test('bomb (4 energy) fires plus shape, handles edges, and refuses all-shot targets', () => {
  const s = setupBattle('air', 'torpedo');
  s.energy[0] = 3;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'bomb', r: 0, c: 0 }, s, 0), 'bs_not_enough_energy');

  s.energy[0] = 4;
  // Corner (0,0) plus shape: (0,0), (1,0), (0,1)
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'bomb', r: 0, c: 0 }, s, 0), null);
  assert.equal(s.energy[0], 0);
  assert.equal(s.shots[0].length, 3);
  assert.equal(s.lastSkill.skill, 'bomb');
  assert.equal(s.lastSkill.shots.length, 3);

  // Shooting exact same corner again refuses without spending energy
  s.currentPlayer = 0;
  s.energy[0] = 4;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'bomb', r: 0, c: 0 }, s, 0), 'bs_no_valid_targets');
  assert.equal(s.energy[0], 4);
});

test('air ultimate (6 energy) fires 6 random unshot cells and rejects wrong captain', () => {
  const s = setupBattle('air', 'torpedo');
  s.energy[1] = 6;
  s.currentPlayer = 1;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'air' }, s, 1), 'bs_wrong_captain');

  s.currentPlayer = 0;
  s.energy[0] = 6;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'air' }, s, 0), null);
  assert.equal(s.energy[0], 0);
  assert.equal(s.shots[0].length, 6);
  const uniq = new Set(s.shots[0].map((x) => x.r + ',' + x.c));
  assert.equal(uniq.size, 6);
});

test('torpedo ultimate (6 energy) shoots left to right and stops at first hit', () => {
  const s = setupBattle('torpedo', 'air');
  // Place P1's destroyer at row 9, cols 4-5
  s.ships[1] = [
    { type: 'carrier', cells: [{ r: 0, c: 0, hit: false }, { r: 0, c: 1, hit: false }, { r: 0, c: 2, hit: false }, { r: 0, c: 3, hit: false }, { r: 0, c: 4, hit: false }] },
    { type: 'battleship', cells: [{ r: 1, c: 0, hit: false }, { r: 1, c: 1, hit: false }, { r: 1, c: 2, hit: false }, { r: 1, c: 3, hit: false }] },
    { type: 'cruiser', cells: [{ r: 2, c: 0, hit: false }, { r: 2, c: 1, hit: false }, { r: 2, c: 2, hit: false }] },
    { type: 'submarine', cells: [{ r: 3, c: 0, hit: false }, { r: 3, c: 1, hit: false }, { r: 3, c: 2, hit: false }] },
    { type: 'destroyer', cells: [{ r: 9, c: 4, hit: false }, { r: 9, c: 5, hit: false }] },
  ];
  s.energy[0] = 6;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'torpedo', row: 9 }, s, 0), null);
  assert.equal(s.energy[0], 0);
  assert.equal(s.shots[0].length, 5); // cols 0,1,2,3 (miss) and 4 (hit)
  assert.equal(s.shots[0][4].r, 9);
  assert.equal(s.shots[0][4].c, 4);
  assert.equal(s.shots[0][4].result, 'hit');
});

test('scout ultimate (6 energy) privately reveals one unhit enemy ship cell', () => {
  const s = setupBattle('scout', 'air');
  s.energy[0] = 6;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'scout' }, s, 0), null);
  assert.equal(s.energy[0], 0);
  const v0 = battleship.playerView(s, 0);
  const v1 = battleship.playerView(s, 1);
  const vs = battleship.playerView(s, -1);
  assert.equal(v0.myScoutReveals.length, 1);
  const rev = v0.myScoutReveals[0];
  const onEnemyShip = s.ships[1].some((sh) => sh.cells.some((cl) => cl.r === rev.r && cl.c === rev.c && !cl.hit));
  assert.equal(onEnemyShip, true);
  assert.deepEqual(v1.myScoutReveals, []);
  assert.deepEqual(vs.myScoutReveals, []);
  assert.equal(v1.lastSkill.r, undefined);
  assert.equal(vs.lastSkill.r, undefined);
});

test('shield ultimate (6 energy) hides target, blocks next hit, allows re-shot, and works vs torpedo/bomb', () => {
  const s = setupBattle('shield', 'torpedo');
  s.energy[0] = 6;
  // Shield P0's carrier (shipId 0, row 0 cols 0..4)
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'shield', shipId: 0 }, s, 0), null);
  assert.equal(s.energy[0], 0);

  const v0 = battleship.playerView(s, 0);
  const v1 = battleship.playerView(s, 1);
  const vs = battleship.playerView(s, -1);
  assert.equal(v0.myShield, 0);
  assert.equal(v1.myShield, null);
  assert.equal(vs.myShield, null);
  assert.equal(v1.lastSkill.shipId, undefined);

  // P1 shoots (0,0) -> blocked! Shield consumed, cell NOT recorded in shots[1]
  assert.equal(battleship.handleMove({ r: 0, c: 0 }, s, 1), null);
  assert.equal(s.lastShotResult.result, 'blocked');
  assert.equal(s.shields[0], null);
  assert.equal(s.ships[0][0].cells[0].hit, false);
  assert.equal(s.shots[1].length, 0);

  // P1 can shoot (0,0) again and hit normally
  s.currentPlayer = 1;
  assert.equal(battleship.handleMove({ r: 0, c: 0 }, s, 1), null);
  assert.equal(s.lastShotResult.result, 'hit');
  assert.equal(s.ships[0][0].cells[0].hit, true);

  // Shield also stops a torpedo on its shielded cell
  s.currentPlayer = 0;
  s.energy[0] = 6;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'shield', shipId: 1 }, s, 0), null); // row 1
  s.energy[1] = 6;
  assert.equal(battleship.handleMove({ type: 'skill', skill: 'torpedo', row: 1 }, s, 1), null);
  assert.equal(s.lastShotResult.result, 'blocked');
  assert.equal(s.shields[0], null);
  assert.equal(s.ships[0][1].cells[0].hit, false);
  assert.equal(s.shots[1].some((x) => x.r === 1 && x.c === 0), false);
});

test('bots finish whole games with bsSkills on using playerView only, across all difficulties', () => {
  for (const difficulty of ['easy', 'normal', 'hard', 'nightmare']) {
    const s = makeSkillsState({ difficulty });
    const bots = [battleshipBot.createBot(0), battleshipBot.createBot(1)];

    // Placing phase (ships + captains)
    let guard = 0;
    while (s.phase === 'placing' && guard++ < 40) {
      for (const idx of [0, 1]) {
        if (!battleship.needsPlacementAction(s, idx)) continue;
        const view = battleship.playerView(s, idx);
        view._options = s._options;
        const snap = JSON.stringify(view);
        const mv = bots[idx].getMove(view);
        assert.equal(JSON.stringify(view), snap, 'bot must not mutate view');
        assert.equal(battleship.handleMove(mv, s, idx), null, difficulty + ' placing err: ' + JSON.stringify(mv));
      }
    }
    assert.equal(s.phase, 'shooting', difficulty + ' should enter shooting');
    assert.ok(s.captains[0] && s.captains[1]);

    // Shooting phase
    let turns = 0;
    while (s.phase === 'shooting' && turns++ < 300) {
      const cp = s.currentPlayer;
      const view = battleship.playerView(s, cp);
      view._options = s._options;
      const snap = JSON.stringify(view);
      const mv = bots[cp].getMove(view);
      assert.equal(JSON.stringify(view), snap, 'bot must not mutate view');
      assert.equal(battleship.handleMove(mv, s, cp), null, difficulty + ' turn ' + turns + ' move err: ' + JSON.stringify(mv));
    }
    assert.equal(s.phase, 'over', difficulty + ' should finish game');
    assert.ok(s.winner === 0 || s.winner === 1);
  }
});
