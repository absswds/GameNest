// bots/mahjong-sichuan.js
// Sichuan Mahjong AI — discard isolated tiles, keep toward a winning hand.
// Uses the shared mahjong engine (games/lib/mahjong-core.js) to detect wins.

const core = require('../games/lib/mahjong-core');
const { huCheck } = core;
const { botName } = require('./lib/bot-name');
const { pickFor, isNightmare } = require('./lib/difficulty');
const evalLib = require('./lib/mahjong-eval');
const cantoneseBot = require('./mahjong-cantonese');

exports.name = 'mahjong-sichuan';
exports.nightmare = true;

// ---- Nightmare: useful tiles one draw ahead, expected fan, danger of the discard, every swap/void choice compared.
// Points are added per fan here, so speed decides and hard is already close: +0.22 points per seat and game over
// hard (2400 deals, both seatings, +-0.02; hard is +0.48 over normal). Playing the rest of the hand out gained nothing.

// calibrated 2026-10-28 (bot-tier-eval --calibrate --dup, lossK 4): hard>normal 62.5%, normal>easy 81.5%, hard>easy 94.8%
const PICK = { temp: { easy: 2000, normal: 172 }, lossK: { easy: 4, normal: 4 } };

exports.createBot = (playerIndex) => {
  // Cantonese bot is reused lazily: when the unified entry routes to Cantonese,
  // delegate decision-making to the Cantonese AI.
  const cantBot = cantoneseBot.createBot(playerIndex);
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex,
    getMove(state) {
      // Cantonese mode (router set state._variants, or wall present)
      if (state._variants === 'cantonese' || state.wall) {
        return cantBot.getMove(state);
      }

      if (isNightmare(state)) {
        const mv = nightmareMove(state, playerIndex);
        if (mv) return mv;
      }

      const hand = state.hands[playerIndex] || [];
      const melds = state.melds[playerIndex] || [];
      const voidSuit = state.voidSuit[playerIndex];
      const phase = state.phase;

      // Swap phase (换三张): select 3 same-suit tiles to swap.
      if (phase === 'swap') {
        return { type: 'swap', tileIds: chooseSwapTiles(hand, chooseVoidSmart(hand, melds)) };
      }

      // Void phase: score each suit by resulting shanten and tile count.
      if (phase === 'void') {
        const cands = SUITS3.map((suit) => {
          const n = countSuit(hand, suit);
          const sh = shanten(toCounts(hand, suit), melds.length);
          return { move: { type: 'void', suit }, score: -sh * 400 - n * 60 };
        });
        return pickFor(state, cands, PICK);
      }

      // Claim phase: decide whether to pung/kong/win/pass the last discard.
      if (phase === 'claim') {
        return claimDecision(state, playerIndex, hand, melds);
      }

      // Play phase: discard, or win if possible.
      if (phase === 'play') {
        // 碰牌后没有摸牌（_noDraw）：不能自摸，也不能暗杠/补杠，只能出牌。
        const noDraw = state._noDraw === true;
        // Win if hand is complete (self-draw).
        const info = noDraw ? null : huCheck(hand, melds, state.cfg || core.SICHUAN);
        if (info && info.win) {
          if (voidSatisfied(hand, voidSuit)) {
            return { type: 'win' };
          }
        }
        // Self-kong (暗杠): if we have 4 identical tiles and rain is on
        if (state._rain && !noDraw) {
          const selfKong = chooseSelfKong(hand, voidSuit);
          if (selfKong) {
            return { type: 'selfkong', suit: selfKong.k, num: selfKong.n };
          }
        }
        return chooseDiscard(hand, voidSuit, state, playerIndex);
      }

      return {};
    },
  };
};

// Give up the suit whose removal hurts the shape least
function chooseVoidSmart(hand, melds) {
  let best = null, bestS = Infinity, bestN = Infinity;
  for (const suit of SUITS3) {
    const n = countSuit(hand, suit);
    const sh = shanten(toCounts(hand, suit), (melds || []).length);
    if (sh < bestS || (sh === bestS && n < bestN)) { bestS = sh; bestN = n; best = suit; }
  }
  return best;
}

function countSuit(hand, suit) {
  let c = 0;
  for (const t of hand) if (t.k === suit) c++;
  return c;
}

function voidSatisfied(hand, voidSuit) {
  if (!voidSuit) return true;
  return countSuit(hand, voidSuit) === 0;
}

