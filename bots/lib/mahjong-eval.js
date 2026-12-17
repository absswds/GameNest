// bots/lib/mahjong-eval.js
// Fast shanten (suit-wise memo), ukeire, expected fan, and tile danger evaluation.

const SUITS3 = ['wan', 'tong', 'tiao'];
const SUIT_INDEX = { wan: 0, tong: 1, tiao: 2 };
const HONOUR_KEYS = [
  { k: 'feng', n: 1 }, { k: 'feng', n: 2 }, { k: 'feng', n: 3 }, { k: 'feng', n: 4 },
  { k: 'jian', n: 1 }, { k: 'jian', n: 2 }, { k: 'jian', n: 3 },
];
const TERMINAL_INDICES34 = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

const MEMO_LIMIT = 50000;
const suitMemo = new Map();

function idxOfTile(t, withHonours) {
  if (!t) return -1;
  const si = SUIT_INDEX[t.k];
  if (si !== undefined) return si * 9 + (t.n - 1);
  if (withHonours) {
    if (t.k === 'feng') return 27 + (t.n - 1);
    if (t.k === 'jian') return 31 + (t.n - 1);
  }
  return -1;
}

function tileOfIdx(idx) {
  if (idx < 27) return { k: SUITS3[(idx / 9) | 0], n: (idx % 9) + 1 };
  return HONOUR_KEYS[idx - 27];
}

function pack9(c, offset) {
  return (
    c[offset] |
    (c[offset + 1] << 3) |
    (c[offset + 2] << 6) |
    (c[offset + 3] << 9) |
    (c[offset + 4] << 12) |
    (c[offset + 5] << 15) |
    (c[offset + 6] << 18) |
    (c[offset + 7] << 21) |
    (c[offset + 8] << 24)
  );
}

// Solve one suit (9 counts) without a pair: returns Int8Array(5) where arr[m] = max tatsu, -1 if unreachable.
function solveSuitNoPair(c, offset) {
  const key = pack9(c, offset);
  const hit = suitMemo.get(key);
  if (hit) return hit.np;

  const a = [
    c[offset], c[offset + 1], c[offset + 2],
    c[offset + 3], c[offset + 4], c[offset + 5],
    c[offset + 6], c[offset + 7], c[offset + 8],
  ];
  const np = [-1, -1, -1, -1, -1];

  function go(i, m, t) {
    while (i < 9 && a[i] === 0) i++;
    if (i >= 9) {
      const mm = m > 4 ? 4 : m;
      if (t > np[mm]) np[mm] = t;
      return;
    }
    if (a[i] >= 3) {
      a[i] -= 3;
      go(i, m + 1, t);
      a[i] += 3;
    }
    if (i <= 6 && a[i + 1] > 0 && a[i + 2] > 0) {
      a[i]--; a[i + 1]--; a[i + 2]--;
      go(i, m + 1, t);
      a[i]++; a[i + 1]++; a[i + 2]++;
    }
    if (a[i] >= 2) {
      a[i] -= 2;
      go(i, m, t + 1);
      a[i] += 2;
    }
    if (i <= 7 && a[i + 1] > 0) {
      a[i]--; a[i + 1]--;
      go(i, m, t + 1);
      a[i]++; a[i + 1]++;
    }
    if (i <= 6 && a[i + 2] > 0) {
      a[i]--; a[i + 2]--;
      go(i, m, t + 1);
      a[i]++; a[i + 2]++;
    }
    const saved = a[i];
    a[i] = 0;
    go(i + 1, m, t);
    a[i] = saved;
  }

  go(0, 0, 0);
  if (suitMemo.size >= MEMO_LIMIT) suitMemo.clear();
  suitMemo.set(key, { np, wp: null });
  return np;
}

function getSuitData(c, offset) {
  const key = pack9(c, offset);
  let entry = suitMemo.get(key);
  if (!entry) {
    solveSuitNoPair(c, offset);
    entry = suitMemo.get(key);
  }
  if (entry.wp) return entry;

  const wp = [-1, -1, -1, -1, -1];
  const a = [
    c[offset], c[offset + 1], c[offset + 2],
    c[offset + 3], c[offset + 4], c[offset + 5],
    c[offset + 6], c[offset + 7], c[offset + 8],
  ];
  for (let j = 0; j < 9; j++) {
    if (a[j] >= 2) {
      a[j] -= 2;
      const subNp = solveSuitNoPair(a, 0);
      a[j] += 2;
      for (let m = 0; m <= 4; m++) {
        if (subNp[m] > wp[m]) wp[m] = subNp[m];
      }
    }
  }
  entry.wp = wp;
  return entry;
}

