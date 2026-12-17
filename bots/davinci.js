// bots/davinci.js — Da Vinci Code AI with deduction
const { botName } = require('./lib/bot-name');

exports.name = 'davinci';
exports.nightmare = true;

const { getDifficulty, isNightmare } = require('./lib/difficulty');

// Whether the joker of this colour may still be face down somewhere else. A face-down joker looks
// like any other tile of its colour, so a bot may only suspect it.
function jokerLoose(state, playerIndex, color) {
  if (state.drawnTile && state.drawnTile.wild && state.drawnTile.color === color) return false;
  return !state.tiles.some((row, p) => row.some((t, i) =>
    (p === playerIndex || state.numRevealed[p][i]) && t.wild && t.color === color));
}

function deduceGuess(state, playerIndex, targetPlayer, tileIndex) {
  // Each number exists once per color, so track known tiles as color+number.
  const known = new Set();
  for (let p = 0; p < state.playerCount; p++) {
    const tiles = state.tiles[p], rev = state.numRevealed[p];
    for (let t = 0; t < tiles.length; t++) {
      if ((p === playerIndex || rev[t]) && !tiles[t].wild) {
        known.add(tiles[t].color + tiles[t].num);
      }
    }
  }
  // Sort key matches the game: by number, black before white on equal numbers.
  const key = (num, color) => num * 2 + (color === 'white' ? 1 : 0);
  const tgtTiles = state.tiles[targetPlayer];
  const tgtRev = state.numRevealed[targetPlayer];
  const color = tgtTiles[tileIndex].color;
  let lo = -Infinity, hi = Infinity;
  for (let t = 0; t < tgtTiles.length; t++) {
    if (tgtRev[t] && !tgtTiles[t].wild) {
      const k = key(tgtTiles[t].num, tgtTiles[t].color);
      if (t < tileIndex) lo = Math.max(lo, k);
      if (t > tileIndex) hi = Math.min(hi, k);
    }
  }
  // Build candidate numbers (color is public, so guess number only)
  const candidates = [];
  for (let n = 0; n < 12; n++) {
    const k = key(n, color);
    if (k > lo && k < hi && !known.has(color + n)) candidates.push(n);
  }
  const diff = getDifficulty(state);
  const mistakeProb = diff === 'easy' ? 0.45 : diff === 'hard' ? 0 : 0.2;
  const joker = jokerLoose(state, playerIndex, color);
  if (joker && Math.random() < 1 / (candidates.length + 1)) return { guessJoker: true };
  if (Math.random() < mistakeProb || candidates.length === 0) {
    return { guessNum: Math.floor(Math.random() * 12) };
  }
  return { guessNum: candidates[Math.floor(Math.random() * candidates.length)] };
}

// ---- Nightmare: exact odds for every face-down tile ----
// A row is sorted, so count all the ways it can be filled with the numbers (and jokers) nobody has
// seen yet. Dynamic programming over the row: f = ways to fill the part before a tile that end on a
// given number, b = ways to fill the part after it.
const KEYS = 24; // number * 2 + (white ? 1 : 0), the order of the row

// `loose` = Set of keys not seen by the viewer; jokers = { black, white } still loose.
// Returns per tile a list of { num | joker, p }, empty for the tiles already face up.
function rowOdds(row, revealed, loose, jokers) {
  const n = row.length, J = 1 / Math.max(1, n);
  const options = row.map((t, i) => {
    const bit = t.color === 'white' ? 2 : 1;
    if (revealed[i]) return t.wild ? [{ key: -1, bit: 0, w: 1 }] : [{ key: t.num * 2 + bit - 1, bit: 0, w: 1 }];
    const not = t.ruledOut || [];
    const out = [];
    for (let num = 0; num < 12; num++) {
      const key = num * 2 + bit - 1;
      if (loose.has(key) && !not.includes(num)) out.push({ key, bit: 0, w: 1 });
    }
    if (jokers[t.color] && !not.includes('joker')) out.push({ key: -1, bit, w: J });
    return out;
  });
  const memo = new Map();
  const after = (i, last, used) => {
    if (i === n) return 1;
    const id = i * 400 + (last + 1) * 4 + used;
    if (memo.has(id)) return memo.get(id);
    let sum = 0;
    for (const o of options[i]) {
      if (o.key >= 0 ? o.key <= last : used & o.bit) continue;
      sum += o.w * after(i + 1, o.key >= 0 ? o.key : last, used | o.bit);
    }
    memo.set(id, sum);
    return sum;
  };
  const total = after(0, -1, 0);
  const odds = row.map(() => []);
  if (!total) return odds;
  let before = new Map([[0, 1]]); // (last + 1) * 4 + used -> ways
  for (let i = 0; i < n; i++) {
    const next = new Map(), hit = new Map();
    for (const [id, ways] of before) {
      const last = (id >> 2) - 1, used = id & 3;
      for (const o of options[i]) {
        if (o.key >= 0 ? o.key <= last : used & o.bit) continue;
        const l2 = o.key >= 0 ? o.key : last, u2 = used | o.bit, w = ways * o.w;
        const tail = after(i + 1, l2, u2);
        if (!tail) continue;
        hit.set(o.key, (hit.get(o.key) || 0) + w * tail);
        const id2 = (l2 + 1) * 4 + u2;
        next.set(id2, (next.get(id2) || 0) + w);
      }
    }
    if (!revealed[i]) for (const [key, v] of hit) odds[i].push(key < 0 ? { joker: true, p: v / total } : { num: key >> 1, p: v / total });
    before = next;
  }
  return odds;
}