// Score how "connected" a tile is to others in the hand. Higher = more useful.
function tileConnectivity(hand, tile) {
  let score = 0;
  for (const o of hand) {
    if (o.id === tile.id) continue;
    if (o.k !== tile.k) continue;
    const diff = Math.abs(o.n - tile.n);
    if (diff === 0) score += 3;       // pair/potential pung
    else if (diff === 1) score += 2;  // adjacent (sequence)
    else if (diff === 2) score += 1;  // near (gap sequence)
  }
  return score;
}

// ---- shanten engine ----
const SUITS3 = ['wan', 'tong', 'tiao'];
const idxOf = (t) => SUITS3.indexOf(t.k) * 9 + (t.n - 1);

function toCounts(hand, skipSuit) {
  const c = new Array(27).fill(0);
  for (const t of hand) { if (t.k !== skipSuit) c[idxOf(t)]++; }
  return c;
}

// shanten of a hand (counts) with `fixed` exposed melds; -1 = complete
function shanten(c, fixed) {
  let best = 8 - 2 * fixed;
  let m = fixed, t = 0, pair = 0;
  function go(i) {
    while (i < 27 && c[i] === 0) i++;
    if (i >= 27) {
      const s = 8 - 2 * m - Math.min(t, 4 - m) - pair;
      if (s < best) best = s;
      return;
    }
    if (best <= -1) return;
    const pos = i % 9;
    if (c[i] >= 3) { c[i] -= 3; m++; go(i); m--; c[i] += 3; }
    if (pos <= 6 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; m++; go(i); m--; c[i]++; c[i + 1]++; c[i + 2]++; }
    if (!pair && c[i] >= 2) { pair = 1; c[i] -= 2; go(i); c[i] += 2; pair = 0; }
    if (c[i] >= 2) { c[i] -= 2; t++; go(i); t--; c[i] += 2; }
    if (pos <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; t++; go(i); t--; c[i]++; c[i + 1]++; }
    if (pos <= 6 && c[i + 2]) { c[i]--; c[i + 2]--; t++; go(i); t--; c[i]++; c[i + 2]++; }
    c[i]--; go(i); c[i]++;
  }
  go(0);
  if (fixed === 0) {
    let pairs = 0, kinds = 0;
    for (let i = 0; i < 27; i++) { if (c[i] >= 1) kinds++; if (c[i] >= 2) pairs++; }
    const q = 6 - pairs + Math.max(0, 7 - kinds);
    if (q < best) best = q;
  }
  return best;
}

// tiles of each kind that are visible to this seat (own hand excluded): discards + all melds
function visibleCounts(state, playerIndex) {
  const v = new Array(27).fill(0);
  for (const pile of state.discards || []) for (const t of pile) if (t && SUITS3.indexOf(t.k) >= 0) v[idxOf(t)]++;
  (state.melds || []).forEach((ms) => {
    for (const mm of ms || []) {
      if (!mm || !mm.tile || SUITS3.indexOf(mm.tile.k) < 0) continue;
      v[idxOf(mm.tile)] += mm.type === 'kong' ? 4 : 3;
    }
  });
  return v;
}

// Score all unique candidate discards in `hand` and pick via pickFor.
function chooseDiscard(hand, voidSuit, state, playerIndex) {
  if (hand.length === 1) return { type: 'discard', tileId: hand[0].id };

  const fixed = (state.melds[playerIndex] || []).length;
  const c = toCounts(hand, voidSuit);
  const vis = visibleCounts(state, playerIndex);
  const act = [];
  for (let o = 0; o < (state.hands || []).length; o++) {
    if (o !== playerIndex && !(state.winners || []).includes(o)) act.push(o);
  }

  const seen = new Set();
  const cands = [];
  for (const tile of hand) {
    const key = tile.k + tile.n;
    if (seen.has(key)) continue;
    seen.add(key);

    if (tile.k === voidSuit) {
      cands.push({
        move: { type: 'discard', tileId: tile.id },
        score: 3000 - tileConnectivity(hand, tile),
      });
      continue;
    }

    const i = idxOf(tile);
    c[i]--;
    const s0 = shanten(c, fixed);
    let ukeire = 0;
    for (let j = 0; j < 27; j++) {
      if (j === i || SUITS3[(j / 9) | 0] === voidSuit) continue;
      const near = c[j] > 0 || (j % 9 > 0 && c[j - 1] > 0) || (j % 9 < 8 && c[j + 1] > 0)
        || (j % 9 > 1 && c[j - 2] > 0) || (j % 9 < 7 && c[j + 2] > 0);
      if (!near && s0 > 0) continue;
      const avail = 4 - c[j] - vis[j];
      if (avail <= 0) continue;
      c[j]++;
      if (shanten(c, fixed) < s0) ukeire += avail;
      c[j]--;
    }
    c[i]++;
    let score = -s0 * 1000 + ukeire * 10 - tileConnectivity(hand, tile);
    if (s0 >= 1) {
      // safety: a suit an opponent gave up cannot be won on by them
      let safe = 0;
      for (const o of act) if (state.voidSuit[o] === tile.k) safe++;
      score += safe * 12;
      score += vis[i] * 2;
    }
    cands.push({ move: { type: 'discard', tileId: tile.id }, score });
  }

  if (cands.length === 1) return cands[0].move;
  return pickFor(state, cands, PICK);
}

