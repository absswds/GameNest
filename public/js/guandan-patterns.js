// public/js/guandan-patterns.js
// 掼蛋 (Guandan) card patterns, deck, ranking and wild card resolution.
// Shared by Node (games/guandan.js, bots/guandan.js, tests) and the browser (renderers/guandan.js).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GuandanPatterns = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var LEVELS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var SUITS = ['s', 'h', 'c', 'd'];
  var SUIT_ORDER = { d: 0, c: 1, h: 2, s: 3 };
  var SUIT_SORT_ORDER = { s: 0, h: 1, c: 2, d: 3 };
  var SEQ_RING = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var RETURN_ALLOWED = { '2': 1, '3': 1, '4': 1, '5': 1, '6': 1, '7': 1, '8': 1, '9': 1, '10': 1 };
  var NON_BOMB_STRENGTH = { single: 1, pair: 2, triple: 3, fullhouse: 4, straight: 5, pairs3: 6, triples2: 7 };
  var TYPE_ALIASES = {
    straight_flush: 'straightFlush',
    joker_bomb: 'jokerBomb',
    full_house: 'fullhouse',
    three_pairs: 'pairs3',
    two_triples: 'triples2',
  };

  function isWild(card, levelRank) {
    return !!(card && card.suit === 'h' && card.rank === (levelRank || '2'));
  }

  function isNaturalReturnAllowed(card) {
    return !!(card && RETURN_ALLOWED[card.rank]);
  }

  // Rank order for singles / pairs / triples / full house / bombs:
  // 0..11 (standard ranks excluding levelRank), 12 = levelRank, 13 = SJ, 14 = BJ.
  function rankVal(rank, levelRank) {
    if (rank === 'SJ') return 13;
    if (rank === 'BJ') return 14;
    var lv = levelRank || '2';
    if (rank === lv) return 12;
    var idx = LEVELS.indexOf(rank);
    if (idx < 0) return -1;
    var lvIdx = LEVELS.indexOf(lv);
    if (lvIdx >= 0 && idx > lvIdx) return idx - 1;
    return idx;
  }

  function cardKey(c, levelRank, bySuit) {
    var rv = rankVal(c.rank, levelRank);
    if (bySuit) {
      var isJoker = c.rank === 'SJ' || c.rank === 'BJ';
      var so = isJoker ? 4 : (SUIT_SORT_ORDER[c.suit] != null ? SUIT_SORT_ORDER[c.suit] : 4);
      return so * 200 + rv * 4 + (isWild(c, levelRank) ? 1 : 0);
    }
    var su = SUIT_ORDER[c.suit] != null ? SUIT_ORDER[c.suit] : 4;
    return rv * 10 + su * 2 + (isWild(c, levelRank) ? 1 : 0);
  }

  function sortCards(cards, levelRank, bySuit) {
    cards.sort(function (a, b) {
      var d = cardKey(a, levelRank, bySuit) - cardKey(b, levelRank, bySuit);
      if (d !== 0) return d;
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });
    return cards;
  }

  // 108 cards: two standard 52-card decks + 4 jokers.
  function createDeck() {
    var deck = [];
    for (var d = 1; d <= 2; d++) {
      for (var r = 0; r < LEVELS.length; r++) {
        for (var s = 0; s < SUITS.length; s++) {
          deck.push({ rank: LEVELS[r], suit: SUITS[s], id: LEVELS[r] + SUITS[s] + '-' + d });
        }
      }
      deck.push({ rank: 'SJ', suit: '', id: 'SJ-' + d });
      deck.push({ rank: 'BJ', suit: '', id: 'BJ-' + d });
    }
    return deck;
  }

  function mk(type, rank, rankStr, size, bombTier, suit) {
    var obj = { type: type, rank: rank, rankStr: rankStr, size: size, bombTier: bombTier || 0 };
    if (suit) obj.suit = suit;
    return obj;
  }

  function bombTierForSize(n) {
    // 4-card (4) < 5-card (5) < straightFlush (6) < 6-card (7) < 7-card (8) < 8-card (9) < 9-card (10) < 10-card (11) < jokerBomb (12)
    return n <= 5 ? n : n + 1;
  }

  // Enumerate all valid pattern interpretations for a set of cards under `levelRank`.
  function detectAll(cards, levelRank) {
    if (!Array.isArray(cards) || cards.length === 0) return [];
    var lv = levelRank || '2';
    var n = cards.length;
    if (n > 10) return [];

    var wilds = [];
    var normals = [];
    var i, r;
    for (i = 0; i < n; i++) {
      var c = cards[i];
      if (!c || rankVal(c.rank, lv) < 0) return [];
      if (isWild(c, lv)) wilds.push(c);
      else normals.push(c);
    }
    var w = wilds.length;
    var hasJoker = false;
    var normCnt = {};
    for (i = 0; i < normals.length; i++) {
      r = normals[i].rank;
      if (r === 'SJ' || r === 'BJ') hasJoker = true;
      normCnt[r] = (normCnt[r] || 0) + 1;
    }

    var res = [];
    var seen = {};
    function push(p) {
      var key = p.type + ':' + p.rank + ':' + p.size;
      if (!seen[key]) { seen[key] = true; res.push(p); }
    }

    // Check if all normal cards have the exact same rank
    function singleNormalRank() {
      if (normals.length === 0) return null;
      var first = normals[0].rank;
      for (var k = 1; k < normals.length; k++) if (normals[k].rank !== first) return false;
      return first;
    }

    if (n === 1) {
      if (w === 0) {
        push(mk('single', rankVal(normals[0].rank, lv), normals[0].rank, 1, 0));
      } else {
        for (i = 0; i < LEVELS.length; i++) {
          r = LEVELS[i];
          push(mk('single', rankVal(r, lv), r, 1, 0));
        }
      }
      return res;
    }

    if (n === 2) {
      if (hasJoker) {
        if (w === 0 && normals[0].rank === normals[1].rank) {
          push(mk('pair', rankVal(normals[0].rank, lv), normals[0].rank, 2, 0));
        }
      } else if (normals.length === 0) {
        for (i = 0; i < LEVELS.length; i++) {
          r = LEVELS[i];
          push(mk('pair', rankVal(r, lv), r, 2, 0));
        }
      } else {
        var sr2 = singleNormalRank();
        if (sr2) push(mk('pair', rankVal(sr2, lv), sr2, 2, 0));
      }
      return res;
    }

    if (n === 3) {
      if (!hasJoker) {
        if (normals.length === 0) {
          for (i = 0; i < LEVELS.length; i++) {
            r = LEVELS[i];
            push(mk('triple', rankVal(r, lv), r, 3, 0));
          }
        } else {
          var sr3 = singleNormalRank();
          if (sr3) push(mk('triple', rankVal(sr3, lv), sr3, 3, 0));
        }
      }
      return res;
    }

    if (n === 4) {
      if (w === 0 && normCnt.SJ === 2 && normCnt.BJ === 2) {
        push(mk('jokerBomb', 14, 'BJ', 4, 12));
      }
      if (!hasJoker) {
        if (normals.length === 0) {
          for (i = 0; i < LEVELS.length; i++) {
            r = LEVELS[i];
            push(mk('bomb', rankVal(r, lv), r, 4, 4));
          }
        } else {
          var sr4 = singleNormalRank();
          if (sr4) push(mk('bomb', rankVal(sr4, lv), sr4, 4, 4));
        }
      }
      return res;
    }

    if (n === 5) {
      // 5-card bomb
      if (!hasJoker) {
        var sr5 = singleNormalRank();
        if (sr5) push(mk('bomb', rankVal(sr5, lv), sr5, 5, 5));
      }

      // Straight & Straight Flush (no jokers, 5 distinct consecutive ranks)
      if (!hasJoker) {
        var allUnique = true;
        var commonSuit = normals.length === 0 ? 'any' : normals[0].suit;
        for (i = 0; i < normals.length; i++) {
          if (normCnt[normals[i].rank] > 1) { allUnique = false; break; }
          if (normals[i].suit !== commonSuit) commonSuit = null;
        }
        if (allUnique) {
          for (var win = 0; win <= 9; win++) {
            var inWin = {};
            for (var k = 0; k < 5; k++) inWin[SEQ_RING[win + k]] = true;
            var okWin = true;
            for (i = 0; i < normals.length; i++) {
              if (!inWin[normals[i].rank]) { okWin = false; break; }
            }
            if (okWin) {
              var topR = SEQ_RING[win + 4];
              if (commonSuit) {
                push(mk('straightFlush', win, topR, 5, 6, commonSuit === 'any' ? 'h' : commonSuit));
              }
              if (w > 0 || !commonSuit) {
                push(mk('straight', win, topR, 5, 0));
              }
            }
          }
        }
      }

      // Full house (triple + pair)
      var pairPool = LEVELS.concat(['SJ', 'BJ']);
      for (var ti = 0; ti < LEVELS.length; ti++) {
        var tr = LEVELS[ti];
        for (var pi = 0; pi < pairPool.length; pi++) {
          var pr = pairPool[pi];
          if (pr === tr) continue;
          if (pr === 'SJ' || pr === 'BJ') {
            if (normCnt[pr] !== 2) continue;
            var okFHJ = true;
            for (var key in normCnt) {
              if (key !== pr && key !== tr) { okFHJ = false; break; }
            }
            if (okFHJ && (normCnt[tr] || 0) <= 3 && (normCnt[tr] || 0) + w === 3) {
              push(mk('fullhouse', rankVal(tr, lv), tr, 5, 0));
              break;
            }
          } else {
            var okFH = true;
            for (var key2 in normCnt) {
              if (key2 !== tr && key2 !== pr) { okFH = false; break; }
            }
            if (okFH && (normCnt[tr] || 0) <= 3 && (normCnt[pr] || 0) <= 2) {
              push(mk('fullhouse', rankVal(tr, lv), tr, 5, 0));
              break;
            }
          }
        }
      }
      return res;
    }

    if (n === 6) {
      if (!hasJoker) {
        var sr6 = singleNormalRank();
        if (sr6) push(mk('bomb', rankVal(sr6, lv), sr6, 6, 7));

        // 3 consecutive pairs
        for (var w3 = 0; w3 <= 11; w3++) {
          var inW3 = {};
          inW3[SEQ_RING[w3]] = 1;
          inW3[SEQ_RING[w3 + 1]] = 1;
          inW3[SEQ_RING[w3 + 2]] = 1;
          var okP3 = true;
          for (var rk in normCnt) {
            if (!inW3[rk] || normCnt[rk] > 2) { okP3 = false; break; }
          }
          if (okP3) push(mk('pairs3', w3, SEQ_RING[w3 + 2], 6, 0));
        }

        // 2 consecutive triples
        for (var w2 = 0; w2 <= 12; w2++) {
          var inW2 = {};
          inW2[SEQ_RING[w2]] = 1;
          inW2[SEQ_RING[w2 + 1]] = 1;
          var okT2 = true;
          for (var rk2 in normCnt) {
            if (!inW2[rk2] || normCnt[rk2] > 3) { okT2 = false; break; }
          }
          if (okT2) push(mk('triples2', w2, SEQ_RING[w2 + 1], 6, 0));
        }
      }
      return res;
    }

    // 7..10 card bomb
    if (!hasJoker) {
      var srN = singleNormalRank();
      if (srN) push(mk('bomb', rankVal(srN, lv), srN, n, bombTierForSize(n)));
    }
    return res;
  }

  function isBomb(play) {
    return !!(play && play.bombTier > 0);
  }

  function canBeat(play, table) {
    if (!play) return false;
    if (!table) return true;
    if (play.bombTier > 0) {
      if (table.bombTier > 0) {
        if (play.bombTier !== table.bombTier) return play.bombTier > table.bombTier;
        return play.rank > table.rank;
      }
      return true;
    }
    if (table.bombTier > 0) return false;
    if (play.type !== table.type || play.size !== table.size) return false;
    return play.rank > table.rank;
  }

  function compareStrengthAsc(a, b) {
    if (a.bombTier !== b.bombTier) return a.bombTier - b.bombTier;
    var sa = NON_BOMB_STRENGTH[a.type] || 0;
    var sb = NON_BOMB_STRENGTH[b.type] || 0;
    if (sa !== sb) return sa - sb;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.size - b.size;
  }

  // Pick the legal interpretation of `cards`.
  // If `as` ({ type, rank }) is given, match it; otherwise when leading pick strongest,
  // when following pick the lowest legal interpretation that beats `table`.
  function resolvePlay(cards, levelRank, table, as) {
    var all = detectAll(cards, levelRank);
    var legal = table ? all.filter(function (p) { return canBeat(p, table); }) : all;
    if (!legal.length) return null;

    if (as && typeof as === 'object') {
      var wantType = TYPE_ALIASES[as.type] || as.type;
      var matched = legal.filter(function (p) {
        if (wantType && p.type !== wantType) return false;
        if (as.rank !== undefined && as.rank !== null) {
          if (p.rank !== as.rank && p.rankStr !== String(as.rank)) return false;
        }
        if (as.size !== undefined && as.size !== null && p.size !== as.size) return false;
        return true;
      });
      return matched.length ? matched[0] : null;
    }

    legal.sort(compareStrengthAsc);
    return table ? legal[0] : legal[legal.length - 1];
  }

  function detect(cards, levelRank, table, as) {
    return resolvePlay(cards, levelRank, table || null, as || null);
  }

  // Fast enumeration of legal plays from `hand` (sorted or unsorted) under `levelRank`.
  // If `table` is provided, only plays that beat `table` are returned.
  // Returns [{ cards: [...], play: {...} }] sorted weakest-first.
  function enumerate(hand, levelRank, table) {
    if (!Array.isArray(hand) || hand.length === 0) return [];
    var lv = levelRank || '2';
    var clean = hand.filter(function (c) { return !!c && rankVal(c.rank, lv) >= 0; });
    if (clean.length === 0) return [];

    var sorted = sortCards(clean.slice(), lv, false);
    var wilds = [];
    var byRank = {};
    var bySuitRank = {};
    var i, r, s;
    for (i = 0; i < sorted.length; i++) {
      var c = sorted[i];
      if (isWild(c, lv)) {
        wilds.push(c);
      } else {
        if (!byRank[c.rank]) byRank[c.rank] = [];
        byRank[c.rank].push(c);
        if (c.suit) {
          if (!bySuitRank[c.suit]) bySuitRank[c.suit] = {};
          if (!bySuitRank[c.suit][c.rank]) bySuitRank[c.suit][c.rank] = [];
          bySuitRank[c.suit][c.rank].push(c);
        }
      }
    }

    var plays = [];
    var seen = {};
    function addPlay(cards, explicitPlay) {
      var p = resolvePlay(cards, lv, table || null, explicitPlay || null);
      if (!p) return;
      var ids = cards.map(function (x) { return x.id; }).sort().join(',');
      var key = ids + '|' + p.type + ':' + p.rank;
      if (seen[key]) return;
      seen[key] = true;
      plays.push({ cards: cards, play: p });
    }

    var allRanks = LEVELS.concat(['SJ', 'BJ']);
    var wLen = wilds.length;

    // 1. Singles
    if (!table || table.type === 'single') {
      for (i = 0; i < allRanks.length; i++) {
        r = allRanks[i];
        if (byRank[r] && byRank[r].length >= 1) {
          addPlay([byRank[r][0]]);
        }
      }
      if (wLen >= 1) {
        addPlay([wilds[0]], mk('single', 12, lv, 1, 0));
      }
    }

    // 2. Pairs
    if (!table || table.type === 'pair') {
      for (i = 0; i < allRanks.length; i++) {
        r = allRanks[i];
        var g2 = byRank[r] || [];
        if (g2.length >= 2) {
          addPlay([g2[0], g2[1]]);
        } else if (g2.length === 1 && wLen >= 1 && r !== 'SJ' && r !== 'BJ') {
          addPlay([g2[0], wilds[0]], mk('pair', rankVal(r, lv), r, 2, 0));
        }
      }
      if (wLen >= 2) {
        addPlay([wilds[0], wilds[1]], mk('pair', 12, lv, 2, 0));
      }
    }

    // 3. Triples
    if (!table || table.type === 'triple') {
      for (i = 0; i < LEVELS.length; i++) {
        r = LEVELS[i];
        var g3 = byRank[r] || [];
        if (g3.length >= 3) {
          addPlay([g3[0], g3[1], g3[2]]);
        } else if (g3.length > 0 && g3.length + wLen >= 3) {
          var need3 = 3 - g3.length;
          addPlay(g3.concat(wilds.slice(0, need3)), mk('triple', rankVal(r, lv), r, 3, 0));
        }
      }
    }

    // 4. Full houses (triple + pair)
    if (!table || table.type === 'fullhouse') {
      for (var ti = 0; ti < LEVELS.length; ti++) {
        var tr = LEVELS[ti];
        var gt = byRank[tr] || [];
        if (gt.length === 0 && wLen < 3) continue;
        var needT = Math.max(0, 3 - gt.length);
        if (needT > wLen) continue;
        var triCards = gt.slice(0, 3).concat(wilds.slice(0, needT));
        var remW = wLen - needT;
        for (var pi = 0; pi < allRanks.length; pi++) {
          var pr = allRanks[pi];
          if (pr === tr) continue;
          var gp = byRank[pr] || [];
          if (pr === 'SJ' || pr === 'BJ') {
            if (gp.length === 2) {
              addPlay(triCards.concat(gp), mk('fullhouse', rankVal(tr, lv), tr, 5, 0));
            }
          } else {
            if (gp.length >= 2) {
              addPlay(triCards.concat([gp[0], gp[1]]), mk('fullhouse', rankVal(tr, lv), tr, 5, 0));
            } else if (gp.length === 1 && remW >= 1) {
              addPlay(triCards.concat([gp[0], wilds[needT]]), mk('fullhouse', rankVal(tr, lv), tr, 5, 0));
            }
          }
        }
      }
    }

    // 5. Straights (5 consecutive ranks)
    if (!table || table.type === 'straight') {
      for (var w5 = 0; w5 <= 9; w5++) {
        var stCards = [];
        var wUsed = 0;
        var okS = true;
        for (var k5 = 0; k5 < 5; k5++) {
          var rk5 = SEQ_RING[w5 + k5];
          var g5 = byRank[rk5];
          if (g5 && g5.length >= 1) stCards.push(g5[0]);
          else if (wUsed < wLen) stCards.push(wilds[wUsed++]);
          else { okS = false; break; }
        }
        if (okS) addPlay(stCards, mk('straight', w5, SEQ_RING[w5 + 4], 5, 0));
      }
    }

    // 6. Three consecutive pairs
    if (!table || table.type === 'pairs3') {
      for (var w3 = 0; w3 <= 11; w3++) {
        var p3Cards = [];
        var w3Used = 0;
        var ok3 = true;
        for (var k3 = 0; k3 < 3; k3++) {
          var rk3 = SEQ_RING[w3 + k3];
          var g3p = byRank[rk3] || [];
          var take = Math.min(2, g3p.length);
          for (var m3 = 0; m3 < take; m3++) p3Cards.push(g3p[m3]);
          var miss3 = 2 - take;
          if (w3Used + miss3 > wLen) { ok3 = false; break; }
          while (miss3-- > 0) p3Cards.push(wilds[w3Used++]);
        }
        if (ok3) addPlay(p3Cards, mk('pairs3', w3, SEQ_RING[w3 + 2], 6, 0));
      }
    }

    // 7. Two consecutive triples
    if (!table || table.type === 'triples2') {
      for (var w2 = 0; w2 <= 12; w2++) {
        var t2Cards = [];
        var w2Used = 0;
        var ok2 = true;
        for (var k2 = 0; k2 < 2; k2++) {
          var rk2 = SEQ_RING[w2 + k2];
          var g2t = byRank[rk2] || [];
          var take2 = Math.min(3, g2t.length);
          for (var m2 = 0; m2 < take2; m2++) t2Cards.push(g2t[m2]);
          var miss2 = 3 - take2;
          if (w2Used + miss2 > wLen) { ok2 = false; break; }
          while (miss2-- > 0) t2Cards.push(wilds[w2Used++]);
        }
        if (ok2) addPlay(t2Cards, mk('triples2', w2, SEQ_RING[w2 + 1], 6, 0));
      }
    }

    // 8. Bombs (4..10 of a rank, straight flushes, joker bomb)
    for (i = 0; i < LEVELS.length; i++) {
      r = LEVELS[i];
      var gb = byRank[r] || [];
      if (gb.length === 0) continue;
      var maxB = Math.min(10, gb.length + wLen);
      for (var sz = 4; sz <= maxB; sz++) {
        var useN = Math.min(sz, gb.length);
        var useW = sz - useN;
        if (useW > wLen) continue;
        addPlay(gb.slice(0, useN).concat(wilds.slice(0, useW)), mk('bomb', rankVal(r, lv), r, sz, bombTierForSize(sz)));
      }
    }

    // Straight flushes
    for (s = 0; s < SUITS.length; s++) {
      var suit = SUITS[s];
      var mapS = bySuitRank[suit];
      if (!mapS) continue;
      for (var wsf = 0; wsf <= 9; wsf++) {
        var sfCards = [];
        var wsfUsed = 0;
        var okSF = true;
        for (var ksf = 0; ksf < 5; ksf++) {
          var rksf = SEQ_RING[wsf + ksf];
          var gsf = mapS[rksf];
          if (gsf && gsf.length >= 1) sfCards.push(gsf[0]);
          else if (wsfUsed < wLen) sfCards.push(wilds[wsfUsed++]);
          else { okSF = false; break; }
        }
        if (okSF && sfCards.length - wsfUsed >= 3) {
          addPlay(sfCards, mk('straightFlush', wsf, SEQ_RING[wsf + 4], 5, 6, suit));
        }
      }
    }

    // Joker bomb
    if (byRank.SJ && byRank.SJ.length === 2 && byRank.BJ && byRank.BJ.length === 2) {
      addPlay([byRank.SJ[0], byRank.SJ[1], byRank.BJ[0], byRank.BJ[1]], mk('jokerBomb', 14, 'BJ', 4, 12));
    }

    plays.sort(function (a, b) {
      return compareStrengthAsc(a.play, b.play);
    });
    return plays;
  }

  return {
    LEVELS: LEVELS,
    SUITS: SUITS,
    SEQ_RING: SEQ_RING,
    isWild: isWild,
    isNaturalReturnAllowed: isNaturalReturnAllowed,
    rankVal: rankVal,
    cardKey: cardKey,
    sortCards: sortCards,
    createDeck: createDeck,
    detectAll: detectAll,
    resolvePlay: resolvePlay,
    detect: detect,
    isBomb: isBomb,
    canBeat: canBeat,
    compareStrengthAsc: compareStrengthAsc,
    enumerate: enumerate,
  };
});