function solveHonours(c) {
  let np = [0, -1, -1, -1, -1];
  let wp = [-1, -1, -1, -1, -1];
  for (let i = 27; i < 34; i++) {
    const cnt = c[i];
    if (cnt < 2) continue;
    const nNp = [-1, -1, -1, -1, -1];
    const nWp = [-1, -1, -1, -1, -1];
    if (cnt === 2) {
      for (let m = 0; m <= 4; m++) {
        if (np[m] >= 0) {
          if (np[m] + 1 > nNp[m]) nNp[m] = np[m] + 1;
          if (np[m] > nWp[m]) nWp[m] = np[m];
        }
        if (wp[m] >= 0 && wp[m] + 1 > nWp[m]) nWp[m] = wp[m] + 1;
      }
    } else {
      // cnt === 3 or 4: pung (m+1) or pair-tatsu (t+1); or if taking pair: 4 leaves a tatsu, 3 leaves 1 tile
      const remT = cnt >= 4 ? 1 : 0;
      for (let m = 0; m <= 4; m++) {
        if (np[m] >= 0) {
          const m1 = m < 4 ? m + 1 : 4;
          if (np[m] > nNp[m1]) nNp[m1] = np[m];
          if (np[m] + 1 > nNp[m]) nNp[m] = np[m] + 1;
          if (np[m] + remT > nWp[m]) nWp[m] = np[m] + remT;
        }
        if (wp[m] >= 0) {
          const m1 = m < 4 ? m + 1 : 4;
          if (wp[m] > nWp[m1]) nWp[m1] = wp[m];
          if (wp[m] + 1 > nWp[m]) nWp[m] = wp[m] + 1;
        }
      }
    }
    np = nNp;
    wp = nWp;
  }
  return { np, wp };
}

function combineComp(dpNp, dpWp, comp) {
  const nNp = [-1, -1, -1, -1, -1];
  const nWp = [-1, -1, -1, -1, -1];
  const cNp = comp.np;
  const cWp = comp.wp;
  for (let m1 = 0; m1 <= 4; m1++) {
    const aN = dpNp[m1];
    const aW = dpWp[m1];
    if (aN < 0 && aW < 0) continue;
    for (let m2 = 0; m2 <= 4 - m1; m2++) {
      const m = m1 + m2;
      if (aN >= 0) {
        if (cNp[m2] >= 0 && aN + cNp[m2] > nNp[m]) nNp[m] = aN + cNp[m2];
        if (cWp[m2] >= 0 && aN + cWp[m2] > nWp[m]) nWp[m] = aN + cWp[m2];
      }
      if (aW >= 0 && cNp[m2] >= 0 && aW + cNp[m2] > nWp[m]) {
        nWp[m] = aW + cNp[m2];
      }
    }
  }
  return { np: nNp, wp: nWp };
}

function shantenWithWildcards(m, t, pair, totalNonWild, fixed, wildcards) {
  let singles = totalNonWild - 3 * (m - fixed) - 2 * t - 2 * pair;
  if (singles < 0) singles = 0;
  let w = wildcards;
  while (w > 0) {
    if (t > 0 && m < 4) {
      t--; m++; w--;
    } else if (pair === 0 && singles > 0) {
      pair = 1; singles--; w--;
    } else if (singles > 0 && m + t < 4) {
      singles--; t++; w--;
    } else if (pair === 0 && w >= 2) {
      pair = 1; w -= 2;
    } else if (m < 4 && w >= 3) {
      m++; w -= 3;
    } else if (m + t < 4 && w >= 2) {
      t++; w -= 2;
    } else {
      break;
    }
  }
  const tCap = Math.min(t, 4 - m);
  return 8 - 2 * m - tCap - pair;
}

/**
 * Compute shanten (-1 = complete, 0 = tenpai) from tile counts.
 * Matches bots/mahjong-sichuan.js `shanten(c, fixed)` exactly on Sichuan hands.
 */
