// bots/battleship.js — AI for 战舰
// Easy: random | Normal: hunt/target | Hard: hunt/target + parity | Nightmare: probability map

const { botName } = require('./lib/bot-name');
const { getDifficulty, isNightmare } = require('./lib/difficulty');

exports.name = 'battleship';
exports.nightmare = true;

const ROWS = 10;
const COLS = 10;
const CAPTAINS = ['air', 'torpedo', 'scout', 'shield'];
const TOTAL_SHIP_CELLS = 17;

function skillsOn(state) {
  return !!(state && (state.bsSkills || (state._options && (state._options.bsSkills === true || state._options.bsSkills === 'true'))));
}

function getMyShips(state, playerIndex) {
  if (Array.isArray(state.ships) && Array.isArray(state.ships[playerIndex])) return state.ships[playerIndex];
  if (Array.isArray(state.myShips)) return state.myShips;
  return [];
}

function getMyShots(state, playerIndex) {
  if (Array.isArray(state.shots) && Array.isArray(state.shots[playerIndex])) return state.shots[playerIndex];
  if (Array.isArray(state.myShots)) return state.myShots;
  return [];
}

function getMyCaptain(state, playerIndex) {
  if (Array.isArray(state.captains) && state.captains[playerIndex]) return state.captains[playerIndex];
  if (state.myCaptain) return state.myCaptain;
  return null;
}

function getMyEnergy(state, playerIndex) {
  if (Array.isArray(state.energy)) return state.energy[playerIndex] || 0;
  return 0;
}

function getMySonarResults(state, playerIndex) {
  if (Array.isArray(state.sonarResults) && Array.isArray(state.sonarResults[playerIndex])) return state.sonarResults[playerIndex];
  if (Array.isArray(state.mySonarResults)) return state.mySonarResults;
  return [];
}

function getMyScoutReveals(state, playerIndex) {
  if (Array.isArray(state.scoutReveals) && Array.isArray(state.scoutReveals[playerIndex])) return state.scoutReveals[playerIndex];
  if (Array.isArray(state.myScoutReveals)) return state.myScoutReveals;
  return [];
}

function getMyShield(state, playerIndex) {
  if (Array.isArray(state.shields)) return state.shields[playerIndex] == null ? null : state.shields[playerIndex];
  return state.myShield == null ? null : state.myShield;
}

