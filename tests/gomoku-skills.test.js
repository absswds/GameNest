const test = require('node:test');
const assert = require('node:assert/strict');
const gomoku = require('../games/gomoku');
const gomokuBot = require('../bots/gomoku');

function makeSkillState(opts = {}) {
  const s = gomoku.createState();
  s._options = { gkSkills: true, ...opts };
  gomoku.initGame(s, 2);
  return s;
}

function unlockSkills(s) {
  s.placedCount = [3, 3];
}

test('gkSkills off preserves default behaviour and rejects skill moves', () => {
  const s = gomoku.createState();
  s._options = { renju: true };
  gomoku.initGame(s, 2);
  assert.equal(s.skills, undefined);
  assert.equal(gomoku.isSkills(s), false);
  assert.equal(gomoku.handleMove({ skill: 'blow', row: 0, col: 0 }, s, 0), 'gk_skills_disabled');

  // Renju still active when gkSkills is off
  s.board[7][5] = 0; s.board[7][6] = 0;
  s.board[5][7] = 0; s.board[6][7] = 0;
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 0), 'gk_forbidden');
});

test('gkSkills supports string true and ignores renju option', () => {
  const s = makeSkillState({ gkSkills: 'true', renju: true });
  assert.equal(gomoku.isSkills(s), true);
  // Black double-three is allowed when gkSkills is on
  s.board[7][5] = 0; s.board[7][6] = 0;
  s.board[5][7] = 0; s.board[6][7] = 0;
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 0), null);
  assert.equal(s.board[7][7], 0);
  assert.deepEqual(s.forbidden, []);
  // White turn back to black: still no forbidden points listed
  assert.equal(gomoku.handleMove({ row: 0, col: 0 }, s, 1), null);
  assert.deepEqual(s.forbidden, []);
});

test('initGame deals 3 distinct skills out of 4 per player and resets per game', () => {
  const s1 = makeSkillState();
  for (const p of [0, 1]) {
    assert.equal(s1.skills[p].length, 3);
    assert.equal(new Set(s1.skills[p]).size, 3);
    for (const sk of s1.skills[p]) assert.ok(gomoku.SKILLS.includes(sk));
  }
  assert.deepEqual(s1.skillsUsed, [[], []]);
  assert.deepEqual(s1.seals, []);
  assert.deepEqual(s1.placedCount, [0, 0]);

  // Simulate best-of-N next game
  s1.skillsUsed[0].push(s1.skills[0][0]);
  s1.seals.push({ row: 4, col: 4, turnsLeft: 2, by: 0 });
  s1.placedCount = [5, 4];

  const s2 = makeSkillState();
  assert.deepEqual(s2.skillsUsed, [[], []]);
  assert.deepEqual(s2.seals, []);
  assert.deepEqual(s2.placedCount, [0, 0]);
  assert.equal(s2.skills[0].length, 3);
  assert.equal(s2.skills[1].length, 3);
});

test('skills are locked until each side has placed 3 stones', () => {
  const s = makeSkillState();
  s.skills = [['blow', 'shift', 'seal'], ['blow', 'shift', 'double']];
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 0), null);
  assert.equal(gomoku.handleMove({ row: 7, col: 8 }, s, 1), null);
  assert.equal(gomoku.handleMove({ row: 6, col: 7 }, s, 0), null);
  assert.equal(gomoku.handleMove({ row: 6, col: 8 }, s, 1), null);
  assert.equal(gomoku.handleMove({ row: 5, col: 7 }, s, 0), null);
  // Black placed 3, White only placed 2 -> still locked
  assert.deepEqual(s.placedCount, [3, 2]);
  assert.equal(gomoku.handleMove({ skill: 'blow', row: 7, col: 7 }, s, 1), 'gk_skills_locked');
  // White places 3rd stone -> unlocked
  assert.equal(gomoku.handleMove({ row: 5, col: 8 }, s, 1), null);
  assert.deepEqual(s.placedCount, [3, 3]);
  assert.equal(gomoku.handleMove({ skill: 'blow', row: 7, col: 8 }, s, 0), null);
  assert.equal(s.board[7][8], null);
  assert.equal(s.currentPlayer, 1);
  // Cannot reuse or use unowned skill
  assert.equal(gomoku.handleMove({ skill: 'seal', row: 1, col: 1 }, s, 1), 'gk_skill_not_owned');
  assert.equal(gomoku.handleMove({ row: 1, col: 1 }, s, 1), null);
  assert.equal(gomoku.handleMove({ skill: 'blow', row: 1, col: 1 }, s, 0), 'gk_skill_used');
});

test('blow removes only opponent stones and never creates five', () => {
  const s = makeSkillState();
  s.skills = [['blow', 'shift', 'seal'], ['blow', 'shift', 'seal']];
  unlockSkills(s);
  s.board[4][4] = 0;
  s.board[4][5] = 1;

  assert.equal(gomoku.handleMove({ skill: 'blow', row: 4, col: 4 }, s, 0), 'gk_invalid_target');
  assert.equal(gomoku.handleMove({ skill: 'blow', row: 0, col: 0 }, s, 0), 'gk_invalid_target');
  assert.equal(gomoku.handleMove({ skill: 'blow', row: 4, col: 5 }, s, 0), null);
  assert.equal(s.board[4][5], null);
  assert.equal(s.winner, null);
  assert.equal(s.currentPlayer, 1);
});

