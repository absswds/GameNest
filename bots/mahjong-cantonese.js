// bots/mahjong-cantonese.js — AI for Cantonese Mahjong (鸡平胡)
// Strategy: keep tiles that connect toward a winning hand, discard isolated tiles.
// In claim phase: win if possible, else pung/kong number tiles, chow when beneficial.

const { botName } = require('./lib/bot-name');
const { pickFor, isNightmare } = require('./lib/difficulty');
const { sampleSearch } = require('./lib/sample-search');
const evalLib = require('./lib/mahjong-eval');
const core = require('../games/lib/mahjong-core');
// 规则判定直接复用游戏模块，避免两边各写一份后不同步
const game = require('../games/mahjong-cantonese');
const { getCfg, findChowPairs, winAllowed } = game;

exports.name = 'mahjong-cantonese';
exports.nightmare = true;

// calibrated 2026-10-28 (bot-tier-eval --calibrate --dup, lossK 4): hard>normal 75.6%, normal>easy 77.5%, hard>easy 95.0%
const PICK = { temp: { easy: 106, normal: 15 }, lossK: { easy: 4, normal: 4 } };

// Count tiles in hand matching (k, n).
function matchCount(hand, k, n) {
  let c = 0;
  for (const t of hand) if (t.k === k && t.n === n) c++;
  return c;
}

// Count copies of (k, n) visible in discard piles.
function seenInDiscards(discards, k, n) {
  let c = 0;
  for (const pile of discards || []) {
    if (Array.isArray(pile)) {
      for (const d of pile) if (d && d.k === k && d.n === n) c++;
    } else if (pile && pile.k === k && pile.n === n) {
      c++;
    }
  }
  return c;
}

// Connectivity score: how many tiles in hand are "useful" alongside this tile.
// Higher = more connected = keep. Honours with no pair score low (dump first).
function connectivity(hand, tile) {
  if (tile.k === 'feng' || tile.k === 'jian') {
    const m = matchCount(hand, tile.k, tile.n);
    if (m >= 3) return 6;     // triple → kong candidate
    if (m === 2) return 4;    // pair → keep (could be the pair / pung)
    return 1;                 // single honour → dump
  }
  let score = 0;
  const k = tile.k, n = tile.n;
  // duplicates
  const dup = matchCount(hand, k, n);
  if (dup >= 3) score += 6;
  else if (dup === 2) score += 4;
  // sequence neighbors (within ±2)
  for (let d = -2; d <= 2; d++) {
    if (d === 0) continue;
    const nn = n + d;
    if (nn < 1 || nn > 9) continue;
    if (matchCount(hand, k, nn)) score += (Math.abs(d) === 1 ? 2 : 1);
  }
  return score;
}

// Find a chow pair for `tile` (first valid one, rules shared with the game module).
function bestChowPair(hand, tile) {
  const pairs = findChowPairs(hand, tile);
  return pairs.length ? pairs[0] : null;
}

