// games/battleship.js — 战舰 (2 players)
// 10×10 board, 5 ships per player, per-player hidden view

const ROWS = 10;
const COLS = 10;
const SHIP_SIZES = [5, 4, 3, 3, 2];
const SHIP_NAMES = ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer'];
const CAPTAINS = ['air', 'torpedo', 'scout', 'shield'];
const MAX_ENERGY = 8;
const SKILL_COSTS = { sonar: 2, bomb: 4, air: 6, torpedo: 6, scout: 6, shield: 6 };

function skillsEnabled(state) {
  return !!(state && state._options && (state._options.bsSkills === true || state._options.bsSkills === 'true'));
}

function isSkills(state) {
  return !!(state && (state.bsSkills || skillsEnabled(state)));
}

function ensureSkillsFields(state) {
  if (!Array.isArray(state.captains) || state.captains.length < 2) state.captains = [null, null];
  if (!Array.isArray(state.energy) || state.energy.length < 2) state.energy = [0, 0];
  if (!Array.isArray(state.sonarResults) || state.sonarResults.length < 2) state.sonarResults = [[], []];
  if (!Array.isArray(state.scoutReveals) || state.scoutReveals.length < 2) state.scoutReveals = [[], []];
  if (!Array.isArray(state.shields) || state.shields.length < 2) state.shields = [null, null];
  if (state.lastSkill === undefined) state.lastSkill = null;
  if (typeof state.turnNumber !== 'number') state.turnNumber = 0;
}

exports.name = 'battleship';
exports.maxPlayers = 2;
exports.slow = true;  // a long think is normal here: ask the host later about someone who does not move
exports.CAPTAINS = CAPTAINS.slice();
exports.SKILL_COSTS = Object.assign({}, SKILL_COSTS);
exports.MAX_ENERGY = MAX_ENERGY;

exports.createState = function () {
  return {
    phase: 'placing',
    currentPlayer: 0,
    winner: null,
    ships: [[], []],
    shots: [[], []],
    shipSizes: SHIP_SIZES.slice(),
    placedCount: [0, 0],
    lastShotResult: null,
    _playerCount: 2,
  };
};

exports.initGame = function (state) {
  if (skillsEnabled(state)) {
    state.bsSkills = true;
    ensureSkillsFields(state);
  }
};

exports.needsPlacementAction = function (state, idx) {
  if (!state || state.phase !== 'placing') return false;
  if (state.placedCount && state.placedCount[idx] < (state.shipSizes || SHIP_SIZES).length) return true;
  if (isSkills(state)) {
    if (!state.captains || !state.captains[idx]) return true;
  }
  return false;
};