test('shift moves own stone to 8-neighbour empty unsealed cell and checks five', () => {
  const s = makeSkillState();
  s.skills = [['shift', 'seal', 'blow'], ['shift', 'seal', 'blow']];
  unlockSkills(s);
  s.board[7][1] = 0;
  s.board[7][2] = 0;
  s.board[7][3] = 0;
  s.board[7][4] = 0;
  s.board[6][4] = 0; // diagonal neighbour of (7,5)
  s.board[9][9] = 1;
  s.seals = [{ row: 6, col: 5, turnsLeft: 3, by: 1 }];

  // Reject opponent stone, same cell, distance 2, occupied, sealed
  assert.equal(gomoku.handleMove({ skill: 'shift', from: { row: 9, col: 9 }, to: { row: 9, col: 8 } }, s, 0), 'gk_invalid_target');
  assert.equal(gomoku.handleMove({ skill: 'shift', from: { row: 6, col: 4 }, to: { row: 6, col: 4 } }, s, 0), 'gk_invalid_position');
  assert.equal(gomoku.handleMove({ skill: 'shift', from: { row: 6, col: 4 }, to: { row: 6, col: 6 } }, s, 0), 'gk_invalid_position');
  assert.equal(gomoku.handleMove({ skill: 'shift', from: { row: 6, col: 4 }, to: { row: 7, col: 4 } }, s, 0), 'gk_position_occupied');
  assert.equal(gomoku.handleMove({ skill: 'shift', from: { row: 6, col: 4 }, to: { row: 6, col: 5 } }, s, 0), 'gk_cell_sealed');

  // Diagonal shift (6,4) -> (7,5) completes five for Black
  assert.equal(gomoku.handleMove({ skill: 'shift', from: { row: 6, col: 4 }, to: { row: 7, col: 5 } }, s, 0), null);
  assert.equal(s.board[6][4], null);
  assert.equal(s.board[7][5], 0);
  assert.equal(s.winner, 0);
});

test('seal blocks both sides for 4 turns with countdown', () => {
  const s = makeSkillState();
  s.skills = [['seal', 'blow', 'shift'], ['seal', 'blow', 'shift']];
  unlockSkills(s);
  s.board[2][2] = 0;

  assert.equal(gomoku.handleMove({ skill: 'seal', row: 2, col: 2 }, s, 0), 'gk_position_occupied');
  assert.equal(gomoku.handleMove({ skill: 'seal', row: 7, col: 7 }, s, 0), null);
  assert.equal(s.seals.length, 1);
  assert.deepEqual({ row: s.seals[0].row, col: s.seals[0].col, turnsLeft: s.seals[0].turnsLeft }, { row: 7, col: 7, turnsLeft: 4 });

  // Turn 1 (P1): blocked, countdown 4 -> 3 after move
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 1), 'gk_cell_sealed');
  assert.equal(gomoku.handleMove({ row: 0, col: 0 }, s, 1), null);
  assert.equal(s.seals[0].turnsLeft, 3);

  // Turn 2 (P0): blocked, countdown 3 -> 2
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 0), 'gk_cell_sealed');
  assert.equal(gomoku.handleMove({ row: 0, col: 1 }, s, 0), null);
  assert.equal(s.seals[0].turnsLeft, 2);

  // Turn 3 (P1): blocked, countdown 2 -> 1
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 1), 'gk_cell_sealed');
  assert.equal(gomoku.handleMove({ row: 0, col: 2 }, s, 1), null);
  assert.equal(s.seals[0].turnsLeft, 1);

  // Turn 4 (P0): blocked, countdown 1 -> expires
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 0), 'gk_cell_sealed');
  assert.equal(gomoku.handleMove({ row: 0, col: 3 }, s, 0), null);
  assert.equal(s.seals.length, 0);

  // Turn 5 (P1): playable again
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 1), null);
  assert.equal(s.board[7][7], 1);
});