function inBounds(r, c) {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

function isShipSunk(ship) {
  return !!(ship && Array.isArray(ship.cells) && ship.cells.length > 0 && ship.cells.every(function (cl) { return cl.hit; }));
}

exports.createBot = function (playerIndex) {
  return {
    name: botName(playerIndex),
    getMove: function (state) {
      var difficulty = getDifficulty(state);
      if (state.phase === 'placing') {
        if (skillsOn(state) && !getMyCaptain(state, playerIndex)) {
          return { type: 'captain', captain: CAPTAINS[Math.floor(Math.random() * CAPTAINS.length)] };
        }
        return getPlacementMove(state, playerIndex);
      }
      if (state.phase === 'shooting') {
        if (skillsOn(state)) {
          var skMove = getSkillOrTargetMove(state, playerIndex, difficulty);
          if (skMove) return skMove;
        }
        if (isNightmare(state)) return getDensityShootMove(state, playerIndex);
        if (difficulty === 'easy') return getRandomShootMove(state, playerIndex);
        if (difficulty === 'hard') return getSmartShootMove(state, playerIndex, true);
        return getSmartShootMove(state, playerIndex, false);
      }
      return { pass: true };
    },
  };
};

function getSkillOrTargetMove(state, playerIndex, difficulty) {
  var shotSet = getAlreadyShot(state, playerIndex);
  var myShots = getMyShots(state, playerIndex);
  var energy = getMyEnergy(state, playerIndex);
  var captain = getMyCaptain(state, playerIndex);
  var reveals = getMyScoutReveals(state, playerIndex);
  var sonars = getMySonarResults(state, playerIndex);

  // Shoot any unshot cell revealed by Scout right away (normal/hard/nightmare)
  if (difficulty !== 'easy') {
    for (var ri = 0; ri < reveals.length; ri++) {
      var rv = reveals[ri];
      if (inBounds(rv.r, rv.c) && !shotSet[rv.r + ',' + rv.c]) {
        return { r: rv.r, c: rv.c };
      }
    }
  }

  // Easy bot occasionally fires skills, mostly normal shots
  var useRate = difficulty === 'easy' ? 0.35 : 0.9;
  if (Math.random() > useRate) return null;

  var unshotCount = 0;
  for (var ur = 0; ur < ROWS; ur++) {
    for (var uc = 0; uc < COLS; uc++) {
      if (!shotSet[ur + ',' + uc]) unshotCount++;
    }
  }
  if (unshotCount === 0) return null;

  // Try captain ultimate at 6+ energy
  if (energy >= 6 && captain) {
    if (captain === 'scout') {
      // Count known hits + sunk + unhit scout reveals without peeking at enemy ships
      var hitKeys = {};
      for (var hs = 0; hs < myShots.length; hs++) {
        if (myShots[hs].result === 'hit' || myShots[hs].result === 'sunk') {
          hitKeys[myShots[hs].r + ',' + myShots[hs].c] = true;
        }
      }
      var unhitRevealed = 0;
      for (var rv2 = 0; rv2 < reveals.length; rv2++) {
        var rk = reveals[rv2].r + ',' + reveals[rv2].c;
        if (!hitKeys[rk]) unhitRevealed++;
      }
      var totalCells = Array.isArray(state.shipSizes)
        ? state.shipSizes.reduce(function (a, b) { return a + b; }, 0)
        : TOTAL_SHIP_CELLS;
      if (Object.keys(hitKeys).length + unhitRevealed < totalCells) {
        return { type: 'skill', skill: 'scout' };
      }
    } else if (captain === 'shield') {
      var myShield = getMyShield(state, playerIndex);
      if (myShield === null) {
        var myShips = getMyShips(state, playerIndex);
        var bestIdx = -1;
        var bestScore = -1;
        for (var si = 0; si < myShips.length; si++) {
          var sh = myShips[si];
          if (isShipSunk(sh)) continue;
          var hitCount = sh.cells.filter(function (cl) { return cl.hit; }).length;
          // Prefer wounded ships close to sinking or larger ships
          var sc = sh.cells.length + hitCount * 3;
          if (sc > bestScore) { bestScore = sc; bestIdx = si; }
        }
        if (bestIdx >= 0) {
          return { type: 'skill', skill: 'shield', shipId: bestIdx };
        }
      }
    } else if (captain === 'torpedo') {
      var bestRow = -1, bestRowScore = 0;
      for (var tr = 0; tr < ROWS; tr++) {
        var rowUnshot = 0;
        var bonus = 0;
        for (var tc = 0; tc < COLS; tc++) {
          if (!shotSet[tr + ',' + tc]) rowUnshot++;
        }
        if (rowUnshot === 0) continue;
        for (var rvi = 0; rvi < reveals.length; rvi++) {
          if (reveals[rvi].r === tr && !shotSet[tr + ',' + reveals[rvi].c]) bonus += 5;
        }
        for (var sni = 0; sni < sonars.length; sni++) {
          if (sonars[sni].found && Math.abs(sonars[sni].r - tr) <= 1) bonus += 2;
        }
        var rowScore = rowUnshot + bonus;
        if (rowScore > bestRowScore) { bestRowScore = rowScore; bestRow = tr; }
      }
      if (bestRow >= 0) return { type: 'skill', skill: 'torpedo', row: bestRow };
    } else if (captain === 'air') {
      if (unshotCount >= 3) return { type: 'skill', skill: 'air' };
    }
  }

  // Try bomb at 4+ energy (plus shape)
  if (energy >= 4 && (difficulty === 'easy' ? Math.random() < 0.5 : (energy < 6 || !captain || unshotCount <= 12))) {
    var bestBomb = null, bestBombScore = 0;
    var offs = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
    for (var br = 0; br < ROWS; br++) {
      for (var bc = 0; bc < COLS; bc++) {
        var cnt = 0, bScore = 0;
        for (var oi = 0; oi < offs.length; oi++) {
          var nr = br + offs[oi][0], nc = bc + offs[oi][1];
          if (inBounds(nr, nc) && !shotSet[nr + ',' + nc]) {
            cnt++;
            bScore += 1;
            // Bonus next to an open hit
            if (myShots.some(function (s) { return s.result === 'hit' && Math.abs(s.r - nr) + Math.abs(s.c - nc) === 1; })) {
              bScore += 2;
            }
          }
        }
        if (cnt >= (difficulty === 'easy' ? 1 : 3) && bScore > bestBombScore) {
          bestBombScore = bScore;
          bestBomb = { r: br, c: bc };
        }
      }
    }
    if (bestBomb) return { type: 'skill', skill: 'bomb', r: bestBomb.r, c: bestBomb.c };
  }

  // Try sonar at 2+ energy (when saving isn't urgent or on easy occasionally)
  if (energy >= 2 && energy < 4 && (difficulty === 'easy' ? Math.random() < 0.4 : Math.random() < 0.35)) {
    var scanned = {};
    for (var soi = 0; soi < sonars.length; soi++) {
      scanned[sonars[soi].r + ',' + sonars[soi].c] = true;
    }
    var bestSonar = null, bestUnshot = 0;
    for (var sr = 1; sr < ROWS - 1; sr += 2) {
      for (var sc2 = 1; sc2 < COLS - 1; sc2 += 2) {
        if (scanned[sr + ',' + sc2]) continue;
        var u = 0;
        for (var dr = -1; dr <= 1; dr++) {
          for (var dc = -1; dc <= 1; dc++) {
            if (!shotSet[(sr + dr) + ',' + (sc2 + dc)]) u++;
          }
        }
        if (u > bestUnshot) { bestUnshot = u; bestSonar = { r: sr, c: sc2 }; }
      }
    }
    if (bestSonar && bestUnshot >= 5) {
      return { type: 'skill', skill: 'sonar', r: bestSonar.r, c: bestSonar.c };
    }
  }

  return null;
}

function getPlacementMove(state, playerIndex) {
  var sizes = state.shipSizes || [5, 4, 3, 3, 2];
  var placed = state.placedCount[playerIndex];
  if (placed >= sizes.length) return { pass: true };

  var size = sizes[placed];
  var ships = getMyShips(state, playerIndex);

  // Try random placements until valid
  for (var attempt = 0; attempt < 200; attempt++) {
    var orientation = Math.random() < 0.5 ? 'h' : 'v';
    var r, c;
    if (orientation === 'h') {
      r = Math.floor(Math.random() * ROWS);
      c = Math.floor(Math.random() * (COLS - size + 1));
    } else {
      r = Math.floor(Math.random() * (ROWS - size + 1));
      c = Math.floor(Math.random() * COLS);
    }

    if (canPlace(ships, r, c, orientation, size)) {
      return { r: r, c: c, orientation: orientation, size: size };
    }
  }

  // Fallback: scan systematically
  for (var r2 = 0; r2 < ROWS; r2++) {
    for (var c2 = 0; c2 < COLS; c2++) {
      if (canPlace(ships, r2, c2, 'h', size)) {
        return { r: r2, c: c2, orientation: 'h', size: size };
      }
      if (canPlace(ships, r2, c2, 'v', size)) {
        return { r: r2, c: c2, orientation: 'v', size: size };
      }
    }
  }
  return { r: 0, c: 0, orientation: 'h', size: size };
}

function canPlace(ships, r, c, orientation, size) {
  for (var i = 0; i < size; i++) {
    var cr = orientation === 'v' ? r + i : r;
    var cc = orientation === 'h' ? c + i : c;
    if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) return false;
  }
  for (var s = 0; s < ships.length; s++) {
    var ship = ships[s];
    for (var j = 0; j < ship.cells.length; j++) {
      for (var k = 0; k < size; k++) {
        var tr = orientation === 'v' ? r + k : r;
        var tc = orientation === 'h' ? c + k : c;
        if (ship.cells[j].r === tr && ship.cells[j].c === tc) return false;
      }
    }
  }
  return true;
}

