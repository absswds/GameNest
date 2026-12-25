// games/suikabattle.js — 合成大西瓜对战版
// 服务端只保存每位玩家的分数、当前水果类型、下一个水果类型和出局状态
// 物理引擎（Matter.js）完全在客户端运行
exports.name = 'suikabattle';
exports.maxPlayers = 4;
exports.minPlayers = 1;

const POINTS = [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66];
const ITEMS = ['rock', 'fog', 'mirror', 'clean'];
const ITEM_MAX = 2;
const ITEM_THRESHOLD = 6; // tomato (6) through watermelon (10), roughly 1 item per 20-40s
const ROCK_MS = 20000;
const FOG_MS = 4000;
const MIRROR_MS = 5000;
const ITEM_LOG_MAX = 12;

function randFruit() { return Math.floor(Math.random() * 5); } // 只随机小水果(0-4)
function randItem() { return ITEMS[Math.floor(Math.random() * ITEMS.length)]; }

function isItemsOn(state) {
  const v = state && state._options && state._options.suikaItems;
  return (v === true || v === 'true') && (state._playerCount || 0) >= 2;
}

function emptyEffect() {
  return { fogUntil: 0, mirrorUntil: 0, rock: null };
}

function ensureItemArrays(state) {
  const n = state._playerCount || 0;
  if (!Array.isArray(state.items)) state.items = [];
  if (!Array.isArray(state.effects)) state.effects = [];
  if (!Array.isArray(state.itemLog)) state.itemLog = [];
  if (!Number.isInteger(state.attackSeq)) state.attackSeq = 0;
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(state.items[i])) state.items[i] = [];
    if (!state.effects[i] || typeof state.effects[i] !== 'object') state.effects[i] = emptyEffect();
  }
}

function pushItemLog(state, entry) {
  state.itemLog.push(entry);
  if (state.itemLog.length > ITEM_LOG_MAX) {
    state.itemLog.splice(0, state.itemLog.length - ITEM_LOG_MAX);
  }
}

exports.ITEMS = ITEMS;
exports.ITEM_MAX = ITEM_MAX;
exports.ITEM_THRESHOLD = ITEM_THRESHOLD;
exports.EFFECT_MS = { rock: ROCK_MS, fog: FOG_MS, mirror: MIRROR_MS };

exports.createState = () => ({
  phase: 'playing',
  scores: [],
  current: [],   // current fruit type per player
  next: [],      // next fruit type per player
  eliminated: [],
  drops: [],     // fruits dropped per player (a merge needs two fruits, so merges <= drops)
  merges: [],    // merges reported per player
  watermelons: [], // watermelons created per player
  items: [],     // held items per player (hidden from opponents in playerView)
  effects: [],   // active timed effects per player: { fogUntil, mirrorUntil, rock }
  attackSeq: 0,  // monotonic counter so reconnects do not replay old attacks
  itemLog: [],   // recent public item uses: [{ seq, item, from, to, at, until }]
  winner: null,
  _playerCount: 0,
});

exports.initGame = (state, playerCount) => {
  state._playerCount = playerCount;
  state.gameId = Math.random().toString(36).slice(2, 10); // tells a page whether the box it saved belongs to this game
  state.scores = [];
  state.current = [];
  state.next = [];
  state.eliminated = [];
  state.drops = [];
  state.merges = [];
  state.watermelons = [];
  state.items = [];
  state.effects = [];
  state.attackSeq = 0;
  state.itemLog = [];
  for (let i = 0; i < playerCount; i++) {
    state.scores.push(0);
    state.current.push(randFruit());
    state.next.push(randFruit());
    state.eliminated.push(false);
    state.drops.push(0);
    state.merges.push(0);
    state.watermelons.push(0);
    state.items.push([]);
    state.effects.push(emptyEffect());
  }
  state.phase = 'playing';
  state.winner = null;
};

exports.playerView = (state, idx) => {
  if (!state || typeof state !== 'object') return state;
  if (state.winner !== null && state.winner !== undefined) return state;
  const items = Array.isArray(state.items)
    ? state.items.map((hand, i) => {
      if (!Array.isArray(hand)) return [];
      return i === idx ? hand.slice() : hand.map(() => null);
    })
    : [];
  const effects = Array.isArray(state.effects)
    ? state.effects.map((eff) => {
      if (!eff || typeof eff !== 'object') return emptyEffect();
      return {
        fogUntil: eff.fogUntil || 0,
        mirrorUntil: eff.mirrorUntil || 0,
        rock: eff.rock ? { seq: eff.rock.seq, at: eff.rock.at, until: eff.rock.until } : null,
      };
    })
    : [];
  const itemLog = Array.isArray(state.itemLog)
    ? state.itemLog.map((e) => (e && typeof e === 'object' ? { ...e } : e))
    : [];
  return {
    ...state,
    items,
    effects,
    itemLog,
    attackSeq: state.attackSeq || 0,
    serverNow: Date.now(),
  };
};