exports.createBot = function (playerIndex) {
  let lightBots = null;
  return {
    name: botName(playerIndex, 'zh'),

    getMove: function (state) {
      if (isNightmare(state)) {
        if (!lightBots) {
          const n = state._playerCount || (state.hands && state.hands.length) || 4;
          lightBots = [];
          for (let i = 0; i < n; i++) lightBots.push(createLightCantoneseBot(i));
        }
        const mv = nightmareCantoneseMove(state, playerIndex, lightBots);
        if (mv) return mv;
      }

      const hand = state.hands[playerIndex];
      const cfg = getCfg(state);

      // ---- claim phase: only act if this bot is the current responder ----
      if (state.phase === 'claim' && state.claim) {
        const actor = state.claim.order[state.claim.idx];
        if (actor !== playerIndex) return { type: 'pass' };
        const tile = state.claim.tile;
        const n = state._playerCount;
        const isUpstream = playerIndex === (state.claim.discarder + 1) % n;

        // win if possible
        const test = hand.slice();
        test.push(tile);
        if (winAllowed(state, test, state.melds[playerIndex], false)) {
          return { type: 'win' };
        }

        const cands = [{ move: { type: 'pass' }, score: 0 }];
        const m = matchCount(hand, tile.k, tile.n);
        // kong: only for number tiles with 3 copies
        if (m >= 3 && tile.k !== 'feng' && tile.k !== 'jian') {
          cands.push({ move: { type: 'kong' }, score: 80 });
        }
        // pung: number tiles with a pair
        if (m >= 2 && tile.k !== 'feng' && tile.k !== 'jian') {
          cands.push({ move: { type: 'pung' }, score: 60 });
        }
        // chow: upstream only
        if (isUpstream) {
          const pair = bestChowPair(hand, tile);
          if (pair) cands.push({ move: { type: 'chow', tiles: pair.map(t => t.id) }, score: 45 });
        }
        if (cands.length === 1) return cands[0].move;
        cands.sort((a, b) => b.score - a.score);
        return pickFor(state, cands, PICK);
      }

      // ---- play phase ----
      if (state.phase === 'play' && state.currentPlayer === playerIndex) {
        const afterClaim = state._afterClaim === true;
        if (!afterClaim && winAllowed(state, hand, state.melds[playerIndex], true)) {
          return { type: 'win' };
        }
        if (!afterClaim) {
          const quadT = findQuad(hand);
          const addK = findAddKongTile(hand, state.melds[playerIndex]);
          const kongT = (quadT && quadT.k !== 'feng' && quadT.k !== 'jian') ? { t: quadT, type: 'selfkong' }
            : (addK && addK.k !== 'feng' && addK.k !== 'jian') ? { t: addK, type: 'addkong' } : null;
          if (kongT && !isTing(hand, state.melds[playerIndex], cfg)) {
            return { type: kongT.type, suit: kongT.t.k, num: kongT.t.n };
          }
        }
        // discard the least-connected tile（百搭红中不打）
        const wc = cfg.wildcard;
        const isWild = (t) => !!wc && t.k === wc.k && t.n === wc.n;
        const pool = hand.some(t => !isWild(t)) ? hand.filter(t => !isWild(t)) : hand;
        if (pool.length === 1) return { type: 'discard', tileId: pool[0].id };

        const discards = (state && state.discards) || [];
        const seenKeys = new Set();
        const cands = [];
        for (const t of pool) {
          const key = t.k + ':' + t.n;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          let sc = connectivity(hand, t);
          if (seenInDiscards(discards, t.k, t.n) >= 2) sc -= 1.5; // safer to discard
          cands.push({ move: { type: 'discard', tileId: t.id }, score: -sc * 10 });
        }
        if (cands.length === 1) return cands[0].move;
        cands.sort((a, b) => b.score - a.score);
        return pickFor(state, cands, PICK);
      }

      return { type: 'pass' };
    },
  };
};

// 找手中有 4 张相同的牌（用于暗杠）
function findQuad(hand) {
  const counts = {};
  for (const t of hand) {
    const key = t.k + ':' + t.n;
    counts[key] = (counts[key] || 0) + 1;
  }
  for (const key in counts) {
    if (counts[key] >= 4) {
      const [k, n] = key.split(':');
      return { k, n: parseInt(n, 10) };
    }
  }
  return null;
}

// 补杠：碰出的刻子 + 手中有第 4 张
function findAddKongTile(hand, melds) {
  if (!Array.isArray(melds)) return null;
  for (const m of melds) {
    if (m.type !== 'pung') continue;
    const r = m.tile || (m.tiles && m.tiles[0]);
    if (!r) continue;
    if (hand.some(t => t.k === r.k && t.n === r.n)) return { k: r.k, n: r.n };
  }
  return null;
}

// 是否已听牌：出牌阶段手里 3n+2 张，有任意一种打法打出后听牌（含字牌）即算听。
function isTing(hand, melds, cfg) {
  return hand.some((_, i) => core.isTenpai(hand.filter((__, j) => j !== i), melds, cfg));
}

// ---- Nightmare mode ----

function cantHandLen(h) {
  if (Array.isArray(h)) return h.length;
  return typeof h === 'number' ? h : 0;
}