function getAlreadyShot(state, playerIndex) {
  var set = {};
  var shots = getMyShots(state, playerIndex);
  for (var i = 0; i < shots.length; i++) {
    set[shots[i].r + ',' + shots[i].c] = true;
  }
  return set;
}

function getRandomShootMove(state, playerIndex) {
  var shot = getAlreadyShot(state, playerIndex);
  var candidates = [];
  for (var r = 0; r < ROWS; r++) {
    for (var c = 0; c < COLS; c++) {
      if (!shot[r + ',' + c]) candidates.push({ r: r, c: c });
    }
  }
  if (candidates.length === 0) return { pass: true };
  return candidates[Math.floor(Math.random() * candidates.length)];
}

const FLEET = [5, 4, 3, 3, 2];
const TYPE_SIZE = { carrier: 5, battleship: 4, cruiser: 3, submarine: 3, destroyer: 2 };

// Nightmare: count every way the ships still afloat can lie around the misses, and shoot the cell
// most of them cover. A placement through open hits counts far more, so a wounded ship is finished first.
// Uses only the seat's own shots; where a sunk ship lay is public.
function getDensityShootMove(state, playerIndex) {
  var EMPTY = 0, BLOCKED = 1, HIT = 2;
  var grid = new Array(ROWS * COLS).fill(EMPTY);
  var afloat = FLEET.slice();
  getMyShots(state, playerIndex).forEach(function (s) {
    if (s.result === 'blocked') return;
    grid[s.r * COLS + s.c] = s.result === 'miss' ? BLOCKED : HIT;
    if (s.result === 'sunk') {
      var ti = afloat.indexOf(TYPE_SIZE[s.shipType]);
      if (ti >= 0) afloat.splice(ti, 1);
    }
  });
  var wrecks = ((state.ships && state.ships[1 - playerIndex]) || []).filter(function (sh) {
    return sh.cells.length && sh.cells.every(function (cl) { return cl.hit; });
  });
  if (wrecks.length) {
    wrecks.forEach(function (sh) { sh.cells.forEach(function (cl) { grid[cl.r * COLS + cl.c] = BLOCKED; }); });
  } else if (Array.isArray(state.enemyBoard)) { // a seat's view has no ships, but its board marks the wrecks
    state.enemyBoard.forEach(function (row, r) {
      row.forEach(function (cell, c) { if (cell && cell.shot === 'sunk') grid[r * COLS + c] = BLOCKED; });
    });
  }

  var heat = new Array(ROWS * COLS).fill(0);
  afloat.forEach(function (size) {
    for (var dir = 0; dir < 2; dir++) {
      var step = dir ? COLS : 1;
      for (var r = 0; r <= ROWS - (dir ? size : 1); r++) {
        for (var c = 0; c <= COLS - (dir ? 1 : size); c++) {
          var at = r * COLS + c, hits = 0, fits = true;
          for (var k = 0; k < size && fits; k++) {
            var v = grid[at + k * step];
            if (v === BLOCKED) fits = false; else if (v === HIT) hits++;
          }
          if (!fits) continue;
          var w = Math.pow(40, hits);
          for (var j = 0; j < size; j++) if (grid[at + j * step] === EMPTY) heat[at + j * step] += w;
        }
      }
    }
  });
  var best = Math.max.apply(null, heat);
  if (best <= 0) return getRandomShootMove(state, playerIndex);
  var top = [];
  heat.forEach(function (h, i) { if (h === best) top.push(i); });
  var pick = top[Math.floor(Math.random() * top.length)];
  return { r: Math.floor(pick / COLS), c: pick % COLS };
}