// 换三张：选3张同色牌（优先选数目最多的花色中的孤张）
function chooseSwapTiles(hand, prefer) {
  const suits = ['wan', 'tong', 'tiao'];
  // 找数目最多的花色
  let bestSuit = suits[0], bestCount = 0;
  for (const s of suits) {
    const c = countSuit(hand, s);
    if (c > bestCount) { bestCount = c; bestSuit = s; }
  }
  if (prefer && countSuit(hand, prefer) >= 3) bestSuit = prefer;
  // 从该花色中选3张（优先孤张/边张）
  const suitTiles = hand.filter(t => t.k === bestSuit);
  // 按连接度排序，选最不重要的3张
  suitTiles.sort((a, b) => tileConnectivity(hand, a) - tileConnectivity(hand, b));
  return suitTiles.slice(0, 3).map(t => t.id);
}

// 暗杠：找手中有4张相同的牌
function chooseSelfKong(hand, voidSuit) {
  const counts = {};
  for (const t of hand) {
    if (t.k === voidSuit) continue; // void-suit tiles can only be discarded
    const key = t.k + ':' + t.n;
    counts[key] = (counts[key] || 0) + 1;
  }
  for (const key in counts) {
    if (counts[key] === 4) {
      const parts = key.split(':');
      return { k: parts[0], n: parseInt(parts[1]) };
    }
  }
  return null;
}

function claimDecision(state, playerIndex, hand, melds) {
  const ld = state.claim ? state.claim.tile : state.lastDiscard;
  if (!ld) return { type: 'pass' };
  const voidSuit = state.voidSuit[playerIndex];

  // Win on discard if it completes the hand.
  const testHand = hand.concat([ld]);
  const info = huCheck(testHand, melds, state.cfg || core.SICHUAN);
  if (info && info.win && voidSatisfied(hand, voidSuit)) {
    return { type: 'win' };
  }

  const cands = [{ move: { type: 'pass' }, score: 0 }];

  // Pung/kong if we have a pair/triplet of the discarded tile and it's not our void suit.
  if (ld.k !== voidSuit) {
    let c = 0;
    for (const tile of hand) {
      if (tile.k === ld.k && tile.n === ld.n) c++;
    }
    if (c >= 3 && (state.deck ? state.deck.length : state.deckCount) > 4) {
      cands.push({ move: { type: 'kong' }, score: 800 });
    }
    if (c >= 2) {
      cands.push({ move: { type: 'pung' }, score: 600 });
    }
  }

  if (cands.length === 1) return cands[0].move;
  return pickFor(state, cands, PICK);
}

// ---- Nightmare mode ----

const ZERO_VIS27 = new Array(27).fill(0);

function getDeckLen(state) {
  return Array.isArray(state.deck) ? state.deck.length : (state.deckCount || 0);
}