function shantenCounts(c, fixed, opts) {
  opts = opts || {};
  const honours = !!opts.honours;
  const wildcards = opts.wildcards || 0;
  const sevenPairs = opts.sevenPairs !== false;
  const thirteenOrphans = !!opts.thirteenOrphans;
  const len = honours ? 34 : 27;

  let totalNonWild = 0;
  for (let i = 0; i < len; i++) totalNonWild += c[i];

  const f = fixed > 4 ? 4 : fixed;
  let dpNp = [-1, -1, -1, -1, -1];
  let dpWp = [-1, -1, -1, -1, -1];
  dpNp[f] = 0;

  let res = combineComp(dpNp, dpWp, getSuitData(c, 0));
  res = combineComp(res.np, res.wp, getSuitData(c, 9));
  res = combineComp(res.np, res.wp, getSuitData(c, 18));
  if (honours) {
    res = combineComp(res.np, res.wp, solveHonours(c));
  }

  let best = 8 - 2 * f;
  for (let m = f; m <= 4; m++) {
    if (res.np[m] >= 0) {
      const s = wildcards > 0
        ? shantenWithWildcards(m, res.np[m], 0, totalNonWild, f, wildcards)
        : 8 - 2 * m - Math.min(res.np[m], 4 - m);
      if (s < best) best = s;
    }
    if (res.wp[m] >= 0) {
      const s = wildcards > 0
        ? shantenWithWildcards(m, res.wp[m], 1, totalNonWild, f, wildcards)
        : 8 - 2 * m - Math.min(res.wp[m], 4 - m) - 1;
      if (s < best) best = s;
    }
  }

  if (sevenPairs && fixed === 0) {
    if (wildcards === 0) {
      let pairs = 0, kinds = 0;
      for (let i = 0; i < len; i++) {
        if (c[i] >= 1) kinds++;
        if (c[i] >= 2) pairs++;
      }
      const q = 6 - pairs + Math.max(0, 7 - kinds);
      if (q < best) best = q;
    } else {
      let pairs = 0, singles = 0;
      for (let i = 0; i < len; i++) {
        pairs += (c[i] >> 1);
        if (c[i] & 1) singles++;
      }
      const usedSingles = Math.min(wildcards, singles);
      const remWild = wildcards - usedSingles;
      const formed = pairs + usedSingles + (remWild >> 1);
      const q = 6 - formed;
      if (q < best) best = q;
    }
  }

  if (thirteenOrphans && honours && fixed === 0 && wildcards === 0) {
    let kinds = 0, hasPair = 0;
    for (let k = 0; k < TERMINAL_INDICES34.length; k++) {
      const cnt = c[TERMINAL_INDICES34[k]];
      if (cnt >= 1) {
        kinds++;
        if (cnt >= 2) hasPair = 1;
      }
    }
    const s13 = 13 - kinds - hasPair;
    if (s13 < best) best = s13;
  }

  return best;
}

function handToCounts(hand, opts) {
  opts = opts || {};
  const honours = !!opts.honours;
  const skipSuit = opts.skipSuit || null;
  const wc = opts.wildcard || null;
  const len = honours ? 34 : 27;
  const c = new Array(len).fill(0);
  let wildcards = 0;
  for (let i = 0; i < hand.length; i++) {
    const t = hand[i];
    if (!t || !t.k) continue;
    if (skipSuit && t.k === skipSuit) continue;
    if (wc && t.k === wc.k && t.n === wc.n) {
      wildcards++;
      continue;
    }
    const idx = idxOfTile(t, honours);
    if (idx >= 0) c[idx]++;
  }
  return { c, wildcards };
}

function shantenHand(hand, melds, opts) {
  const { c, wildcards } = handToCounts(hand, opts);
  const fixed = melds ? melds.length : 0;
  return shantenCounts(c, fixed, {
    honours: !!(opts && opts.honours),
    wildcards,
    sevenPairs: opts ? opts.sevenPairs !== false : true,
    thirteenOrphans: !!(opts && opts.thirteenOrphans),
  });
}