function eliminate(state, playerIndex) {
  state.eliminated[playerIndex] = true;
  if (Array.isArray(state.items) && Array.isArray(state.items[playerIndex])) {
    state.items[playerIndex] = [];
  }
  if (Array.isArray(state.effects) && state.effects[playerIndex]) {
    state.effects[playerIndex] = emptyEffect();
  }
  const alive = state.eliminated.filter(e => !e).length;
  if (alive === 0 || state._playerCount === 1) {
    let best = 0;
    for (let i = 1; i < state._playerCount; i++) {
      if (state.scores[i] > state.scores[best]) best = i;
    }
    state.winner = best;
    state.phase = 'gameover';
  } else if (alive === 1 && state._playerCount > 1) {
    state.winner = state.eliminated.indexOf(false);
    state.phase = 'gameover';
  }
}

// A player left for good: their box counts as full, or the others would wait for it forever.
exports.onPlayerLeft = (state, playerIndex) => {
  if (state.phase === 'playing' && !state.eliminated[playerIndex]) eliminate(state, playerIndex);
};

exports.handleMove = (data, state, playerIndex) => {
  if (state.phase !== 'playing') return 'g_game_over';
  if (state.eliminated[playerIndex]) return 'sk_you_are_out';
  if (!data || typeof data !== 'object') return 'g_unknown_action';

  if (data.type === 'drop') {
    state.drops[playerIndex]++;
    // Client dropped a fruit, advance to next fruit
    state.current[playerIndex] = state.next[playerIndex];
    state.next[playerIndex] = randFruit();
    return null;
  }

  if (data.type === 'merge') {
    // Client reports a merge (two fruits combined)
    if (!Number.isInteger(data.fruitType) || data.fruitType < 0 || data.fruitType >= POINTS.length) return 'g_unknown_action';
    // Every merge removes one fruit, so a player cannot report more merges than fruits dropped
    if (state.merges[playerIndex] >= state.drops[playerIndex]) return 'g_unknown_action';
    state.merges[playerIndex]++;
    state.scores[playerIndex] += POINTS[data.fruitType];
    if (data.fruitType === POINTS.length - 1) state.watermelons[playerIndex] = (state.watermelons[playerIndex] || 0) + 1;
    if (isItemsOn(state) && data.fruitType >= ITEM_THRESHOLD) {
      ensureItemArrays(state);
      if (state.items[playerIndex].length < ITEM_MAX) {
        state.items[playerIndex].push(randItem());
      }
    }
    return null;
  }

  if (data.type === 'use_item') {
    if (!isItemsOn(state)) return 'sk_items_off';
    ensureItemArrays(state);
    const hand = state.items[playerIndex];
    const idx = data.itemIndex;
    if (!Number.isInteger(idx) || idx < 0 || idx >= hand.length) return 'sk_no_item';
    const item = hand[idx];
    const now = Date.now();

    if (item === 'clean') {
      if (data.target !== undefined && data.target !== null && data.target !== playerIndex) {
        return 'sk_invalid_target';
      }
      hand.splice(idx, 1);
      const seq = ++state.attackSeq;
      pushItemLog(state, { seq, item: 'clean', from: playerIndex, to: playerIndex, at: now, until: now });
      return null;
    }

    // Attack items: rock, fog, mirror
    let target = data.target;
    if (target === undefined || target === null) {
      const aliveOpps = [];
      for (let i = 0; i < state._playerCount; i++) {
        if (i !== playerIndex && !state.eliminated[i]) aliveOpps.push(i);
      }
      if (aliveOpps.length === 1) target = aliveOpps[0];
      else return 'sk_invalid_target';
    }
    if (!Number.isInteger(target) || target < 0 || target >= state._playerCount || target === playerIndex || state.eliminated[target]) {
      return 'sk_invalid_target';
    }

    hand.splice(idx, 1);
    const seq = ++state.attackSeq;
    const eff = state.effects[target];
    let until = now;
    if (item === 'rock') {
      until = now + ROCK_MS;
      // Same effect restarts instead of stacking multiple rocks
      eff.rock = { seq, at: now, until };
    } else if (item === 'fog') {
      until = now + FOG_MS;
      eff.fogUntil = until;
    } else if (item === 'mirror') {
      until = now + MIRROR_MS;
      eff.mirrorUntil = until;
    } else {
      return 'sk_no_item';
    }
    pushItemLog(state, { seq, item, from: playerIndex, to: target, at: now, until });
    return null;
  }

  if (data.type === 'gameover') {
    // Client reports box overflow
    eliminate(state, playerIndex);
    return null;
  }

  return 'g_unknown_action';
};