function cantWallLen(state) {
  if (Array.isArray(state.wall)) return state.wall.length;
  return typeof state.wall === 'number' ? state.wall : 0;
}

function makeCantEvalOpts(cfg, wildcards) {
  const wildIdx = cfg.wildcard ? evalLib.idxOfTile(cfg.wildcard, true) : -1;
  return {
    honours: true,
    wildcards,
    wildIdx,
    sevenPairs: true,
    thirteenOrphans: wildcards === 0,
  };
}

function minFanBonus(fan, state) {
  const minFan = state && state._minFan ? state._minFan : 0;
  if (minFan <= 1) return 0;
  return fan >= minFan ? 35 : -Math.min(40, (minFan - fan) * 18);
}

function buildCantoneseWorldFactory(state, me) {
  if (!Array.isArray(state.hands) || !Array.isArray(state.discards) || !Array.isArray(state.melds)) return null;
  const nPlayers = state._playerCount || state.hands.length;
  const myHand = state.hands[me];
  if (!Array.isArray(myHand)) return null;

  const remCounts = new Array(34).fill(4);
  for (const t of myHand) {
    const idx = evalLib.idxOfTile(t, true);
    if (idx < 0) return null;
    remCounts[idx]--;
  }
  for (const pile of state.discards) {
    if (!Array.isArray(pile)) continue;
    for (const t of pile) {
      const idx = evalLib.idxOfTile(t, true);
      if (idx >= 0) remCounts[idx]--;
    }
  }

  const hiddenKongs = [];
  for (let p = 0; p < nPlayers; p++) {
    const ms = state.melds[p] || [];
    for (let mIdx = 0; mIdx < ms.length; mIdx++) {
      const m = ms[mIdx];
      if (!m) continue;
      if (Array.isArray(m.tiles) && m.tiles.length >= 3) {
        for (const t of m.tiles) {
          const idx = evalLib.idxOfTile(t, true);
          if (idx >= 0) remCounts[idx]--;
        }
      } else if (p === me && m.tile) {
        const idx = evalLib.idxOfTile(m.tile, true);
        if (idx >= 0) remCounts[idx] -= (m.type === 'kong' ? 4 : 3);
      } else if (m.type === 'kong') {
        hiddenKongs.push({ seat: p, meldIdx: mIdx });
      }
    }
  }

  let totalRem = 0;
  for (let i = 0; i < 34; i++) {
    if (remCounts[i] < 0) return null;
    totalRem += remCounts[i];
  }
  const wLen = cantWallLen(state);
  let otherLenSum = 0;
  const otherSeats = [];
  for (let p = 0; p < nPlayers; p++) {
    if (p !== me) {
      otherSeats.push(p);
      otherLenSum += cantHandLen(state.hands[p]);
    }
  }
  if (totalRem !== otherLenSum + wLen + 4 * hiddenKongs.length) return null;

  const template = {};
  for (const k of Object.keys(state)) {
    if (k === 'wall' || k === 'hands') continue;
    template[k] = state[k];
  }
  const hardOpts = Object.assign({}, state._options || {}, { difficulty: 'hard' });
  delete hardOpts.botMs;
  const cfg = getCfg(state);
  const wildIdx = cfg.wildcard ? evalLib.idxOfTile(cfg.wildcard, true) : -1;

  return function deal() {
    const counts = remCounts.slice();
    const world = structuredClone(template);
    world._options = Object.assign({}, hardOpts);
    world._playerCount = nPlayers;
    if (world._discardCounter === undefined) world._discardCounter = 0;
    if (world.claim && !world.claim.responses) world.claim.responses = {};
    if (world.lastDiscard && !world.lastDiscard.tile && world.lastDiscard.k) {
      world.lastDiscard = {
        tile: { k: world.lastDiscard.k, n: world.lastDiscard.n, id: world.lastDiscard.id },
        player: world.lastDiscard.player,
      };
    }

    let seqId = 0;
    for (const hk of hiddenKongs) {
      const quadCands = [];
      for (let i = 0; i < 34; i++) {
        if (counts[i] === 4) quadCands.push(i);
      }
      if (!quadCands.length) return null;
      const nonWild = wildIdx >= 0 ? quadCands.filter(i => i !== wildIdx) : quadCands;
      const pickList = nonWild.length ? nonWild : quadCands;
      const chosen = pickList[Math.floor(Math.random() * pickList.length)];
      counts[chosen] -= 4;
      const tileObj = evalLib.tileOfIdx(chosen);
      world.melds[hk.seat][hk.meldIdx] = {
        type: 'kong',
        tile: { k: tileObj.k, n: tileObj.n },
        tiles: [],
        from: hk.seat,
      };
    }

    const pool = [];
    for (let i = 0; i < 34; i++) {
      const info = evalLib.tileOfIdx(i);
      for (let c = 0; c < counts[i]; c++) {
        pool.push({ k: info.k, n: info.n, id: 'cw_' + info.k + info.n + '_' + (seqId++) });
      }
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }

    const hands = new Array(nPlayers);
    hands[me] = myHand.map(t => ({ k: t.k, n: t.n, id: t.id }));
    for (const o of otherSeats) {
      const need = cantHandLen(state.hands[o]);
      const picked = pool.splice(0, need);
      core.sortTiles(picked);
      hands[o] = picked;
    }

    world.hands = hands;
    world.wall = pool;
    return world;
  };
}