// Count copies of each tile visible in discards + exposed melds (excluding own hand and hidden kongs).
function countVisible(state, playerIndex, honours) {
  const len = honours ? 34 : 27;
  const vis = new Array(len).fill(0);
  const discards = (state && state.discards) || [];
  for (let p = 0; p < discards.length; p++) {
    const pile = discards[p];
    if (!Array.isArray(pile)) continue;
    for (let i = 0; i < pile.length; i++) {
      const idx = idxOfTile(pile[i], honours);
      if (idx >= 0) vis[idx]++;
    }
  }
  const melds = (state && state.melds) || [];
  for (let p = 0; p < melds.length; p++) {
    const ms = melds[p];
    if (!Array.isArray(ms)) continue;
    for (let m = 0; m < ms.length; m++) {
      const mm = ms[m];
      if (!mm) continue;
      // Never peek at another seat's concealed kong
      const isHiddenKong = p !== playerIndex && mm.type === 'kong' &&
        (mm.concealed || !mm.tiles || mm.tiles.length === 0);
      if (isHiddenKong) continue;
      if (Array.isArray(mm.tiles) && mm.tiles.length >= 3) {
        for (let k = 0; k < mm.tiles.length; k++) {
          const idx = idxOfTile(mm.tiles[k], honours);
          if (idx >= 0) vis[idx]++;
        }
      } else if (mm.tile) {
        const idx = idxOfTile(mm.tile, honours);
        if (idx >= 0) vis[idx] += mm.type === 'kong' ? 4 : 3;
      }
    }
  }
  return vis;
}

function isNearInCounts(c, j, honours) {
  if (c[j] > 0) return true;
  if (j >= 27) return false;
  const pos = j % 9;
  if (pos > 0 && c[j - 1] > 0) return true;
  if (pos < 8 && c[j + 1] > 0) return true;
  if (pos > 1 && c[j - 2] > 0) return true;
  if (pos < 7 && c[j + 2] > 0) return true;
  return false;
}

function evalUkeire(c, vis, fixed, opts) {
  opts = opts || {};
  const honours = !!opts.honours;
  const len = honours ? 34 : 27;
  const skipSuitIdx = opts.voidSuitIdx !== undefined ? opts.voidSuitIdx : -1;
  const wildIdx = opts.wildIdx !== undefined ? opts.wildIdx : -1;
  const wildcards = opts.wildcards || 0;
  const s0 = shantenCounts(c, fixed, opts);
  const fullScan = s0 <= 0 || opts.sevenPairs || opts.thirteenOrphans;

  let total = 0;
  const useful = [];

  for (let j = 0; j < len; j++) {
    if (j === opts.skipIdx) continue;
    if (j < 27 && ((j / 9) | 0) === skipSuitIdx) continue;
    if (j === wildIdx) {
      const availW = 4 - wildcards - vis[j];
      if (availW <= 0) continue;
      const sNext = shantenCounts(c, fixed, Object.assign({}, opts, { wildcards: wildcards + 1 }));
      if (sNext < s0) {
        total += availW;
        useful.push({ idx: j, avail: availW, isWild: true });
      }
      continue;
    }
    if (!fullScan && !isNearInCounts(c, j, honours)) continue;
    const avail = 4 - c[j] - vis[j];
    if (avail <= 0) continue;
    c[j]++;
    const sNext = shantenCounts(c, fixed, opts);
    c[j]--;
    if (sNext < s0) {
      total += avail;
      useful.push({ idx: j, avail, isWild: false });
    }
  }
  return { shanten: s0, ukeire: total, useful };
}

// Look one step further for s0 >= 1: weighted sum of best next-step ukeire over useful draws.
function evalLookahead2(c, vis, fixed, opts, baseEval) {
  const s0 = baseEval.shanten;
  if (s0 <= 0 || baseEval.useful.length === 0) return 0;
  const honours = !!opts.honours;
  const len = honours ? 34 : 27;
  const skipSuitIdx = opts.voidSuitIdx !== undefined ? opts.voidSuitIdx : -1;
  const wildIdx = opts.wildIdx !== undefined ? opts.wildIdx : -1;
  const baseWild = opts.wildcards || 0;

  let weightedSum = 0;
  const maxDraws = Math.min(baseEval.useful.length, 12);
  for (let u = 0; u < maxDraws; u++) {
    const draw = baseEval.useful[u];
    const j = draw.idx;
    if (draw.isWild) {
      // Drawing a wildcard: keep the wildcard and discard the best non-wild tile
      const nextOpts = Object.assign({}, opts, { wildcards: baseWild + 1 });
      let bestU2 = 0;
      for (let k = 0; k < len; k++) {
        if (c[k] <= 0) continue;
        c[k]--;
        const sAfter = shantenCounts(c, fixed, nextOpts);
        if (sAfter === s0 - 1) {
          vis[k]++;
          const ev2 = evalUkeire(c, vis, fixed, Object.assign({}, nextOpts, { skipIdx: k }));
          vis[k]--;
          if (ev2.ukeire > bestU2) bestU2 = ev2.ukeire;
        }
        c[k]++;
      }
      weightedSum += draw.avail * bestU2;
    } else {
      c[j]++;
      let bestU2 = 0;
      for (let k = 0; k < len; k++) {
        if (k === j || c[k] <= 0) continue;
        if (k < 27 && ((k / 9) | 0) === skipSuitIdx) continue;
        c[k]--;
        const sAfter = shantenCounts(c, fixed, opts);
        if (sAfter === s0 - 1) {
          vis[k]++;
          const ev2 = evalUkeire(c, vis, fixed, Object.assign({}, opts, { skipIdx: k }));
          vis[k]--;
          if (ev2.ukeire > bestU2) bestU2 = ev2.ukeire;
        }
        c[k]++;
      }
      c[j]--;
      weightedSum += draw.avail * bestU2;
    }
  }
  return weightedSum / Math.max(1, baseEval.ukeire);
}