test('double places two stones and forbids second stone completing five', () => {
  const s = makeSkillState();
  s.skills = [['double', 'blow', 'seal'], ['double', 'blow', 'seal']];
  unlockSkills(s);
  s.board[7][0] = 0;
  s.board[7][1] = 0;
  s.board[7][2] = 0;

  // Trying to extend 3 -> 4 -> 5 in one double must fail without mutating board or consuming skill
  assert.equal(gomoku.handleMove({ skill: 'double', stones: [{ row: 7, col: 3 }, { row: 7, col: 4 }] }, s, 0), 'gk_double_no_five');
  assert.equal(s.board[7][3], null);
  assert.equal(s.board[7][4], null);
  assert.deepEqual(s.skillsUsed[0], []);

  // Same cell rejected
  assert.equal(gomoku.handleMove({ skill: 'double', stones: [{ row: 2, col: 2 }, { row: 2, col: 2 }] }, s, 0), 'gk_invalid_position');

  // Building a 4 + separate stone is legal and increments placedCount by 2
  assert.equal(gomoku.handleMove({ skill: 'double', stones: [{ row: 7, col: 3 }, { row: 2, col: 2 }] }, s, 0), null);
  assert.equal(s.board[7][3], 0);
  assert.equal(s.board[2][2], 0);
  assert.equal(s.placedCount[0], 5);
  assert.equal(s.winner, null);
  assert.deepEqual(s.skillsUsed[0], ['double']);

  // First stone completing five wins immediately
  const s2 = makeSkillState();
  s2.skills = [['double', 'blow', 'seal'], ['double', 'blow', 'seal']];
  unlockSkills(s2);
  s2.board[5][0] = 0; s2.board[5][1] = 0; s2.board[5][2] = 0; s2.board[5][3] = 0;
  assert.equal(gomoku.handleMove({ skill: 'double', stones: [{ row: 5, col: 4 }, { row: 0, col: 0 }] }, s2, 0), null);
  assert.equal(s2.winner, 0);
});

test('full board ends in a draw', () => {
  const s = makeSkillState();
  // (Math.floor(r / 2) + c) % 2 has no 5-in-a-row in any direction (max run 2/3)
  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      if (r === 14 && c === 14) continue;
      s.board[r][c] = (Math.floor(r / 2) + c) % 2;
    }
  }
  s.currentPlayer = 0;
  assert.equal(gomoku.handleMove({ row: 14, col: 14 }, s, 0), null);
  assert.equal(s.winner, -1);
});

test('playerView guards unset state and keeps skills public without mutating', () => {
  const raw = gomoku.createState();
  raw._options = { gkSkills: true };
  // Before initGame
  assert.equal(gomoku.playerView(raw, 0), raw);
  assert.equal(gomoku.playerView(null, 0), null);

  gomoku.initGame(raw, 2);
  const before = JSON.stringify(raw);
  const v0 = gomoku.playerView(raw, 0);
  const v1 = gomoku.playerView(raw, 1);
  assert.equal(JSON.stringify(raw), before);
  assert.deepEqual(v0.skills, raw.skills);
  assert.deepEqual(v1.skills, raw.skills);
});

test('bot uses blow against opponent open four and double to create open four', () => {
  // Blow defense against opponent open four
  const sb = makeSkillState({ difficulty: 'hard' });
  sb.skills = [['blow', 'seal', 'shift'], ['blow', 'seal', 'shift']];
  unlockSkills(sb);
  sb.board[7][5] = 1; sb.board[7][6] = 1; sb.board[7][7] = 1; sb.board[7][8] = 1;
  sb.board[2][2] = 0; sb.board[2][3] = 0; sb.board[2][4] = 0;
  sb.currentPlayer = 0;
  const beforeB = JSON.stringify(sb);
  const moveB = gomokuBot.createBot(0).getMove(gomoku.playerView(sb, 0));
  assert.equal(JSON.stringify(sb), beforeB, 'bot must not mutate state');
  assert.equal(moveB.skill, 'blow');
  assert.equal(gomoku.handleMove(moveB, sb, 0), null);

  // Double offense to build an open four from 2 stones
  const sd = makeSkillState({ difficulty: 'hard' });
  sd.skills = [['double', 'seal', 'shift'], ['blow', 'seal', 'shift']];
  unlockSkills(sd);
  sd.board[7][5] = 0; sd.board[7][6] = 0;
  sd.board[2][2] = 1; sd.board[3][2] = 1;
  sd.currentPlayer = 0;
  const beforeD = JSON.stringify(sd);
  const moveD = gomokuBot.createBot(0).getMove(gomoku.playerView(sd, 0));
  assert.equal(JSON.stringify(sd), beforeD, 'bot must not mutate state');
  assert.equal(moveD.skill, 'double');
  assert.equal(gomoku.handleMove(moveD, sd, 0), null);
});

test('bots finish whole games cleanly on easy, normal and hard', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const s = makeSkillState({ difficulty });
    const bots = [gomokuBot.createBot(0), gomokuBot.createBot(1)];
    let turns = 0;
    let maxMs = 0;
    while (s.winner === null && turns < 260) {
      const p = s.currentPlayer;
      const view = gomoku.playerView(s, p);
      const before = JSON.stringify(view);
      const t0 = Date.now();
      const move = bots[p].getMove(view);
      const dt = Date.now() - t0;
      if (dt > maxMs) maxMs = dt;
      assert.equal(JSON.stringify(view), before, `bot (${difficulty}) mutated state`);
      const err = gomoku.handleMove(move, s, p);
      assert.equal(err, null, `bot (${difficulty}) returned illegal move ${JSON.stringify(move)}: ${err}`);
      turns++;
    }
    assert.notEqual(s.winner, null, `game (${difficulty}) did not finish within ${turns} turns`);
    if (difficulty === 'hard') {
      assert.ok(maxMs < 1500, `hard bot move took ${maxMs}ms`);
    }
  }
});