function chooseNightmareSwap(hand, melds, cfg) {
  const seen = new Set();
  let bestIds = null;
  let bestScore = -Infinity;

  for (const suit of SUITS3) {
    const suitTiles = hand.filter(t => t.k === suit).sort((a, b) => a.n - b.n);
    if (suitTiles.length < 3) continue;
    for (let i = 0; i < suitTiles.length - 2; i++) {
      for (let j = i + 1; j < suitTiles.length - 1; j++) {
        for (let k = j + 1; k < suitTiles.length; k++) {
          const a = suitTiles[i], b = suitTiles[j], d = suitTiles[k];
          const key = suit + ':' + a.n + ':' + b.n + ':' + d.n;
          if (seen.has(key)) continue;
          seen.add(key);

          const rem = [];
          for (const t of hand) {
            if (t.id !== a.id && t.id !== b.id && t.id !== d.id) rem.push(t);
          }
          const giveValue =
            (tileConnectivity(hand, a) + tileConnectivity(hand, b) + tileConnectivity(hand, d)) * 4 +
            ((a.n >= 3 && a.n <= 7 ? 3 : 0) + (b.n >= 3 && b.n <= 7 ? 3 : 0) + (d.n >= 3 && d.n <= 7 ? 3 : 0));

          // Evaluate best resulting void suit after removing these 3 tiles
          let bestVoidScore = -Infinity;
          for (const vs of SUITS3) {
            const c = toCounts(rem, vs);
            const ev = evalLib.evalUkeire(c, ZERO_VIS27, 0, { sevenPairs: true, voidSuitIdx: evalLib.SUIT_INDEX[vs] });
            const fan = evalLib.expectedFanScore(c, 0, melds, cfg, { countGen: true });
            const remSuitCnt = countSuit(rem, vs);
            let maxKeep = 0;
            for (const ks of SUITS3) {
              if (ks === vs) continue;
              const kc = countSuit(rem, ks);
              if (kc > maxKeep) maxKeep = kc;
            }
            const pureBonus = maxKeep >= 7 ? (maxKeep - 5) * 45 : (maxKeep >= 6 ? 25 : 0);
            const clearedBonus = (suit === vs && remSuitCnt === 0) ? 120 : 0;
            const sc = -ev.shanten * 1000 + ev.ukeire * 12 + fan * 30 + pureBonus + clearedBonus - remSuitCnt * 50;
            if (sc > bestVoidScore) bestVoidScore = sc;
          }

          const totalScore = bestVoidScore - giveValue;
          if (totalScore > bestScore) {
            bestScore = totalScore;
            bestIds = [a.id, b.id, d.id];
          }
        }
      }
    }
  }

  return bestIds ? { type: 'swap', tileIds: bestIds } : null;
}

function chooseNightmareVoid(hand, melds, cfg) {
  let bestSuit = null;
  let bestScore = -Infinity;
  const fixed = melds ? melds.length : 0;
  for (const vs of SUITS3) {
    const c = toCounts(hand, vs);
    const ev = evalLib.evalUkeire(c, ZERO_VIS27, fixed, { sevenPairs: true, voidSuitIdx: evalLib.SUIT_INDEX[vs] });
    const fan = evalLib.expectedFanScore(c, 0, melds, cfg, { countGen: true });
    const nVoid = countSuit(hand, vs);
    let maxKeep = 0;
    for (const ks of SUITS3) {
      if (ks === vs) continue;
      const kc = countSuit(hand, ks);
      if (kc > maxKeep) maxKeep = kc;
    }
    const pureBonus = maxKeep >= 7 ? (maxKeep - 5) * 45 : 0;
    const sc = -ev.shanten * 1000 + ev.ukeire * 14 + fan * 35 + pureBonus - nVoid * 45;
    if (sc > bestScore) {
      bestScore = sc;
      bestSuit = vs;
    }
  }
  return bestSuit ? { type: 'void', suit: bestSuit } : null;
}