function cantoneseReward(w, me) {
  if (w.winner === null || w.winner === undefined || w.winner < 0) return 0;
  const fan = (w.winInfo && w.winInfo.fan) || 1;
  if (w.winner === me) return fan * (w.winInfo && w.winInfo.from === -1 ? 1.5 : 1.0);
  if (w.winInfo && w.winInfo.from === me) return -fan * 2.0;
  if (w.winInfo && w.winInfo.from === -1) return -fan;
  return -0.2;
}

function createLightCantoneseBot(seat) {
  return {
    getMove(w) {
      const hand = w.hands[seat] || [];
      const melds = w.melds[seat] || [];
      const cfg = getCfg(w);
      const wc = cfg.wildcard;
      const isWild = (t) => !!wc && t.k === wc.k && t.n === wc.n;
      const fixed = melds.length;

      if (w.phase === 'claim' && w.claim) {
        const actor = w.claim.order[w.claim.idx];
        if (actor !== seat) return { type: 'pass' };
        const tile = w.claim.tile;
        if (!tile) return { type: 'pass' };
        if (winAllowed(w, hand.concat([tile]), melds, false)) {
          return { type: 'win' };
        }
        if (isWild(tile)) return { type: 'pass' };

        const { c, wildcards } = evalLib.handToCounts(hand, { honours: true, wildcard: wc });
        const evalOpts = makeCantEvalOpts(cfg, wildcards);
        const sNow = evalLib.shantenCounts(c, fixed, evalOpts);
        const tIdx = evalLib.idxOfTile(tile, true);
        const cnt = matchCount(hand, tile.k, tile.n);

        if (cnt >= 3 && cantWallLen(w) > 4 && tIdx >= 0) {
          c[tIdx] -= 3;
          const sKong = evalLib.shantenCounts(c, fixed + 1, evalOpts);
          c[tIdx] += 3;
          if (sKong < sNow) return { type: 'kong' };
        }
        if (cnt >= 2 && tIdx >= 0) {
          c[tIdx] -= 2;
          let bestPung = Infinity;
          for (let k = 0; k < 34; k++) {
            if (c[k] <= 0) continue;
            c[k]--;
            const sk = evalLib.shantenCounts(c, fixed + 1, evalOpts);
            if (sk < bestPung) bestPung = sk;
            c[k]++;
          }
          c[tIdx] += 2;
          if (bestPung < sNow) return { type: 'pung' };
        }

        const n = w._playerCount || w.hands.length;
        if (seat === (w.claim.discarder + 1) % n) {
          const pairs = findChowPairs(hand, tile);
          for (const pair of pairs) {
            const i0 = evalLib.idxOfTile(pair[0], true);
            const i1 = evalLib.idxOfTile(pair[1], true);
            c[i0]--; c[i1]--;
            let bestChow = Infinity;
            for (let k = 0; k < 34; k++) {
              if (c[k] <= 0) continue;
              c[k]--;
              const sk = evalLib.shantenCounts(c, fixed + 1, evalOpts);
              if (sk < bestChow) bestChow = sk;
              c[k]++;
            }
            c[i0]++; c[i1]++;
            if (bestChow < sNow) return { type: 'chow', tiles: pair.map(t => t.id) };
          }
        }
        return { type: 'pass' };
      }

      if (w.phase === 'play' && w.currentPlayer === seat) {
        if (!w._afterClaim && winAllowed(w, hand, melds, true)) {
          return { type: 'win' };
        }
        const pool = hand.some(t => !isWild(t)) ? hand.filter(t => !isWild(t)) : hand;
        if (pool.length === 1) return { type: 'discard', tileId: pool[0].id };

        const { c, wildcards } = evalLib.handToCounts(hand, { honours: true, wildcard: wc });
        const evalOpts = makeCantEvalOpts(cfg, wildcards);
        const seen = new Set();
        let bestTile = pool[0];
        let bestSh = Infinity;
        let bestConn = Infinity;
        for (const t of pool) {
          const key = t.k + ':' + t.n;
          if (seen.has(key)) continue;
          seen.add(key);
          const idx = evalLib.idxOfTile(t, true);
          if (!isWild(t) && idx >= 0) c[idx]--;
          const sh = evalLib.shantenCounts(c, fixed, isWild(t) ? makeCantEvalOpts(cfg, wildcards - 1) : evalOpts);
          if (!isWild(t) && idx >= 0) c[idx]++;
          const cn = connectivity(hand, t);
          if (sh < bestSh || (sh === bestSh && cn < bestConn)) {
            bestSh = sh;
            bestConn = cn;
            bestTile = t;
          }
        }
        return { type: 'discard', tileId: bestTile.id };
      }

      return { type: 'pass' };
    },
  };
}