// Earlier hits on a ship stay 'hit' after it sinks; skip them
function onSunkShip(state, playerIndex, shot) {
  var ships = (state.ships && state.ships[1 - playerIndex]) || [];
  if (ships.length) {
    for (var i = 0; i < ships.length; i++) {
      var cells = ships[i].cells || [];
      if (cells.some(function (cl) { return cl.r === shot.r && cl.c === shot.c; })) {
        return cells.every(function (cl) { return cl.hit; });
      }
    }
    return false;
  }
  if (Array.isArray(state.enemyBoard) && state.enemyBoard[shot.r] && state.enemyBoard[shot.r][shot.c]) {
    return state.enemyBoard[shot.r][shot.c].shot === 'sunk';
  }
  return false;
}

function getSmartShootMove(state, playerIndex, parity) {
  var shot = getAlreadyShot(state, playerIndex);

  // Hunt mode: look for unsunk hit cells to target
  var hits = [];
  var shots = getMyShots(state, playerIndex);
  for (var i = 0; i < shots.length; i++) {
    if (shots[i].result === 'hit' && !onSunkShip(state, playerIndex, shots[i])) {
      hits.push(shots[i]);
    }
  }

  // Target mode: if we have unsunk hits, try adjacent cells
  if (hits.length > 0) {
    var directions = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    var targets = [];

    // If multiple hits, try to find line direction
    if (hits.length >= 2) {
      // Check if hits form a line
      var sameRow = hits.every(function (h) { return h.r === hits[0].r; });
      var sameCol = hits.every(function (h) { return h.c === hits[0].c; });

      if (sameRow) {
        // Horizontal line - extend left and right
        var minC = Math.min.apply(null, hits.map(function (h) { return h.c; }));
        var maxC = Math.max.apply(null, hits.map(function (h) { return h.c; }));
        var row = hits[0].r;
        if (minC - 1 >= 0 && !shot[row + ',' + (minC - 1)]) {
          targets.push({ r: row, c: minC - 1 });
        }
        if (maxC + 1 < COLS && !shot[row + ',' + (maxC + 1)]) {
          targets.push({ r: row, c: maxC + 1 });
        }
      } else if (sameCol) {
        // Vertical line - extend up and down
        var minR = Math.min.apply(null, hits.map(function (h) { return h.r; }));
        var maxR = Math.max.apply(null, hits.map(function (h) { return h.r; }));
        var col = hits[0].c;
        if (minR - 1 >= 0 && !shot[(minR - 1) + ',' + col]) {
          targets.push({ r: minR - 1, c: col });
        }
        if (maxR + 1 < ROWS && !shot[(maxR + 1) + ',' + col]) {
          targets.push({ r: maxR + 1, c: col });
        }
      }
    }

    // Fallback: try all 4 directions from each hit
    if (targets.length === 0) {
      for (var h = 0; h < hits.length; h++) {
        for (var d = 0; d < directions.length; d++) {
          var nr = hits[h].r + directions[d][0];
          var nc = hits[h].c + directions[d][1];
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && !shot[nr + ',' + nc]) {
            targets.push({ r: nr, c: nc });
          }
        }
      }
    }

    if (targets.length > 0) {
      return targets[Math.floor(Math.random() * targets.length)];
    }
  }

  // Hunt mode: pick random cell (parity on hard)
  var candidates = [];
  for (var r = 0; r < ROWS; r++) {
    for (var c = 0; c < COLS; c++) {
      if (shot[r + ',' + c]) continue;
      if (parity && (r + c) % 2 !== 0) continue;
      candidates.push({ r: r, c: c });
    }
  }

  // If parity leaves no candidates, relax
  if (candidates.length === 0) {
    for (var r2 = 0; r2 < ROWS; r2++) {
      for (var c2 = 0; c2 < COLS; c2++) {
        if (!shot[r2 + ',' + c2]) candidates.push({ r: r2, c: c2 });
      }
    }
  }

  if (candidates.length === 0) return { pass: true };
  return candidates[Math.floor(Math.random() * candidates.length)];
}