function chooseNightmareSichuanDiscard(state, playerIndex, hand, melds, voidSuit, cfg, deadline) {
  if (hand.length === 1) return { type: 'discard', tileId: hand[0].id };

  const fixed = melds.length;
  const c = toCounts(hand, voidSuit);
  const vis = evalLib.countVisible(state, playerIndex, false);
  const voidSuitIdx = voidSuit ? evalLib.SUIT_INDEX[voidSuit] : -1;
  const evalOpts = { honours: false, sevenPairs: true, voidSuitIdx };

  const seen = new Set();
  const cands = [];
  let minSh = Infinity;

  for (const tile of hand) {
    const key = tile.k + tile.n;
    if (seen.has(key)) continue;
    seen.add(key);

    if (tile.k === voidSuit) {
      const dInfo = evalLib.estimateDanger(state, playerIndex, tile, vis, c, cfg);
      const conn = tileConnectivity(hand, tile);
      cands.push({
        move: { type: 'discard', tileId: tile.id },
        tile,
        shanten: 99,
        ukeire: 0,
        score: 50000 - conn * 5 - dInfo.danger * 60,
        isVoid: true,
      });
      continue;
    }

    const i = idxOf(tile);
    c[i]--;
    vis[i]++;
    const ev1 = evalLib.evalUkeire(c, vis, fixed, Object.assign({}, evalOpts, { skipIdx: i }));
    const fan = evalLib.expectedFanScore(c, 0, melds, cfg, { countGen: true, includeGangFan: true });
    vis[i]--;
    const dInfo = evalLib.estimateDanger(state, playerIndex, tile, vis, c, cfg);
    c[i]++;

    if (ev1.shanten < minSh) minSh = ev1.shanten;
    cands.push({
      move: { type: 'discard', tileId: tile.id },
      tile,
      idx: i,
      ev1,
      fan,
      dInfo,
      shanten: ev1.shanten,
      ukeire: ev1.ukeire,
      score: 0,
      isVoid: false,
    });
  }

  // If void tiles remain, dump the safest/least connected void tile immediately
  const hasVoid = cands.some(x => x.isVoid);
  if (hasVoid) {
    cands.sort((a, b) => b.score - a.score);
    return cands[0].move;
  }

  for (const cand of cands) {
    let look2 = 0;
    if (cand.shanten >= 1 && cand.shanten <= minSh + 1 && performance.now() < deadline - 70) {
      c[cand.idx]--;
      vis[cand.idx]++;
      look2 = evalLib.evalLookahead2(c, vis, fixed, Object.assign({}, evalOpts, { skipIdx: cand.idx }), cand.ev1);
      vis[cand.idx]--;
      c[cand.idx]++;
    }
    const conn = tileConnectivity(hand, cand.tile);
    const farWeight = cand.shanten >= 3 ? 2.6 : (cand.shanten === 2 ? 1.8 : (cand.shanten === 1 ? 0.9 : 0.35));
    const readyFactor = 0.4 + cand.dInfo.maxReadyProb * 1.6;
    const dangerPenalty = cand.dInfo.danger * 52 * farWeight * readyFactor;
    cand.score = -cand.shanten * 1000 + cand.ukeire * 14 + look2 * 5 + cand.fan * 70 - conn * 1.5 - dangerPenalty;
  }

  cands.sort((a, b) => b.score - a.score);

  // Check selfkong / addkong when not after a pung and enough wall remains
  const noDraw = state._noDraw === true;
  const deckLen = getDeckLen(state);
  if (!noDraw && deckLen > 4) {
    const bestSh = cands[0].shanten;
    const bestUk = cands[0].ukeire;

    // Self-kong (4 in hand)
    for (let i = 0; i < 27; i++) {
      if (c[i] === 4) {
        c[i] -= 4;
        vis[i] += 4;
        const evK = evalLib.evalUkeire(c, vis, fixed + 1, evalOpts);
        vis[i] -= 4;
        c[i] += 4;
        if (evK.shanten < bestSh || (evK.shanten === bestSh && (bestSh > 0 || evK.ukeire >= bestUk * 0.75))) {
          return { type: 'selfkong', suit: SUITS3[(i / 9) | 0], num: (i % 9) + 1 };
        }
      }
    }

    // Add-kong (3 in meld + 1 in hand)
    for (const m of melds) {
      if (!m || m.type !== 'pung' || !m.tile || m.tile.k === voidSuit) continue;
      const idx = idxOf(m.tile);
      if (idx >= 0 && c[idx] >= 1) {
        c[idx]--;
        vis[idx]++;
        const evA = evalLib.evalUkeire(c, vis, fixed, evalOpts);
        vis[idx]--;
        c[idx]++;
        if (evA.shanten < bestSh || (evA.shanten === bestSh && (bestSh > 0 || evA.ukeire >= bestUk * 0.75))) {
          return { type: 'addkong', suit: m.tile.k, num: m.tile.n };
        }
      }
    }
  }

  return cands[0].move;
}