function inBounds(r, c) {
  return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

function getShipCells(r, c, orientation, size) {
  var cells = [];
  for (var i = 0; i < size; i++) {
    var cr = orientation === 'v' ? r + i : r;
    var cc = orientation === 'h' ? c + i : c;
    cells.push({ r: cr, c: cc });
  }
  return cells;
}

function canPlaceShip(ships, r, c, orientation, size) {
  var cells = getShipCells(r, c, orientation, size);
  for (var i = 0; i < cells.length; i++) {
    var cell = cells[i];
    if (!inBounds(cell.r, cell.c)) return false;
  }
  // Check overlap with existing ships
  for (var s = 0; s < ships.length; s++) {
    var ship = ships[s];
    for (var j = 0; j < ship.cells.length; j++) {
      for (var k = 0; k < cells.length; k++) {
        if (ship.cells[j].r === cells[k].r && ship.cells[j].c === cells[k].c) {
          return false;
        }
      }
    }
  }
  return true;
}

function isShipSunk(ship) {
  for (var i = 0; i < ship.cells.length; i++) {
    if (!ship.cells[i].hit) return false;
  }
  return true;
}

function allShipsSunk(ships) {
  for (var i = 0; i < ships.length; i++) {
    if (!isShipSunk(ships[i])) return false;
  }
  return ships.length > 0;
}

function findShipAt(ships, r, c) {
  for (var i = 0; i < ships.length; i++) {
    for (var j = 0; j < ships[i].cells.length; j++) {
      if (ships[i].cells[j].r === r && ships[i].cells[j].c === c) {
        return { ship: ships[i], shipIndex: i, cell: ships[i].cells[j] };
      }
    }
  }
  return null;
}

function hasShotAt(shots, r, c) {
  for (var i = 0; i < shots.length; i++) {
    if (shots[i].r === r && shots[i].c === c) return true;
  }
  return false;
}

function startBattle(state) {
  state.phase = 'shooting';
  state.currentPlayer = 0;
  if (isSkills(state)) {
    ensureSkillsFields(state);
    state.turnNumber = 1;
    state.energy[0] = Math.min(MAX_ENERGY, (state.energy[0] || 0) + 1);
  }
}

function advanceTurn(state, nextPlayer) {
  state.currentPlayer = nextPlayer;
  if (isSkills(state)) {
    ensureSkillsFields(state);
    state.turnNumber = (state.turnNumber || 0) + 1;
    state.energy[nextPlayer] = Math.min(MAX_ENERGY, (state.energy[nextPlayer] || 0) + 1);
  }
}

function fireSingleCell(state, playerIndex, r, c) {
  var enemyIdx = 1 - playerIndex;
  var enemyShips = state.ships[enemyIdx];
  var found = findShipAt(enemyShips, r, c);

  if (found) {
    // Shield check (skills mode): blocks the next shot that would hit this ship
    if (isSkills(state) && state.shields && state.shields[enemyIdx] === found.shipIndex && !found.cell.hit) {
      state.shields[enemyIdx] = null;
      return { r: r, c: c, result: 'blocked', shipType: null };
    }
    found.cell.hit = true;
    var sunk = isShipSunk(found.ship);
    var shot = { r: r, c: c, result: sunk ? 'sunk' : 'hit' };
    if (sunk) shot.shipType = found.ship.type;
    state.shots[playerIndex].push(shot);
    return { r: r, c: c, result: shot.result, shipType: shot.shipType || null };
  }

  state.shots[playerIndex].push({ r: r, c: c, result: 'miss' });
  return { r: r, c: c, result: 'miss', shipType: null };
}

function shuffleArr(arr) {
  for (var i = arr.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function finishTurn(state, playerIndex) {
  var enemyShips = state.ships[1 - playerIndex];
  if (allShipsSunk(enemyShips)) {
    state.winner = playerIndex;
    state.phase = 'over';
  } else {
    advanceTurn(state, 1 - playerIndex);
  }
}

exports.handleMove = function (data, state, playerIndex) {
  if (state.winner !== null) return 'g_game_over';
  data = data || {};
  if (skillsEnabled(state)) {
    state.bsSkills = true;
    ensureSkillsFields(state);
  } else if (state.bsSkills) {
    ensureSkillsFields(state);
  }
  if (state.phase === 'placing') {
    return handlePlacing(data, state, playerIndex);
  } else if (state.phase === 'shooting') {
    return handleShooting(data, state, playerIndex);
  }
  return 'bs_invalid_phase';
};

function handlePlacing(data, state, playerIndex) {
  if (playerIndex !== 0 && playerIndex !== 1) return 'bs_invalid_player';
  if (data.pass) return null; // Already done placing — skip

  if (data.type === 'captain') {
    if (!isSkills(state)) return 'bs_skills_off';
    if (CAPTAINS.indexOf(data.captain) < 0) return 'bs_invalid_captain';
    ensureSkillsFields(state);
    state.captains[playerIndex] = data.captain;
    if (state.placedCount[0] >= SHIP_SIZES.length && state.placedCount[1] >= SHIP_SIZES.length &&
        state.captains[0] && state.captains[1]) {
      startBattle(state);
    }
    return null;
  }

  var r = data.r;
  var c = data.c;
  var orientation = data.orientation;
  var size = data.size;

  if (typeof r !== 'number' || typeof c !== 'number') return 'bs_invalid_coordinates';
  if (orientation !== 'h' && orientation !== 'v') return 'bs_invalid_orientation';

  var expectedSize = SHIP_SIZES[state.placedCount[playerIndex]];
  if (size !== expectedSize) return 'bs_wrong_ship_size';

  if (!canPlaceShip(state.ships[playerIndex], r, c, orientation, size)) {
    return 'bs_invalid_placement';
  }

  var cells = getShipCells(r, c, orientation, size).map(function (cell) {
    return { r: cell.r, c: cell.c, hit: false };
  });

  state.ships[playerIndex].push({
    type: SHIP_NAMES[state.placedCount[playerIndex]],
    cells: cells,
  });
  state.placedCount[playerIndex]++;

  // Both players placed all ships (and picked captains if bsSkills) → transition to shooting
  var ready = state.placedCount[0] >= SHIP_SIZES.length && state.placedCount[1] >= SHIP_SIZES.length;
  if (ready && isSkills(state)) {
    ensureSkillsFields(state);
    ready = !!(state.captains[0] && state.captains[1]);
  }
  if (ready) {
    startBattle(state);
  }
  return null;
}

function handleSkill(data, state, playerIndex) {
  if (!isSkills(state)) return 'bs_skills_off';
  ensureSkillsFields(state);
  var skill = data.skill;
  if (!skill || !Object.prototype.hasOwnProperty.call(SKILL_COSTS, skill)) return 'bs_invalid_skill';

  var isUltimate = CAPTAINS.indexOf(skill) >= 0;
  if (isUltimate && state.captains[playerIndex] !== skill) return 'bs_wrong_captain';

  var cost = SKILL_COSTS[skill];
  if ((state.energy[playerIndex] || 0) < cost) return 'bs_not_enough_energy';

  var enemyIdx = 1 - playerIndex;
  var myShots = state.shots[playerIndex];
  var enemyShips = state.ships[enemyIdx];
  var turn = state.turnNumber || 1;

  if (skill === 'sonar') {
    var sr = data.r, sc = data.c;
    if (typeof sr !== 'number' || typeof sc !== 'number' || !inBounds(sr, sc)) return 'bs_invalid_coordinates';
    var hasUnhit = false;
    for (var dr = -1; dr <= 1 && !hasUnhit; dr++) {
      for (var dc = -1; dc <= 1 && !hasUnhit; dc++) {
        var nr = sr + dr, nc = sc + dc;
        if (!inBounds(nr, nc)) continue;
        var f = findShipAt(enemyShips, nr, nc);
        if (f && !f.cell.hit) hasUnhit = true;
      }
    }
    state.energy[playerIndex] -= cost;
    var existing = -1;
    for (var si = 0; si < state.sonarResults[playerIndex].length; si++) {
      if (state.sonarResults[playerIndex][si].r === sr && state.sonarResults[playerIndex][si].c === sc) {
        existing = si;
        break;
      }
    }
    var rec = { r: sr, c: sc, found: hasUnhit, turn: turn };
    if (existing >= 0) state.sonarResults[playerIndex][existing] = rec;
    else state.sonarResults[playerIndex].push(rec);
    // Public summary deliberately omits r, c and found
    state.lastSkill = { player: playerIndex, skill: 'sonar', turn: turn };
    finishTurn(state, playerIndex);
    return null;
  }

  if (skill === 'bomb') {
    var br = data.r, bc = data.c;
    if (typeof br !== 'number' || typeof bc !== 'number' || !inBounds(br, bc)) return 'bs_invalid_coordinates';
    var offsets = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
    var targets = [];
    for (var oi = 0; oi < offsets.length; oi++) {
      var tr = br + offsets[oi][0], tc = bc + offsets[oi][1];
      if (inBounds(tr, tc) && !hasShotAt(myShots, tr, tc)) targets.push({ r: tr, c: tc });
    }
    if (targets.length === 0) return 'bs_no_valid_targets';
    state.energy[playerIndex] -= cost;
    var bombResults = [];
    for (var bi = 0; bi < targets.length; bi++) {
      var res = fireSingleCell(state, playerIndex, targets[bi].r, targets[bi].c);
      bombResults.push(res);
      state.lastShotResult = { player: playerIndex, r: res.r, c: res.c, result: res.result, shipType: res.shipType };
      if (allShipsSunk(enemyShips)) break;
    }
    state.lastSkill = { player: playerIndex, skill: 'bomb', turn: turn, r: br, c: bc, shots: bombResults };
    finishTurn(state, playerIndex);
    return null;
  }

  if (skill === 'air') {
    var unshot = [];
    for (var ar = 0; ar < ROWS; ar++) {
      for (var ac = 0; ac < COLS; ac++) {
        if (!hasShotAt(myShots, ar, ac)) unshot.push({ r: ar, c: ac });
      }
    }
    if (unshot.length === 0) return 'bs_no_valid_targets';
    shuffleArr(unshot);
    var airTargets = unshot.slice(0, 6);
    state.energy[playerIndex] -= cost;
    var airResults = [];
    for (var ai = 0; ai < airTargets.length; ai++) {
      var ares = fireSingleCell(state, playerIndex, airTargets[ai].r, airTargets[ai].c);
      airResults.push(ares);
      state.lastShotResult = { player: playerIndex, r: ares.r, c: ares.c, result: ares.result, shipType: ares.shipType };
      if (allShipsSunk(enemyShips)) break;
    }
    state.lastSkill = { player: playerIndex, skill: 'air', turn: turn, shots: airResults };
    finishTurn(state, playerIndex);
    return null;
  }

  if (skill === 'torpedo') {
    var row = Number.isInteger(data.row) ? data.row : data.r;
    if (!Number.isInteger(row) || row < 0 || row >= ROWS) return 'bs_invalid_coordinates';
    var rowHasTarget = false;
    for (var tc2 = 0; tc2 < COLS; tc2++) {
      if (!hasShotAt(myShots, row, tc2)) { rowHasTarget = true; break; }
    }
    if (!rowHasTarget) return 'bs_no_valid_targets';
    state.energy[playerIndex] -= cost;
    var torpResults = [];
    for (var cc = 0; cc < COLS; cc++) {
      if (hasShotAt(myShots, row, cc)) continue;
      var tres = fireSingleCell(state, playerIndex, row, cc);
      torpResults.push(tres);
      state.lastShotResult = { player: playerIndex, r: tres.r, c: tres.c, result: tres.result, shipType: tres.shipType };
      if (tres.result === 'hit' || tres.result === 'sunk' || tres.result === 'blocked') break;
    }
    state.lastSkill = { player: playerIndex, skill: 'torpedo', turn: turn, row: row, shots: torpResults };
    finishTurn(state, playerIndex);
    return null;
  }

  if (skill === 'scout') {
    var revealed = state.scoutReveals[playerIndex];
    var candidates = [];
    for (var es = 0; es < enemyShips.length; es++) {
      var cells = enemyShips[es].cells;
      for (var ec = 0; ec < cells.length; ec++) {
        var cl = cells[ec];
        if (cl.hit) continue;
        var already = false;
        for (var ri = 0; ri < revealed.length; ri++) {
          if (revealed[ri].r === cl.r && revealed[ri].c === cl.c) { already = true; break; }
        }
        if (!already) candidates.push({ r: cl.r, c: cl.c });
      }
    }
    if (candidates.length === 0) return 'bs_no_valid_targets';
    var pick = candidates[Math.floor(Math.random() * candidates.length)];
    state.energy[playerIndex] -= cost;
    state.scoutReveals[playerIndex].push({ r: pick.r, c: pick.c, turn: turn });
    // Public summary deliberately omits revealed coordinates
    state.lastSkill = { player: playerIndex, skill: 'scout', turn: turn };
    finishTurn(state, playerIndex);
    return null;
  }

  if (skill === 'shield') {
    var shipId = data.shipId;
    var myShips = state.ships[playerIndex];
    if (!Number.isInteger(shipId) || shipId < 0 || shipId >= myShips.length) return 'bs_invalid_ship';
    if (isShipSunk(myShips[shipId])) return 'bs_ship_sunk';
    if (state.shields[playerIndex] === shipId) return 'bs_already_shielded';
    state.energy[playerIndex] -= cost;
    state.shields[playerIndex] = shipId;
    // Public summary deliberately omits shipId
    state.lastSkill = { player: playerIndex, skill: 'shield', turn: turn };
    finishTurn(state, playerIndex);
    return null;
  }

  return 'bs_invalid_skill';
}

function handleShooting(data, state, playerIndex) {
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';

  if (data.type === 'skill') {
    return handleSkill(data, state, playerIndex);
  }

  var r = data.r;
  var c = data.c;

  if (typeof r !== 'number' || typeof c !== 'number') return 'bs_invalid_coordinates';
  if (!inBounds(r, c)) return 'bs_out_of_bounds';

  // Check if already shot at this position
  if (hasShotAt(state.shots[playerIndex], r, c)) {
    return 'bs_already_shot';
  }

  var shotRes = fireSingleCell(state, playerIndex, r, c);
  state.lastShotResult = {
    player: playerIndex,
    r: shotRes.r,
    c: shotRes.c,
    result: shotRes.result,
    shipType: shotRes.shipType,
  };
  if (isSkills(state)) state.lastSkill = null;

  finishTurn(state, playerIndex);
  return null;
}

function buildMaskedBoard(ships, shots, revealType) {
  var board = [];
  for (var r = 0; r < ROWS; r++) {
    board[r] = [];
    for (var c = 0; c < COLS; c++) {
      board[r][c] = { shot: null, shipType: null };
    }
  }
  for (var i = 0; i < shots.length; i++) {
    var s = shots[i];
    if (inBounds(s.r, s.c)) board[s.r][s.c].shot = s.result;
  }
  // A sunk ship is public: mark every one of its cells so the client can draw its outline
  for (var si = 0; si < ships.length; si++) {
    if (!isShipSunk(ships[si])) continue;
    ships[si].cells.forEach(function (cl) {
      board[cl.r][cl.c].shot = 'sunk';
      board[cl.r][cl.c].shipId = si;
      if (revealType) board[cl.r][cl.c].shipType = ships[si].type;
    });
  }
  return board;
}

function publicLastSkill(ls) {
  if (!ls) return null;
  var out = { player: ls.player, skill: ls.skill, turn: ls.turn };
  if (ls.skill === 'bomb') { out.r = ls.r; out.c = ls.c; out.shots = (ls.shots || []).slice(); }
  else if (ls.skill === 'air') { out.shots = (ls.shots || []).slice(); }
  else if (ls.skill === 'torpedo') { out.row = ls.row; out.shots = (ls.shots || []).slice(); }
  return out;
}

// A bot answers a skill only after its shots have landed one by one on the screen (VOLLEY_STEP_MS in the renderer)
exports.botDelayMs = function (state) {
  var shots = state.phase === 'shooting' && state.lastSkill && state.lastSkill.shots;
  return shots ? shots.length * 380 + 900 : 0;
};

// Per-player view: hide opponent ship positions unless game is over
exports.playerView = function (state, playerIndex) {
  if (!state) return null;
  var ships = Array.isArray(state.ships) ? state.ships : [[], []];
  var shots = Array.isArray(state.shots) ? state.shots : [[], []];
  var s0 = Array.isArray(ships[0]) ? ships[0] : [];
  var s1 = Array.isArray(ships[1]) ? ships[1] : [];
  var sh0 = Array.isArray(shots[0]) ? shots[0] : [];
  var sh1 = Array.isArray(shots[1]) ? shots[1] : [];
  var skillsOn = isSkills(state);
  var captains = Array.isArray(state.captains) ? state.captains : [null, null];
  var energy = Array.isArray(state.energy) ? state.energy : [0, 0];
  var sonarResults = Array.isArray(state.sonarResults) ? state.sonarResults : [[], []];
  var scoutReveals = Array.isArray(state.scoutReveals) ? state.scoutReveals : [[], []];
  var shields = Array.isArray(state.shields) ? state.shields : [null, null];

  var isSeat = playerIndex === 0 || playerIndex === 1;
  var current = state.phase === 'placing' ? -1 : state.currentPlayer;
  var viewCaptains = state.phase === 'placing'
    ? [isSeat && playerIndex === 0 ? captains[0] : null, isSeat && playerIndex === 1 ? captains[1] : null]
    : [captains[0] || null, captains[1] || null];

  if (!isSeat) {
    // Spectator view: both boards show shots/hits/misses/sunk wrecks, never unsunk ship positions
    var spec = {
      phase: state.phase,
      currentPlayer: current,
      winner: state.winner,
      myShips: [],
      myShots: [],
      myBoard: buildMaskedBoard(s0, sh1, state.winner !== null),
      enemyBoard: buildMaskedBoard(s1, sh0, state.winner !== null),
      shipSizes: state.shipSizes || SHIP_SIZES.slice(),
      placedCount: state.placedCount || [0, 0],
      lastShotResult: state.lastShotResult || null,
      enemyShips: null,
    };
    if (skillsOn) {
      spec.bsSkills = true;
      spec.captains = viewCaptains;
      spec.energy = [energy[0] || 0, energy[1] || 0];
      spec.turnNumber = state.turnNumber || 0;
      spec.lastSkill = publicLastSkill(state.lastSkill);
      spec.myCaptain = null;
      spec.mySonarResults = [];
      spec.myScoutReveals = [];
      spec.myShield = null;
    }
    return spec;
  }

  var enemyIdx = 1 - playerIndex;
  var enemyShips = enemyIdx === 0 ? s0 : s1;
  var myShots = playerIndex === 0 ? sh0 : sh1;
  var enemyShots = enemyIdx === 0 ? sh0 : sh1;
  var enemyBoard = buildMaskedBoard(enemyShips, myShots, state.winner !== null);

  // Build my board: show my ships and opponent shots on them
  var myBoard = [];
  for (var r2 = 0; r2 < ROWS; r2++) {
    myBoard[r2] = [];
    for (var c2 = 0; c2 < COLS; c2++) {
      myBoard[r2][c2] = { hasShip: false, shipType: null, shot: null };
    }
  }
  var myShips = playerIndex === 0 ? s0 : s1;
  for (var s = 0; s < myShips.length; s++) {
    var sh = myShips[s];
    for (var j = 0; j < sh.cells.length; j++) {
      var cell = sh.cells[j];
      myBoard[cell.r][cell.c].hasShip = true;
      myBoard[cell.r][cell.c].shipType = sh.type;
      myBoard[cell.r][cell.c].shipId = s;
      if (cell.hit) myBoard[cell.r][cell.c].shot = isShipSunk(sh) ? 'sunk' : 'hit';
    }
  }
  // Opponent's shots on my board
  for (var k = 0; k < enemyShots.length; k++) {
    var es = enemyShots[k];
    if (inBounds(es.r, es.c) && !myBoard[es.r][es.c].shot) {
      myBoard[es.r][es.c].shot = es.result;
    }
  }

  var view = {
    phase: state.phase,
    // Both fleets are placed at the same time, so nobody "has the turn" while placing
    currentPlayer: state.phase === 'placing' ? -1 : state.currentPlayer,
    winner: state.winner,
    myShips: myShips,
    myShots: myShots,
    enemyBoard: enemyBoard,
    myBoard: myBoard,
    shipSizes: state.shipSizes || SHIP_SIZES.slice(),
    placedCount: state.placedCount || [0, 0],
    lastShotResult: state.lastShotResult || null,
    enemyShips: state.winner !== null ? enemyShips : null,
  };
  if (skillsOn) {
    view.bsSkills = true;
    view.captains = viewCaptains;
    view.energy = [energy[0] || 0, energy[1] || 0];
    view.turnNumber = state.turnNumber || 0;
    view.lastSkill = publicLastSkill(state.lastSkill);
    view.myCaptain = captains[playerIndex] || null;
    view.mySonarResults = (Array.isArray(sonarResults[playerIndex]) ? sonarResults[playerIndex] : []).map(function (x) {
      return { r: x.r, c: x.c, found: !!x.found, turn: x.turn };
    });
    view.myScoutReveals = (Array.isArray(scoutReveals[playerIndex]) ? scoutReveals[playerIndex] : []).map(function (x) {
      return { r: x.r, c: x.c, turn: x.turn };
    });
    view.myShield = shields[playerIndex] === null || shields[playerIndex] === undefined ? null : shields[playerIndex];
  }
  return view;
};