function chooseNightmareCantoneseDiscard(state, playerIndex, hand, melds, cfg, lightBots, deadline) {
  const wc = cfg.wildcard;
  const isWild = (t) => !!wc && t.k === wc.k && t.n === wc.n;
  const pool = hand.some(t => !isWild(t)) ? hand.filter(t => !isWild(t)) : hand;
  if (pool.length === 1) return { type: 'discard', tileId: pool[0].id };

  const fixed = melds.length;
  const { c, wildcards } = evalLib.handToCounts(hand, { honours: true, wildcard: wc });
  const evalOpts = makeCantEvalOpts(cfg, wildcards);
  const vis = evalLib.countVisible(state, playerIndex, true);

  const seen = new Set();
  const cands = [];
  let minSh = Infinity;

  for (const tile of pool) {
    const key = tile.k + ':' + tile.n;
    if (seen.has(key)) continue;
    seen.add(key);

    const i = evalLib.idxOfTile(tile, true);
    const tileIsWild = isWild(tile);
    const curOpts = tileIsWild ? makeCantEvalOpts(cfg, wildcards - 1) : evalOpts;
    if (!tileIsWild && i >= 0) c[i]--;
    vis[i]++;
    const ev1 = evalLib.evalUkeire(c, vis, fixed, Object.assign({}, curOpts, { skipIdx: i }));
    const fan = evalLib.expectedFanScore(c, tileIsWild ? wildcards - 1 : wildcards, melds, cfg, {});
    vis[i]--;
    const dInfo = evalLib.estimateDanger(state, playerIndex, tile, vis, c, cfg);
    if (!tileIsWild && i >= 0) c[i]++;

    if (ev1.shanten < minSh) minSh = ev1.shanten;
    cands.push({
      move: { type: 'discard', tileId: tile.id },
      tile,
      idx: i,
      tileIsWild,
      curOpts,
      ev1,
      fan,
      dInfo,
      shanten: ev1.shanten,
      ukeire: ev1.ukeire,
      score: 0,
    });
  }

  for (const cand of cands) {
    let look2 = 0;
    if (cand.shanten >= 1 && cand.shanten <= minSh + 1 && performance.now() < deadline - 70) {
      if (!cand.tileIsWild && cand.idx >= 0) c[cand.idx]--;
      vis[cand.idx]++;
      look2 = evalLib.evalLookahead2(c, vis, fixed, Object.assign({}, cand.curOpts, { skipIdx: cand.idx }), cand.ev1);
      vis[cand.idx]--;
      if (!cand.tileIsWild && cand.idx >= 0) c[cand.idx]++;
    }
    const conn = connectivity(hand, cand.tile);
    const farWeight = cand.shanten >= 3 ? 2.6 : (cand.shanten === 2 ? 1.8 : (cand.shanten === 1 ? 0.9 : 0.35));
    const readyFactor = 0.4 + cand.dInfo.maxReadyProb * 1.6;
    const dangerPenalty = cand.dInfo.danger * 26 * farWeight * readyFactor;
    cand.score = -cand.shanten * 1000 + cand.ukeire * 14 + look2 * 5 + cand.fan * 26 +
      minFanBonus(cand.fan, state) - conn * 1.5 - dangerPenalty;
  }

  cands.sort((a, b) => b.score - a.score);

  // Check selfkong / addkong when not after claim and wall remains
  const afterClaim = state._afterClaim === true;
  const wLen = cantWallLen(state);
  if (!afterClaim && wLen > 4) {
    const bestSh = cands[0].shanten;
    const bestUk = cands[0].ukeire;

    for (let i = 0; i < 34; i++) {
      if (c[i] === 4) {
        c[i] -= 4;
        vis[i] += 4;
        const evK = evalLib.evalUkeire(c, vis, fixed + 1, evalOpts);
        vis[i] -= 4;
        c[i] += 4;
        if (evK.shanten < bestSh || (evK.shanten === bestSh && (bestSh > 0 || evK.ukeire >= bestUk))) {
          const info = evalLib.tileOfIdx(i);
          return { type: 'selfkong', suit: info.k, num: info.n };
        }
      }
    }

    for (const m of melds) {
      if (!m || m.type !== 'pung') continue;
      const r = m.tile || (m.tiles && m.tiles[0]);
      if (!r || (wc && r.k === wc.k && r.n === wc.n)) continue;
      const idx = evalLib.idxOfTile(r, true);
      if (idx >= 0 && c[idx] >= 1) {
        c[idx]--;
        vis[idx]++;
        const evA = evalLib.evalUkeire(c, vis, fixed, evalOpts);
        vis[idx]--;
        c[idx]++;
        if (evA.shanten < bestSh || (evA.shanten === bestSh && (bestSh > 0 || evA.ukeire >= bestUk))) {
          return { type: 'addkong', suit: r.k, num: r.n };
        }
      }
    }
  }

  if (cands.length === 1) return cands[0].move;

  const topCands = [cands[0]];
  for (let i = 1; i < cands.length && topCands.length < 4; i++) {
    if (topCands.length < 2 || cands[0].score - cands[i].score <= 450) {
      topCands.push(cands[i]);
    }
  }

  const remMs = deadline - performance.now() - 15;
  if (topCands.length >= 2 && remMs >= 45) {
    const deal = buildCantoneseWorldFactory(state, playerIndex);
    if (deal) {
      const res = sampleSearch({
        game,
        bots: lightBots,
        me: playerIndex,
        moves: topCands.map(x => x.move),
        deal,
        done: (w) => w.phase === 'over',
        reward: (w) => cantoneseReward(w, playerIndex),
        budgetMs: remMs,
        maxWorlds: 150,
      });
      if (res.worlds >= 18) {
        let bestMove = topCands[0].move;
        let bestComb = -Infinity;
        for (let i = 0; i < topCands.length; i++) {
          const sc = res.scores[i];
          if (!sc || sc.n < Math.min(res.worlds, 10)) continue;
          const combined = topCands[i].score + sc.mean * 30;
          if (combined > bestComb) {
            bestComb = combined;
            bestMove = topCands[i].move;
          }
        }
        return bestMove;
      }
    }
  }

  return cands[0].move;
}