// What a viewer has not seen. viewer -1 = only the face-up tiles (an opponent looking at my row).
function looseTiles(state, viewer) {
  const loose = new Set(Array.from({ length: KEYS }, (_, k) => k));
  const jokers = { black: true, white: true };
  const see = (t) => { if (t.wild) jokers[t.color] = false; else loose.delete(t.num * 2 + (t.color === 'white' ? 1 : 0)); };
  state.tiles.forEach((row, p) => row.forEach((t, i) => { if (p === viewer || state.numRevealed[p][i]) see(t); }));
  if (viewer >= 0 && state.drawnTile) see(state.drawnTile);
  return { loose, jokers };
}

// How exposed my row is: the odds of the best guess an opponent could make, plus a little for the rest
function exposure(row, revealed, loose, jokers) {
  const tops = rowOdds(row, revealed, loose, jokers).map((o) => o.reduce((m, x) => Math.max(m, x.p), 0)).filter((p) => p > 0);
  return tops.length ? Math.max(...tops) + 0.3 * tops.reduce((a, b) => a + b, 0) / tops.length : 0;
}

function leastExposed(options) {
  const low = Math.min(...options.map((o) => o.risk));
  const best = options.filter((o) => o.risk <= low + 1e-9);
  return best[Math.floor(Math.random() * best.length)].at;
}

function nightmareMove(state, me) {
  const mine = state.tiles[me] || [], shown = state.numRevealed[me] || [];
  if (state.phase === 'penalty') {
    const options = [];
    for (let i = 0; i < mine.length; i++) {
      if (shown[i]) continue;
      const rev = shown.slice(); rev[i] = true;
      const all = state.numRevealed.slice(); all[me] = rev;
      const { loose, jokers } = looseTiles(Object.assign({}, state, { numRevealed: all }), -1);
      options.push({ at: i, risk: exposure(mine, rev, loose, jokers) });
    }
    return options.length ? { revealIndex: leastExposed(options) } : { revealIndex: 0 };
  }
  if (state.phase === 'place' || state.phase === 'init_place') {
    const first = state.phase === 'init_place';
    const tile = first ? mine.find((t) => t.id === state.initJokerQueue[0].jokerTileId) : state.drawnTile;
    const own = first ? mine.filter((t) => !t.wild || t.locked) : mine;
    const rev = first ? own.map(() => false) : shown;
    const { loose, jokers } = looseTiles(state, -1);
    const options = [];
    for (let at = 0; at <= own.length; at++) {
      const row = own.slice(), r = rev.slice();
      row.splice(at, 0, tile); r.splice(at, 0, false);
      options.push({ at, risk: exposure(row, r, loose, jokers) });
    }
    return { placeIndex: leastExposed(options) };
  }
  const { loose, jokers } = looseTiles(state, me);
  let best = null;
  for (let p = 0; p < state.playerCount; p++) {
    if (p === me || state.eliminated[p]) continue;
    const hidden = state.numRevealed[p].filter((x) => !x).length;
    rowOdds(state.tiles[p], state.numRevealed[p], loose, jokers).forEach((odds, i) => {
      for (const o of odds) {
        const score = o.p * (1 + 0.15 / hidden) + Math.random() * 1e-6; // a tile that knocks somebody out is worth a bit more
        if (!best || score > best.score) best = { score, p: o.p, move: { targetPlayer: p, tileIndex: i, continueGuess: true, ...(o.joker ? { guessJoker: true } : { guessNum: o.num }) } };
      }
    });
  }
  if (!best) return null;
  // A wrong guess turns one of my own tiles up, so go on only with better than even odds
  const left = shown.filter((x) => !x).length;
  if (state.guessedThisTurn && best.p < (left <= 1 ? 0.65 : 0.5)) return { pass: true };
  return best.move;
}

exports._rowOdds = rowOdds;

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  getMove(state) {
    if (state.phase === 'draw') return {};
    if (isNightmare(state)) {
      const move = nightmareMove(state, playerIndex);
      if (move) return move;
    }

    // Initial joker placement before game starts
    if (state.phase === 'init_place' &&
        state.initJokerQueue && state.initJokerQueue.length > 0 &&
        state.initJokerQueue[0].playerIdx === playerIndex) {
      const own = (state.tiles[playerIndex] || []).filter(t => !t.wild || t.locked);
      return { placeIndex: Math.floor(Math.random() * (own.length + 1)) };
    }

    // Drawn joker placement
    if (state.phase === 'place') {
      const own = state.tiles[playerIndex] || [];
      return { placeIndex: Math.floor(Math.random() * (own.length + 1)) };
    }

    // PENALTY PHASE: must reveal one of own hidden tiles
    if (state.phase === 'penalty' && state.penaltyPlayer === playerIndex) {
      const own = state.tiles[playerIndex];
      const rev = state.numRevealed[playerIndex];
      const hidden = [];
      for (let i = 0; i < own.length; i++) {
        if (!rev[i]) hidden.push(i);
      }
      if (hidden.length > 0) {
        return { revealIndex: hidden[Math.floor(Math.random() * hidden.length)] };
      }
      return { revealIndex: 0 };
    }

    if (state.phase === 'guess') {
      // After a correct guess this turn: 40% chance to stop instead of continuing
      if (state.guessedThisTurn && Math.random() < 0.4) return { pass: true };

      const opponents = [];
      for (let i = 0; i < state.playerCount; i++) {
        if (i === playerIndex || state.eliminated[i]) continue;
        for (let j = 0; j < state.tiles[i].length; j++) {
          if (!state.numRevealed[i][j]) opponents.push({ player: i, tileIndex: j });
        }
      }
      if (opponents.length === 0) return { pass: true };

      const target = opponents[Math.floor(Math.random() * opponents.length)];
      const guess = deduceGuess(state, playerIndex, target.player, target.tileIndex);
      return { targetPlayer: target.player, tileIndex: target.tileIndex, ...guess, continueGuess: true };
    }

    return {};
  },
});