// Estimate expected fan potential from the game's fan table.
function expectedFanScore(c, wildcards, melds, cfg, opts) {
  opts = opts || {};
  const F = (cfg && cfg.fan) || {};
  const honours = !!(cfg && cfg.honours);
  const fixed = melds ? melds.length : 0;

  // Exposed meld suit profile
  const meldSuitCounts = [0, 0, 0];
  let meldHonours = 0;
  let meldHasChow = false;
  let meldHasTerm = false;
  let gangFan = 0;

  if (melds) {
    for (let i = 0; i < melds.length; i++) {
      const m = melds[i];
      if (!m) continue;
      if (m.type === 'chow') meldHasChow = true;
      if (m.type === 'kong') gangFan += m.from !== undefined ? 3 : 2;
      const sample = m.tile || (m.tiles && m.tiles[0]);
      if (sample) {
        const si = SUIT_INDEX[sample.k];
        if (si !== undefined) meldSuitCounts[si]++;
        else meldHonours++;
        if (sample.k === 'feng' || sample.k === 'jian' || sample.n === 1 || sample.n === 9) {
          meldHasTerm = true;
        }
      }
      if (m.tiles) {
        for (let t = 0; t < m.tiles.length; t++) {
          const mt = m.tiles[t];
          if (mt.k === 'feng' || mt.k === 'jian' || mt.n === 1 || mt.n === 9) meldHasTerm = true;
        }
      }
    }
  }

  const handSuitCounts = [0, 0, 0];
  let handHonours = 0;
  let handTerms = 0;
  let pairs = 0;
  let trips = 0;
  let quads = 0;
  const len = honours ? 34 : 27;

  for (let i = 0; i < len; i++) {
    const cnt = c[i];
    if (cnt === 0) continue;
    if (i < 27) {
      const si = (i / 9) | 0;
      const num = (i % 9) + 1;
      handSuitCounts[si] += cnt;
      if (num === 1 || num === 9) handTerms += cnt;
    } else {
      handHonours += cnt;
      handTerms += cnt;
    }
    if (cnt === 2) pairs++;
    else if (cnt === 3) trips++;
    else if (cnt >= 4) { trips++; quads++; }
  }

  const totalTiles = handSuitCounts[0] + handSuitCounts[1] + handSuitCounts[2] + handHonours + wildcards;
  let fan = 0;

  // 1. 清一色 / 混一色（互斥）
  let flushFan = 0;
  const qys = F.qingyise || 0;
  if (qys > 0 && meldHonours === 0) {
    for (let s = 0; s < 3; s++) {
      if (meldSuitCounts[0] + meldSuitCounts[1] + meldSuitCounts[2] !== meldSuitCounts[s]) continue;
      const off = totalTiles - wildcards - handSuitCounts[s];
      if (off === 0) flushFan = Math.max(flushFan, qys);
      else if (off === 1) flushFan = Math.max(flushFan, qys * 0.45);
      else if (off === 2 && handSuitCounts[s] + wildcards >= 6) flushFan = Math.max(flushFan, qys * 0.18);
      else if (off === 3 && handSuitCounts[s] + wildcards >= 7) flushFan = Math.max(flushFan, qys * 0.06);
    }
  }

  // 2. 混一色
  const hys = F.hunyise || 0;
  if (honours && hys > 0) {
    for (let s = 0; s < 3; s++) {
      const otherMeldSuit = meldSuitCounts[0] + meldSuitCounts[1] + meldSuitCounts[2] - meldSuitCounts[s];
      if (otherMeldSuit > 0) continue;
      const off = (handSuitCounts[0] + handSuitCounts[1] + handSuitCounts[2]) - handSuitCounts[s];
      if (meldHonours + handHonours > 0) {
        if (off === 0) flushFan = Math.max(flushFan, hys);
        else if (off === 1) flushFan = Math.max(flushFan, hys * 0.4);
        else if (off === 2 && handSuitCounts[s] + handHonours + wildcards >= 8) flushFan = Math.max(flushFan, hys * 0.14);
      }
    }
  }
  fan += flushFan;

  // 3. 七对（可与清一色等叠加）
  const qd = F.qidui || 0;
  if (qd > 0 && fixed === 0) {
    const pEff = pairs + trips + wildcards;
    if (pEff >= 6) fan += qd * 0.85;
    else if (pEff === 5) fan += qd * 0.42;
    else if (pEff === 4) fan += qd * 0.14;
  }

  // 4. 对对和
  const dd = F.duidui || 0;
  if (dd > 0 && !meldHasChow) {
    const needPungs = 4 - fixed - trips;
    const availPairs = pairs + wildcards;
    if (needPungs <= 0) fan += dd;
    else if (availPairs >= needPungs + 1) fan += dd * 0.55;
    else if (availPairs >= needPungs && fixed >= 1) fan += dd * 0.25;
  }

  // 5. 断幺
  const dy = F.duanyao || 0;
  if (dy > 0 && !meldHasTerm) {
    if (handTerms === 0) fan += dy;
    else if (handTerms === 1) fan += dy * 0.35;
  }

  // 6. 大三元 / 大四喜 (Cantonese)
  if (honours) {
    const dsy = F.dasanyuan || 0;
    if (dsy > 0) {
      let jianReady = 0;
      for (let j = 31; j <= 33; j++) if (c[j] >= 2) jianReady++;
      if (melds) for (const m of melds) {
        const s = m.tile || (m.tiles && m.tiles[0]);
        if (s && s.k === 'jian') jianReady++;
      }
      if (jianReady >= 3) fan += dsy * 0.45;
      else if (jianReady === 2) fan += dsy * 0.1;
    }
    const dsx = F.dasixi || 0;
    if (dsx > 0) {
      let fengReady = 0;
      for (let f = 27; f <= 30; f++) if (c[f] >= 2) fengReady++;
      if (melds) for (const m of melds) {
        const s = m.tile || (m.tiles && m.tiles[0]);
        if (s && s.k === 'feng') fengReady++;
      }
      if (fengReady >= 4) fan += dsx * 0.45;
      else if (fengReady === 3) fan += dsx * 0.12;
    }
  }

  // 7. Sichuan 根 & 杠, Cantonese 百搭
  if (opts.countGen) fan += quads;
  if (opts.includeGangFan) fan += gangFan;
  if (wildcards > 0 && F.wildcard) fan += F.wildcard * 0.7;

  return Math.max(fan, 0.8);
}