function chooseNightmareCantoneseClaim(state, playerIndex, hand, melds, cfg, lightBots, deadline) {
  if (!state.claim) return { type: 'pass' };
  const actor = state.claim.order[state.claim.idx];
  if (actor !== playerIndex) return { type: 'pass' };
  const tile = state.claim.tile;
  if (!tile) return { type: 'pass' };

  // Win if legal under current rules (_minFan etc.)
  if (winAllowed(state, hand.concat([tile]), melds, false)) {
    return { type: 'win' };
  }

  const wc = cfg.wildcard;
  if (wc && tile.k === wc.k && tile.n === wc.n) return { type: 'pass' };

  const n = state._playerCount || state.hands.length;
  const isUpstream = playerIndex === (state.claim.discarder + 1) % n;
  const fixed = melds.length;
  const wLen = cantWallLen(state);

  const { c, wildcards } = evalLib.handToCounts(hand, { honours: true, wildcard: wc });
  const evalOpts = makeCantEvalOpts(cfg, wildcards);
  const vis = evalLib.countVisible(state, playerIndex, true);

  const passEv = evalLib.evalUkeire(c, vis, fixed, evalOpts);
  const passFan = evalLib.expectedFanScore(c, wildcards, melds, cfg, {});
  const passScore = -passEv.shanten * 1000 + passEv.ukeire * 14 + passFan * 26 + minFanBonus(passFan, state);
  const cands = [{ move: { type: 'pass' }, score: passScore }];

  const tIdx = evalLib.idxOfTile(tile, true);
  const cnt = matchCount(hand, tile.k, tile.n);

  // Evaluate pung
  if (cnt >= 2 && tIdx >= 0) {
    c[tIdx] -= 2;
    vis[tIdx] += 2;
    const pungMelds = melds.concat([{ type: 'pung', from: state.claim.discarder, tiles: [tile, tile, tile] }]);
    let bestPungScore = -Infinity;
    let bestPungEv = null;
    let bestPungFan = 0;
    for (let k = 0; k < 34; k++) {
      if (c[k] <= 0) continue;
      c[k]--;
      vis[k]++;
      const evP = evalLib.evalUkeire(c, vis, fixed + 1, Object.assign({}, evalOpts, { skipIdx: k }));
      const fanP = evalLib.expectedFanScore(c, wildcards, pungMelds, cfg, {});
      const sc = -evP.shanten * 1000 + evP.ukeire * 14 + fanP * 26 + minFanBonus(fanP, state);
      if (sc > bestPungScore) {
        bestPungScore = sc;
        bestPungEv = evP;
        bestPungFan = fanP;
      }
      vis[k]--;
      c[k]++;
    }
    vis[tIdx] -= 2;
    c[tIdx] += 2;

    if (bestPungEv && (
      bestPungEv.shanten < passEv.shanten ||
      (bestPungEv.shanten === passEv.shanten && bestPungFan >= passFan + 0.8 && bestPungEv.ukeire >= passEv.ukeire * 0.65) ||
      (bestPungEv.shanten === passEv.shanten && bestPungEv.shanten <= 1 && bestPungEv.ukeire >= passEv.ukeire + 3)
    )) {
      cands.push({ move: { type: 'pung' }, score: bestPungScore });
    }
  }

  // Evaluate kong
  if (cnt >= 3 && wLen > 4 && tIdx >= 0) {
    c[tIdx] -= 3;
    vis[tIdx] += 3;
    const kongMelds = melds.concat([{ type: 'kong', from: state.claim.discarder, tiles: [tile, tile, tile, tile] }]);
    const evK = evalLib.evalUkeire(c, vis, fixed + 1, evalOpts);
    const fanK = evalLib.expectedFanScore(c, wildcards, kongMelds, cfg, {});
    vis[tIdx] -= 3;
    c[tIdx] += 3;
    const kongScore = -evK.shanten * 1000 + evK.ukeire * 14 + fanK * 26 + minFanBonus(fanK, state) + 12;
    if (evK.shanten <= passEv.shanten && (evK.shanten < passEv.shanten || evK.ukeire >= passEv.ukeire * 0.6)) {
      cands.push({ move: { type: 'kong' }, score: kongScore });
    }
  }

  // Evaluate every valid chow pair (upstream only)
  if (isUpstream) {
    const pairs = findChowPairs(hand, tile);
    for (const pair of pairs) {
      const i0 = evalLib.idxOfTile(pair[0], true);
      const i1 = evalLib.idxOfTile(pair[1], true);
      if (i0 < 0 || i1 < 0) continue;
      c[i0]--; c[i1]--;
      vis[i0]++; vis[i1]++;
      const chowMelds = melds.concat([{ type: 'chow', from: state.claim.discarder, tiles: [tile, pair[0], pair[1]] }]);
      let bestChowScore = -Infinity;
      let bestChowEv = null;
      let bestChowFan = 0;
      for (let k = 0; k < 34; k++) {
        if (c[k] <= 0) continue;
        c[k]--;
        vis[k]++;
        const evC = evalLib.evalUkeire(c, vis, fixed + 1, Object.assign({}, evalOpts, { skipIdx: k }));
        const fanC = evalLib.expectedFanScore(c, wildcards, chowMelds, cfg, {});
        const sc = -evC.shanten * 1000 + evC.ukeire * 14 + fanC * 26 + minFanBonus(fanC, state);
        if (sc > bestChowScore) {
          bestChowScore = sc;
          bestChowEv = evC;
          bestChowFan = fanC;
        }
        vis[k]--;
        c[k]++;
      }
      vis[i0]--; vis[i1]--;
      c[i0]++; c[i1]++;

      if (bestChowEv && (
        bestChowEv.shanten < passEv.shanten ||
        (bestChowEv.shanten === passEv.shanten && bestChowFan >= passFan + 0.8 && bestChowEv.ukeire >= passEv.ukeire * 0.65) ||
        (bestChowEv.shanten === passEv.shanten && bestChowEv.shanten <= 1 && bestChowEv.ukeire >= passEv.ukeire + 3)
      )) {
        cands.push({ move: { type: 'chow', tiles: pair.map(t => t.id) }, score: bestChowScore });
      }
    }
  }

  if (cands.length === 1) return { type: 'pass' };

  cands.sort((a, b) => b.score - a.score);
  const topCands = cands.slice(0, 4);
  const remMs = deadline - performance.now() - 15;
  if (topCands.length >= 2 && remMs >= 45) {
    const deal = buildCantoneseWorldFactory(state, playerIndex);
    if (deal) {
      const res = sampleSearch({
        game,
        bots: lightBots,
        me: playerIndex,
        moves: topCands.map(x => x.move),
        deal,
        done: (w) => w.phase === 'over',
        reward: (w) => cantoneseReward(w, playerIndex),
        budgetMs: remMs,
        maxWorlds: 120,
      });
      if (res.worlds >= 18) {
        let bestMove = topCands[0].move;
        let bestComb = -Infinity;
        for (let i = 0; i < topCands.length; i++) {
          const sc = res.scores[i];
          if (!sc || sc.n < Math.min(res.worlds, 10)) continue;
          const combined = topCands[i].score + sc.mean * 30;
          if (combined > bestComb) {
            bestComb = combined;
            bestMove = topCands[i].move;
          }
        }
        return bestMove;
      }
    }
  }

  return topCands[0].move;
}

function nightmareCantoneseMove(state, playerIndex, lightBots) {
  const budgetMs = (state._options && state._options.botMs) || 350;
  const deadline = performance.now() + budgetMs;
  const hand = state.hands[playerIndex];
  if (!Array.isArray(hand)) return null;
  const melds = state.melds[playerIndex] || [];
  const cfg = getCfg(state);

  if (state.phase === 'claim' && state.claim) {
    return chooseNightmareCantoneseClaim(state, playerIndex, hand, melds, cfg, lightBots, deadline);
  }
  if (state.phase === 'play' && state.currentPlayer === playerIndex) {
    const afterClaim = state._afterClaim === true;
    if (!afterClaim && winAllowed(state, hand, melds, true)) {
      return { type: 'win' };
    }
    return chooseNightmareCantoneseDiscard(state, playerIndex, hand, melds, cfg, lightBots, deadline);
  }
  return null;
}