function chooseNightmareSichuanClaim(state, playerIndex, hand, melds, voidSuit, cfg) {
  if (!state.claim || state.claim.order[state.claim.idx] !== playerIndex) return { type: 'pass' };
  const ld = state.claim.tile;
  if (!ld) return { type: 'pass' };

  const fixed = melds.length;
  const deckLen = getDeckLen(state);

  // Win check
  const testHand = hand.concat([ld]);
  const winInfo = huCheck(testHand, melds, cfg);
  if (winInfo && winInfo.win && voidSatisfied(hand, voidSuit)) {
    return { type: 'win' };
  }

  if (ld.k === voidSuit) return { type: 'pass' };

  let cnt = 0;
  for (const t of hand) if (t.k === ld.k && t.n === ld.n) cnt++;
  if (cnt < 2) return { type: 'pass' };

  const c = toCounts(hand, voidSuit);
  const vis = evalLib.countVisible(state, playerIndex, false);
  const voidSuitIdx = voidSuit ? evalLib.SUIT_INDEX[voidSuit] : -1;
  const evalOpts = { honours: false, sevenPairs: true, voidSuitIdx };

  const passEv = evalLib.evalUkeire(c, vis, fixed, evalOpts);
  const passFan = evalLib.expectedFanScore(c, 0, melds, cfg, { countGen: true, includeGangFan: true });
  const passScore = -passEv.shanten * 1000 + passEv.ukeire * 14 + passFan * 28;
  const cands = [{ move: { type: 'pass' }, score: passScore }];

  const ldIdx = idxOf(ld);

  // Evaluate pung (removes 2 of ld, fixed+1, then must discard 1 tile)
  c[ldIdx] -= 2;
  vis[ldIdx] += 2;
  let bestPungScore = -Infinity;
  let bestPungEv = null;
  let bestPungFan = 0;
  const pungMelds = melds.concat([{ type: 'pung', tile: { k: ld.k, n: ld.n }, tiles: [ld] }]);
  for (let k = 0; k < 27; k++) {
    if (c[k] <= 0) continue;
    c[k]--;
    vis[k]++;
    const evP = evalLib.evalUkeire(c, vis, fixed + 1, Object.assign({}, evalOpts, { skipIdx: k }));
    const fanP = evalLib.expectedFanScore(c, 0, pungMelds, cfg, { countGen: true, includeGangFan: true });
    const sc = -evP.shanten * 1000 + evP.ukeire * 14 + fanP * 28;
    if (sc > bestPungScore) {
      bestPungScore = sc;
      bestPungEv = evP;
      bestPungFan = fanP;
    }
    vis[k]--;
    c[k]++;
  }
  vis[ldIdx] -= 2;
  c[ldIdx] += 2;

  if (bestPungEv && bestPungEv.shanten <= passEv.shanten) cands.push({ move: { type: 'pung' }, score: bestPungScore + 1 });

  // Evaluate kong (removes 3 of ld, fixed+1, draws replacement, +3 fan)
  if (cnt >= 3 && deckLen > 4) {
    c[ldIdx] -= 3;
    vis[ldIdx] += 3;
    const kongMelds = melds.concat([{ type: 'kong', tile: { k: ld.k, n: ld.n }, tiles: [ld], from: state.claim.discarder }]);
    const evK = evalLib.evalUkeire(c, vis, fixed + 1, evalOpts);
    const fanK = evalLib.expectedFanScore(c, 0, kongMelds, cfg, { countGen: true, includeGangFan: true });
    vis[ldIdx] -= 3;
    c[ldIdx] += 3;
    const kongScore = -evK.shanten * 1000 + evK.ukeire * 14 + fanK * 28 + (state._rain ? 40 : 15);
    if (evK.shanten <= passEv.shanten && (evK.shanten < passEv.shanten || evK.ukeire >= passEv.ukeire * 0.6)) {
      cands.push({ move: { type: 'kong' }, score: kongScore });
    }
  }

  if (cands.length === 1) return { type: 'pass' };

  cands.sort((a, b) => b.score - a.score);
  return cands[0].move;
}

function nightmareMove(state, playerIndex) {
  const budgetMs = (state._options && state._options.botMs) || 350;
  const deadline = performance.now() + budgetMs;
  const hand = state.hands[playerIndex] || [];
  const melds = state.melds[playerIndex] || [];
  const voidSuit = state.voidSuit[playerIndex];
  const cfg = state.cfg || core.SICHUAN;
  const phase = state.phase;

  if (phase === 'swap') {
    if (state.currentPlayer !== playerIndex) return null;
    return chooseNightmareSwap(hand, melds, cfg);
  }
  if (phase === 'void') {
    if (state.currentPlayer !== playerIndex) return null;
    return chooseNightmareVoid(hand, melds, cfg);
  }
  if (phase === 'claim') {
    return chooseNightmareSichuanClaim(state, playerIndex, hand, melds, voidSuit, cfg);
  }
  if (phase === 'play') {
    if (state.currentPlayer !== playerIndex) return null;
    const noDraw = state._noDraw === true;
    const info = noDraw ? null : huCheck(hand, melds, cfg);
    if (info && info.win && voidSatisfied(hand, voidSuit)) {
      return { type: 'win' };
    }
    return chooseNightmareSichuanDiscard(state, playerIndex, hand, melds, voidSuit, cfg, deadline);
  }
  return null;
}
