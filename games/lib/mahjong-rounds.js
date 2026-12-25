'use strict';
// Several rounds of mahjong in a row, the same for Sichuan and Cantonese: who deals, the running
// score, and the settlement of a finished round. install(module) adds the hooks server.js calls.

// Mahjong: resolve a winner index to a fan total. Cantonese stores the resolved fan
// (incl. buy-tile bonus) on state.winInfo; Sichuan computes it via calculateScore.
function fanOf(state, winnerIndex, gameMod) {
  // 粤麻（含走川麻入口的 cantonese 变体）：直接用 handleMove 里算好的 winInfo.fan。
  // 四川规则会访问 state.deck，而粤麻 state 只有 wall，绝不能用四川的 calculateScore。
  if (state._variants === 'cantonese') {
    if (state.winInfo && typeof state.winInfo.fan === 'number') {
      return { fan: state.winInfo.fan, details: [{ name: state.winInfo.type || '胡', fan: state.winInfo.fan }] };
    }
    return { fan: 1, details: [{ name: '平胡', fan: 1 }] };
  }
  // 四川：优先用游戏模块的 calculateScore
  if (gameMod && gameMod.calculateScore) {
    try { return gameMod.calculateScore(state, winnerIndex); } catch (e) {
      console.error('[mahjong] calculateScore error:', e.message);
    }
  }
  if (state.winInfo && typeof state.winInfo.fan === 'number') {
    return { fan: state.winInfo.fan, details: [{ name: state.winInfo.type || '胡', fan: state.winInfo.fan }] };
  }
  return { fan: 1, details: [{ name: '平胡', fan: 1 }] };
}

// A round is over (phase === 'over'): turn each winner's fan into points, add them to the
// totals and return the summary for everyone. null when this round was settled already.
function settle(state, gameMod) {
  if (state._roundEndBroadcast) return null;
  state._roundEndBroadcast = true;

  var playerCount = state.hands.length;
  var roundScores = new Array(playerCount).fill(0);

  // Collect winners. Sichuan uses state.winners[] (may be empty on 荒庄),
  // Cantonese uses state.winner (single index, -1 = 荒庄).
  var winners = [];
  if (state.winners && state.winners.length > 0) {
    for (var wi = 0; wi < state.winners.length; wi++) {
      if (state.winners[wi] >= 0) winners.push(state.winners[wi]);
    }
  } else if (state.winner != null && state.winner >= 0) {
    winners.push(state.winner);
  }

  // Zero-sum settlement: a self-drawn win is paid by every player still in the hand, a win
  // off a discard by the discarder alone. In 血战 players who already won (earlier in
  // winners[]) have left the table and pay nothing for later wins.
  for (var w = 0; w < winners.length; w++) {
    var win = winners[w];
    var fan = fanOf(state, win, gameMod).fan;
    var selfDraw = state._variants === 'cantonese'
      ? !(state.winInfo && state.winInfo.from >= 0)
      : !!(state._winSelfDraw && state._winSelfDraw[win]);
    var from = state._variants === 'cantonese'
      ? (state.winInfo ? state.winInfo.from : -1)
      : (state._winFrom && state._winFrom[win] !== undefined ? state._winFrom[win] : state._lastDiscardFrom);
    var payers = [];
    if (!selfDraw && Number.isInteger(from) && from >= 0 && from !== win) payers.push(from);
    else for (var q = 0; q < playerCount; q++) if (q !== win && (winners.indexOf(q) < 0 || winners.indexOf(q) > w)) payers.push(q);
    for (var pi = 0; pi < payers.length; pi++) {
      roundScores[payers[pi]] -= fan;
      roundScores[win] += fan;
    }
  }

  // 流局查花猪/查大叫罚分
  var penaltyResult = null;
  if (gameMod.calculatePenalties) {
    penaltyResult = gameMod.calculatePenalties(state);
    for (var p = 0; p < playerCount; p++) {
      if (penaltyResult.penalties[p]) {
        state._penalties[p] = (state._penalties[p] || 0) + penaltyResult.penalties[p];
      }
    }
  }

  if (!state.cumulativeScore) state.cumulativeScore = new Array(playerCount).fill(0);
  for (var i = 0; i < playerCount; i++) {
    state.cumulativeScore[i] = (state.cumulativeScore[i] || 0) + roundScores[i];
  }
  // 刮风下雨：杠收入累加到累计分 + 本局变动
  if (state._rain && state._gangScore) {
    for (var i2 = 0; i2 < playerCount; i2++) {
      if (state._gangScore[i2]) {
        state.cumulativeScore[i2] += state._gangScore[i2];
        roundScores[i2] += state._gangScore[i2];
      }
    }
  }
  // 流局罚分累加 + 本局变动
  if (state._penalties) {
    for (var i3 = 0; i3 < playerCount; i3++) {
      if (state._penalties[i3]) {
        state.cumulativeScore[i3] += state._penalties[i3];
        roundScores[i3] += state._penalties[i3];
      }
    }
  }

  return {
    roundScores: roundScores,
    cumulativeScore: state.cumulativeScore.slice(),
    dealerIndex: state.dealerIndex,
    roundNumber: state.roundNumber,
    winners: winners,
    gangScore: state._gangScore ? state._gangScore.slice() : new Array(playerCount).fill(0),
    penalties: penaltyResult ? penaltyResult.details : [],
  };
}

// The first round. The dealer is drawn, or the host would always draw and discard first.
function firstRound(state, playerCount) {
  state.dealerIndex = Math.floor(Math.random() * playerCount);
  state.cumulativeScore = new Array(playerCount).fill(0);
  state.roundNumber = 1;
}

// 胡牌者坐庄；荒庄或庄家离席时顺时针轮庄。庄家要在 initGame 之前写好，发牌按它决定谁先摸。
function carryOver(prev, next, playerCount, { newFaces } = {}) {
  const sameTable = !newFaces && Array.isArray(prev.cumulativeScore) && prev.cumulativeScore.length === playerCount;
  next.cumulativeScore = sameTable ? prev.cumulativeScore : new Array(playerCount).fill(0);
  // Sichuan: winners[] (empty on 荒庄); Cantonese: winner (a seat, -1 = 荒庄)
  const first = prev.winners && prev.winners.length > 0 && prev.winners[0] >= 0 ? prev.winners[0] : prev.winner;
  next.dealerIndex = first != null && first >= 0 && first < playerCount ? first : ((prev.dealerIndex || 0) + 1) % playerCount;
  next.roundNumber = sameTable ? (prev.roundNumber || 1) + 1 : 1;
}

function install(mod) {
  mod.firstRound = firstRound;
  mod.carryOver = carryOver;
  mod.roundEnd = (state) => settle(state, mod);
}

module.exports = { install };