// Estimate danger of discarding `tile` to active opponents.
function estimateDanger(state, playerIndex, tile, vis, cOwn, cfg) {
  const honours = !!(cfg && cfg.honours);
  const idx = idxOfTile(tile, honours);
  if (idx < 0) return 0;

  const rem = Math.max(0, 4 - (cOwn[idx] || 0) - (vis[idx] || 0));
  const visOthers = vis[idx] || 0;
  const hands = state.hands || [];
  const nPlayers = state._playerCount || hands.length;
  const winners = state.winners || [];
  const discards = state.discards || [];
  const melds = state.melds || [];
  const voidSuits = state.voidSuit || [];

  const totalDeck = honours ? 136 : 108;
  const deckLeft = Array.isArray(state.deck) ? state.deck.length
    : (typeof state.deckCount === 'number' ? state.deckCount
    : (Array.isArray(state.wall) ? state.wall.length
    : (typeof state.wall === 'number' ? state.wall : 40)));
  const startDeck = Math.max(1, totalDeck - 13 * nPlayers);
  const progress = Math.max(0, Math.min(1, 1 - deckLeft / startDeck));

  // Base intrinsic danger by tile rank/type
  let baseRisk = 1.0;
  if (idx >= 27) {
    // Honours can only be hit by pair or pung wait
    baseRisk = rem === 0 ? 0 : (visOthers >= 3 ? 0 : visOthers === 2 ? 0.35 : 0.75);
  } else {
    const n = tile.n;
    if (n >= 4 && n <= 6) baseRisk = 1.35;
    else if (n === 3 || n === 7) baseRisk = 1.15;
    else if (n === 2 || n === 8) baseRisk = 0.95;
    else baseRisk = 0.72; // 1, 9
    if (rem === 0) baseRisk *= 0.25;
    else if (visOthers >= 3) baseRisk *= 0.22;
    else if (visOthers === 2) baseRisk *= 0.55;
  }

  let totalDanger = 0;
  let maxReadyProb = 0;

  for (let o = 0; o < nPlayers; o++) {
    if (o === playerIndex || winners.includes(o)) continue;
    // Sichuan void suit: opponent cannot win on their void suit
    if (voidSuits[o] && voidSuits[o] === tile.k) continue;

    const oDisc = discards[o] || [];
    const oMelds = melds[o] || [];
    const mLen = oMelds.length;

    // Ready probability grows with lateness and exposed melds
    let readyProb = Math.max(0, (progress - 0.25) / 0.75) * 0.55 + mLen * 0.16;
    if (oDisc.length >= 8) readyProb += 0.15;
    if (mLen >= 3) readyProb += 0.25;
    readyProb = Math.min(0.95, readyProb);
    if (readyProb > maxReadyProb) maxReadyProb = readyProb;

    let oppThreat = baseRisk;

    // Own discards: genbutsu (same tile discarded) and suji (n±3 discarded)
    let discardedSame = false;
    let sujiLow = false;
    let sujiHigh = false;
    let sameSuitDiscards = 0;
    for (let i = 0; i < oDisc.length; i++) {
      const d = oDisc[i];
      if (!d || d.k !== tile.k) continue;
      sameSuitDiscards++;
      if (d.n === tile.n) discardedSame = true;
      if (idx < 27) {
        if (d.n === tile.n - 3) sujiLow = true;
        if (d.n === tile.n + 3) sujiHigh = true;
      }
    }

    if (discardedSame) {
      oppThreat *= 0.12;
    } else if (idx < 27) {
      const n = tile.n;
      const isFullSuji = (n <= 3 && sujiHigh) || (n >= 7 && sujiLow) || (sujiLow && sujiHigh);
      const isHalfSuji = sujiLow || sujiHigh;
      if (isFullSuji) oppThreat *= 0.45;
      else if (isHalfSuji) oppThreat *= 0.72;
    }

    // Flush / half-flush suspicion: opponent has melds in `tile.k` and discarded none/few of `tile.k`
    if (oMelds.length > 0 || oDisc.length >= 5) {
      let meldInSuit = 0;
      let meldOtherSuit = 0;
      for (let m = 0; m < oMelds.length; m++) {
        const mm = oMelds[m];
        if (!mm || (mm.type === 'kong' && (mm.concealed || !mm.tiles || mm.tiles.length === 0))) continue;
        const ms = mm.tile || (mm.tiles && mm.tiles[0]);
        if (!ms) continue;
        if (ms.k === tile.k) meldInSuit++;
        else if (ms.k !== 'feng' && ms.k !== 'jian') meldOtherSuit++;
      }
      if (meldInSuit >= 1 && meldOtherSuit === 0 && sameSuitDiscards === 0) {
        oppThreat *= 1.65;
      } else if (oDisc.length >= 6 && sameSuitDiscards === 0 && idx < 27) {
        oppThreat *= 1.3;
      }
    }

    // All-pungs suspicion: opponent has >=2 pungs/kongs (no chows) and tile still has unseen copies
    let pungs = 0, chows = 0;
    for (let m = 0; m < oMelds.length; m++) {
      if (oMelds[m].type === 'chow') chows++;
      else pungs++;
    }
    if (pungs >= 2 && chows === 0 && rem >= 2) {
      oppThreat *= 1.25;
    }

    totalDanger += readyProb * oppThreat;
  }

  return { danger: totalDanger, maxReadyProb, progress };
}

module.exports = {
  SUITS3,
  SUIT_INDEX,
  idxOfTile,
  tileOfIdx,
  shantenCounts,
  shantenHand,
  handToCounts,
  countVisible,
  evalUkeire,
  evalLookahead2,
  expectedFanScore,
  estimateDanger,
};
