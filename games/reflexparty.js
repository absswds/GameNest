// Reflex Party (手速大比拼) — Simultaneous 16-challenge party reflex game (2-8 players)

const ROUND_OPTIONS = [5, 10, 15];
const INTRO_MS = 2000;
const PLAY_MS = 5000;
const LONG_PLAY_MS = 7000;
const REVEAL_MS = 2500;
const RANK_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
const TAP_CAP = 60;
const GOGREEN_MIN_MS = 80;

const CHALLENGE_TYPES = [
  'colourmemory',
  'tapfrenzy',
  'gogreen',
  'quickcount',
  'oddout',
  'mentalmaths',
  'numberorder',
  'arrow',
  'stroop',
  'stopwatch',
  'biggest',
  'whack',
  'twins',
  'missing',
  'rps',
  'moredots',
];

const HARD_DOUBLE_TYPES = ['mentalmaths', 'oddout', 'stroop', 'whack', 'twins', 'missing'];

const COLOURS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange'];
const DIRECTIONS = ['up', 'down', 'left', 'right'];
const OPPOSITE_DIR = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

const ODD_MOTIFS = ['bee', 'ladybird', 'cat', 'clock', 'leaf', 'dice', 'smiley', 'gear', 'key', 'fish'];

const QUICK_SHAPES = ['circle', 'triangle', 'square', 'star', 'diamond'];
const QUICK_COLORS = ['#e5484d', '#3b82f6', '#22a06b', '#f5a524', '#8b5cf6'];

// 20 visually distinct vector icons from GameIcons
const TWINS_ICONS = [
  'apple', 'carrot', 'corn', 'eggplant', 'mushroom',
  'grapes', 'sheep', 'frog', 'bee', 'turtle',
  'house', 'train', 'bolt', 'trophy', 'clock',
  'bomb', 'heart', 'bluediamond', 'moon', 'rocket',
];

const RPS_MOVES = ['rock', 'scissors', 'paper'];
const RPS_BEATS = { rock: 'paper', scissors: 'rock', paper: 'scissors' };
const RPS_LOSES = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const RPS_GOALS = ['win', 'lose', 'draw'];

const BIGGEST_HARD_POOL = [
  { label: '1/4', val: 0.25 },
  { label: '0.3', val: 0.3 },
  { label: '1/3', val: 1 / 3 },
  { label: '0.35', val: 0.35 },
  { label: '3/8', val: 0.375 },
  { label: '2/5', val: 0.4 },
  { label: '0.45', val: 0.45 },
  { label: '1/2', val: 0.5 },
  { label: '0.55', val: 0.55 },
  { label: '3/5', val: 0.6 },
  { label: '5/8', val: 0.625 },
  { label: '0.65', val: 0.65 },
  { label: '2/3', val: 2 / 3 },
  { label: '0.7', val: 0.7 },
  { label: '3/4', val: 0.75 },
  { label: '0.78', val: 0.78 },
  { label: '4/5', val: 0.8 },
  { label: '5/6', val: 5 / 6 },
  { label: '0.85', val: 0.85 },
  { label: '7/8', val: 0.875 },
  { label: '0.9', val: 0.9 },
  { label: '0.95', val: 0.95 },
  { label: '5/4', val: 1.25 },
  { label: '1.2', val: 1.2 },
];

exports.name = 'reflexparty';
exports.minPlayers = 2;
exports.maxPlayers = 8;
exports.ROUND_OPTIONS = ROUND_OPTIONS;
exports.CHALLENGE_TYPES = CHALLENGE_TYPES;
exports.HARD_DOUBLE_TYPES = HARD_DOUBLE_TYPES;
exports.COLOURS = COLOURS;
exports.DIRECTIONS = DIRECTIONS;
exports.OPPOSITE_DIR = OPPOSITE_DIR;
exports.ODD_MOTIFS = ODD_MOTIFS;
exports.TWINS_ICONS = TWINS_ICONS;
exports.RPS_MOVES = RPS_MOVES;
exports.RANK_POINTS = RANK_POINTS;
exports.INTRO_MS = INTRO_MS;
exports.PLAY_MS = PLAY_MS;
exports.LONG_PLAY_MS = LONG_PLAY_MS;
exports.REVEAL_MS = REVEAL_MS;

function levelOf(state) {
  const d = state && state._options && state._options.difficulty;
  if (d === 'easy') return 0;
  if (d === 'hard' || d === 'nightmare') return 2;
  return 1;
}
exports.levelOf = levelOf;

function nextRand(state) {
  let t = (state._rngSeed = ((state._rngSeed || 1) + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randInt(state, min, max) {
  return min + Math.floor(nextRand(state) * (max - min + 1));
}

function shuffleWithState(state, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand(state) * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

function clonePlain(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(clonePlain);
  const copy = {};
  const keys = Object.keys(val);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (val[k] !== undefined) copy[k] = clonePlain(val[k]);
  }
  return copy;
}

function buildRoundOrder(state, totalRounds) {
  const lvl = levelOf(state);
  if (lvl === 2 && totalRounds <= CHALLENGE_TYPES.length) {
    const dblCount = Math.min(3, totalRounds);
    const earlyCount = totalRounds - dblCount;
    const lastThree = shuffleWithState(state, HARD_DOUBLE_TYPES).slice(0, dblCount);
    const restPool = CHALLENGE_TYPES.filter((t) => !lastThree.includes(t));
    const early = shuffleWithState(state, restPool).slice(0, earlyCount);
    return early.concat(lastThree);
  }
  if (totalRounds <= CHALLENGE_TYPES.length) {
    return shuffleWithState(state, CHALLENGE_TYPES).slice(0, totalRounds);
  }
  const order = [];
  while (order.length < totalRounds) {
    const block = shuffleWithState(state, CHALLENGE_TYPES);
    if (order.length > 0 && block[0] === order[order.length - 1] && block.length > 1) {
      const tmp = block[0];
      block[0] = block[1];
      block[1] = tmp;
    }
    for (let i = 0; i < block.length && order.length < totalRounds; i++) {
      order.push(block[i]);
    }
  }
  return order;
}

function makeOddOutParams(state, motif, lvl) {
  const kind = randInt(state, 0, 1);
  if (motif === 'bee') {
    const base = { stripes: lvl === 0 ? 2 : 3, wingDeg: lvl === 0 ? -26 : (lvl === 1 ? -16 : -10) };
    const odd = { ...base };
    if (kind === 0) odd.stripes = base.stripes === 2 ? 3 : 2;
    else odd.wingDeg = lvl === 0 ? 22 : (lvl === 1 ? 14 : 10);
    return { base, odd };
  }
  if (motif === 'ladybird') {
    const base = { spots: lvl === 0 ? 4 : 6, splitDeg: 0 };
    const odd = { ...base };
    if (kind === 0) odd.spots = lvl === 0 ? 2 : (lvl === 1 ? 4 : 8);
    else odd.splitDeg = lvl === 0 ? 22 : (lvl === 1 ? 14 : 9);
    return { base, odd };
  }
  if (motif === 'cat') {
    const base = { whiskers: lvl === 0 ? 1 : 2, eyeDir: lvl === 0 ? -2 : 0 };
    const odd = { ...base };
    if (kind === 0) odd.whiskers = 3;
    else odd.eyeDir = lvl === 0 ? 2 : (lvl === 1 ? 2 : 1.3);
    return { base, odd };
  }
  if (motif === 'clock') {
    const hourDeg = randInt(state, 0, 11) * 30;
    const minDeg = randInt(state, 0, 11) * 30;
    const base = { hourDeg, minDeg };
    const odd = { ...base };
    if (kind === 0) odd.minDeg = (minDeg + (lvl === 0 ? 120 : (lvl === 1 ? 60 : 35))) % 360;
    else odd.hourDeg = (hourDeg + (lvl === 0 ? 90 : (lvl === 1 ? 45 : 30))) % 360;
    return { base, odd };
  }
  if (motif === 'leaf') {
    const flip = nextRand(state) < 0.5 ? 1 : -1;
    const base = { flip, veins: lvl === 0 ? 2 : 3 };
    const odd = { ...base };
    if (kind === 0) odd.flip = -flip;
    else odd.veins = lvl === 0 ? 4 : 4;
    return { base, odd };
  }
  if (motif === 'dice') {
    if (kind === 0) {
      const pipsA = lvl === 2 ? 3 : 2;
      const pipsB = lvl === 2 ? 4 : 3;
      const flip = nextRand(state) < 0.5;
      return {
        base: { pips: flip ? pipsA : pipsB, diag: 1 },
        odd: { pips: flip ? pipsB : pipsA, diag: 1 },
      };
    }
    const pips = lvl === 0 ? 2 : 3;
    return {
      base: { pips, diag: 1 },
      odd: { pips, diag: -1 },
    };
  }
  if (motif === 'smiley') {
    const base = { smile: 'big', wink: lvl === 2 ? 'left' : 'none' };
    const odd = { ...base };
    if (kind === 0) odd.smile = lvl === 0 ? 'flat' : 'slight';
    else odd.wink = base.wink === 'left' ? 'right' : 'left';
    return { base, odd };
  }
  if (motif === 'gear') {
    const base = { teeth: lvl === 0 ? 6 : (lvl === 1 ? 6 : 8), hole: 'circle' };
    const odd = { ...base };
    if (kind === 0) odd.teeth = lvl === 0 ? 10 : (lvl === 1 ? 8 : 10);
    else odd.hole = lvl === 0 ? 'square' : 'hex';
    return { base, odd };
  }
  if (motif === 'key') {
    const base = { bits: lvl === 0 ? 1 : (lvl === 1 ? 2 : 2), bow: 'round' };
    const odd = { ...base };
    if (kind === 0) odd.bits = 3;
    else odd.bow = lvl === 0 ? 'square' : 'hex';
    return { base, odd };
  }
  // fish
  const base = { topFin: 'big', stripes: lvl === 0 ? 0 : (lvl === 1 ? 1 : 2) };
  const odd = { ...base };
  if (kind === 0) odd.topFin = lvl === 0 ? 'none' : 'small';
  else odd.stripes = lvl === 2 ? 3 : 2;
  return { base, odd };
}

function buildDotField(state, count) {
  const slots = shuffleWithState(state, Array.from({ length: 25 }, (_, i) => i)).slice(0, count);
  const radii = [4.5, 6, 7.5, 9];
  return slots.map((slot) => {
    const col = slot % 5;
    const row = Math.floor(slot / 5);
    const x = Math.round(12 + col * 19 + (nextRand(state) - 0.5) * 5);
    const y = Math.round(14 + row * 18 + (nextRand(state) - 0.5) * 5);
    const r = radii[randInt(state, 0, radii.length - 1)];
    return { x, y, r };
  });
}

// Self-contained challenge definitions:
// - metric: 'speed' (default, lower ms wins) | 'count' (higher count wins, ties share) | 'diff' (lower diff wins, ties share)
// - generate(state) -> { challenge, answer, playMs }
// - validate(value, clientMs, challenge, answer, serverElapsed) -> { valid, correct, count?, diff?, early?, usedMs? }
// - view(challenge, playElapsed) -> play-phase challengeView (hiding transient fields after showMs)
const CHALLENGES = {
  tapfrenzy: {
    metric: 'count',
    playMs: PLAY_MS,
    generate() {
      return {
        challenge: { type: 'tapfrenzy' },
        answer: { type: 'tapfrenzy' },
        playMs: PLAY_MS,
      };
    },
    validate(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        return { valid: false };
      }
      const count = Math.min(TAP_CAP, Math.floor(value));
      return { valid: true, correct: count > 0, count };
    },
    view() {
      return { type: 'tapfrenzy' };
    },
  },

  gogreen: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const delayMs = randInt(state, 1500, 4000);
      return {
        challenge: { type: 'gogreen', delayMs },
        answer: { type: 'gogreen', delayMs },
        playMs: PLAY_MS,
      };
    },
    validate(value, clientMs, _challenge, answer, serverElapsed) {
      const delayMs = answer.delayMs;
      if (value === false || value === 'early') {
        return { valid: true, correct: false, early: true, usedMs: 0 };
      }
      if (value !== true && value !== 'tap' && value !== 1) {
        return { valid: false };
      }
      const serverSinceGreen = serverElapsed - delayMs;
      if (serverSinceGreen < GOGREEN_MIN_MS) {
        return { valid: true, correct: false, early: true, usedMs: Math.max(0, serverSinceGreen) };
      }
      const rawClient = typeof clientMs === 'number' && Number.isFinite(clientMs) && clientMs >= 0
        ? Math.round(clientMs)
        : serverSinceGreen;
      const usedMs = Math.min(rawClient, serverSinceGreen);
      if (usedMs < GOGREEN_MIN_MS) {
        return { valid: true, correct: false, early: true, usedMs };
      }
      return { valid: true, correct: true, early: false, usedMs };
    },
    view(c) {
      return { type: 'gogreen', delayMs: c.delayMs };
    },
  },

  colourmemory: {
    metric: 'speed',
    playMs: LONG_PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const length = lvl === 0 ? 4 : (lvl === 1 ? 5 : randInt(state, 6, 7));
      const sequence = [];
      for (let i = 0; i < length; i++) {
        sequence.push(COLOURS[randInt(state, 0, COLOURS.length - 1)]);
      }
      return {
        challenge: {
          type: 'colourmemory',
          length,
          showMs: 2000,
          colours: COLOURS.slice(),
          sequence: sequence.slice(),
        },
        answer: {
          type: 'colourmemory',
          sequence: sequence.slice(),
        },
        playMs: LONG_PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (!Array.isArray(value)) return { valid: false };
      for (let i = 0; i < value.length; i++) {
        if (!COLOURS.includes(value[i])) return { valid: false };
      }
      const seq = answer.sequence;
      const correct = value.length === seq.length && seq.every((c, idx) => value[idx] === c);
      return { valid: true, correct };
    },
    view(c, playElapsed) {
      const visible = playElapsed < (c.showMs || 2000);
      return {
        type: 'colourmemory',
        length: c.length,
        showMs: c.showMs,
        colours: c.colours.slice(),
        sequence: visible ? c.sequence.slice() : null,
      };
    },
  },

  oddout: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const size = lvl === 0 ? 4 : (lvl === 1 ? 5 : 6);
      const playMs = lvl === 2 ? LONG_PLAY_MS : PLAY_MS;
      const motif = ODD_MOTIFS[randInt(state, 0, ODD_MOTIFS.length - 1)];
      const { base, odd } = makeOddOutParams(state, motif, lvl);
      const total = size * size;
      const oddIndex = randInt(state, 0, total - 1);
      const grid = Array(total).fill(0);
      grid[oddIndex] = 1;
      return {
        challenge: {
          type: 'oddout',
          size,
          motif,
          base,
          odd,
          grid,
        },
        answer: {
          type: 'oddout',
          oddIndex,
        },
        playMs,
      };
    },
    validate(value, _usedMs, challenge, answer) {
      const total = (challenge.size || 5) * (challenge.size || 5);
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= total) {
        return { valid: false };
      }
      return { valid: true, correct: value === answer.oddIndex };
    },
    view(c) {
      return {
        type: 'oddout',
        size: c.size,
        motif: c.motif,
        base: clonePlain(c.base),
        odd: clonePlain(c.odd),
        grid: c.grid.slice(),
      };
    },
  },

  quickcount: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const count = lvl === 0 ? randInt(state, 6, 12) : (lvl === 1 ? randInt(state, 8, 18) : randInt(state, 12, 20));
      const showMs = lvl === 2 ? 1300 : 1500;
      const shape = QUICK_SHAPES[randInt(state, 0, QUICK_SHAPES.length - 1)];
      const color = QUICK_COLORS[randInt(state, 0, QUICK_COLORS.length - 1)];
      const distractorCount = lvl === 2 ? randInt(state, 4, 8) : 0;
      const totalItems = count + distractorCount;
      const cols = lvl === 2 ? 6 : 5;
      const rows = lvl === 2 ? 5 : 4;
      const slotCount = cols * rows;
      const slots = shuffleWithState(state, Array.from({ length: slotCount }, (_, i) => i)).slice(0, totalItems);
      const otherShapes = QUICK_SHAPES.filter((s) => s !== shape);
      const distractorShape = otherShapes[randInt(state, 0, otherShapes.length - 1)];

      const items = slots.map((slot, idx) => {
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const x = lvl === 2
          ? Math.round(10 + col * 16 + (nextRand(state) - 0.5) * 4)
          : Math.round(12 + col * 19 + (nextRand(state) - 0.5) * 6);
        const y = lvl === 2
          ? Math.round(13 + row * 18 + (nextRand(state) - 0.5) * 4)
          : Math.round(16 + row * 22 + (nextRand(state) - 0.5) * 6);
        return {
          x,
          y,
          shape: idx < count ? shape : distractorShape,
          color,
        };
      });

      const optSet = new Set([count]);
      const offsets = shuffleWithState(state, [-4, -3, -2, -1, 1, 2, 3, 4]);
      for (let i = 0; i < offsets.length && optSet.size < 4; i++) {
        const cand = count + offsets[i];
        if (cand >= 3 && cand <= 25) optSet.add(cand);
      }
      while (optSet.size < 4) {
        optSet.add(randInt(state, 3, 25));
      }
      const options = shuffleWithState(state, Array.from(optSet));
      const correctIndex = options.indexOf(count);
      return {
        challenge: {
          type: 'quickcount',
          showMs,
          target: shape,
          shape,
          color,
          items: shuffleWithState(state, items),
          options,
        },
        answer: {
          type: 'quickcount',
          count,
          correctIndex,
          target: shape,
        },
        playMs: PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 3) {
        return { valid: false };
      }
      return { valid: true, correct: value === answer.correctIndex };
    },
    view(c, playElapsed) {
      const visible = playElapsed < (c.showMs || 1500);
      return {
        type: 'quickcount',
        showMs: c.showMs,
        target: c.target,
        shape: c.shape,
        color: c.color,
        options: c.options.slice(),
        items: visible ? c.items.map((it) => ({ ...it })) : null,
      };
    },
  },

  mentalmaths: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      let prompt;
      let ans;
      const wrongOrderCands = [];

      if (lvl === 0) {
        const kind = randInt(state, 0, 2);
        if (kind === 0) {
          const a = randInt(state, 12, 59);
          const b = randInt(state, 11, 49);
          ans = a + b;
          prompt = `${a} + ${b} = ?`;
        } else if (kind === 1) {
          const a = randInt(state, 30, 85);
          const b = randInt(state, 11, a - 6);
          ans = a - b;
          prompt = `${a} - ${b} = ?`;
        } else {
          const a = randInt(state, 4, 12);
          const b = randInt(state, 4, 12);
          ans = a * b;
          prompt = `${a} × ${b} = ?`;
        }
      } else if (lvl === 1) {
        const kind = randInt(state, 0, 2);
        if (kind === 0) {
          const a1 = randInt(state, 1, 8);
          const a0 = randInt(state, 2, 9);
          const b1 = randInt(state, 1, 8);
          const b0 = randInt(state, 10 - a0, 9);
          const a = a1 * 10 + a0;
          const b = b1 * 10 + b0;
          ans = a + b;
          prompt = `${a} + ${b} = ?`;
        } else if (kind === 1) {
          const a1 = randInt(state, 3, 9);
          const a0 = randInt(state, 0, 8);
          const b1 = randInt(state, 1, a1 - 1);
          const b0 = randInt(state, a0 + 1, 9);
          const a = a1 * 10 + a0;
          const b = b1 * 10 + b0;
          ans = a - b;
          prompt = `${a} - ${b} = ?`;
        } else {
          const a = randInt(state, 12, 29);
          const b = randInt(state, 3, 9);
          ans = a * b;
          prompt = `${a} × ${b} = ?`;
        }
      } else {
        const kind = randInt(state, 0, 3);
        if (kind === 0) {
          const a = randInt(state, 11, 24);
          const b = randInt(state, 3, 9);
          const prod = a * b;
          if (nextRand(state) < 0.5) {
            const c = randInt(state, 11, Math.min(49, prod - 5));
            ans = prod - c;
            prompt = `${a} × ${b} - ${c} = ?`;
            if (b > c) wrongOrderCands.push(a * (b - c));
          } else {
            const c = randInt(state, 11, 49);
            ans = prod + c;
            prompt = `${a} × ${b} + ${c} = ?`;
            wrongOrderCands.push(a * (b + c));
          }
        } else if (kind === 1) {
          const divisor = randInt(state, 4, 9);
          const quotient = randInt(state, 6, 18);
          const dividend = divisor * quotient;
          if (quotient >= 15 && nextRand(state) < 0.35) {
            const c = randInt(state, 5, quotient - 4);
            ans = quotient - c;
            prompt = `${dividend} ÷ ${divisor} - ${c} = ?`;
            wrongOrderCands.push(quotient + c);
          } else {
            const c = randInt(state, 12, 49);
            ans = quotient + c;
            prompt = `${dividend} ÷ ${divisor} + ${c} = ?`;
            if (dividend % (divisor + c) === 0) wrongOrderCands.push(dividend / (divisor + c));
            if (quotient > c) wrongOrderCands.push(quotient - c);
          }
        } else if (kind === 2) {
          const b = randInt(state, 4, 9);
          ans = randInt(state, 12, 29);
          const prod = ans * b;
          prompt = nextRand(state) < 0.5 ? `? × ${b} = ${prod}` : `${b} × ? = ${prod}`;
          if (Math.floor(prod / (b + 1)) > 0) wrongOrderCands.push(Math.floor(prod / (b + 1)));
        } else {
          const a = randInt(state, 12, 59);
          const b = randInt(state, 12, 59);
          if (nextRand(state) < 0.5) {
            const c = randInt(state, 12, 49);
            ans = a + b + c;
            prompt = `${a} + ${b} + ${c} = ?`;
          } else {
            const c = randInt(state, 12, Math.min(49, a + b - 6));
            ans = a + b - c;
            prompt = `${a} + ${b} - ${c} = ?`;
            if (a - b + c > 0) wrongOrderCands.push(a - b + c);
          }
        }
      }

      const pool = [];
      for (let i = 0; i < wrongOrderCands.length; i++) {
        const v = Math.round(wrongOrderCands[i]);
        if (Number.isInteger(v) && v > 0 && v !== ans) pool.push(v);
      }
      const sameLastDigit = shuffleWithState(state, [-20, -10, 10, 20]);
      const nearOff = shuffleWithState(state, [-2, -1, 1, 2]);
      const cands = pool.concat(
        sameLastDigit.map((d) => ans + d),
        nearOff.map((d) => ans + d)
      );

      const optSet = new Set([ans]);
      for (let i = 0; i < cands.length && optSet.size < 4; i++) {
        const cand = cands[i];
        if (Number.isInteger(cand) && cand > 0) optSet.add(cand);
      }
      while (optSet.size < 4) {
        const cand = ans + randInt(state, -15, 25);
        if (cand > 0) optSet.add(cand);
      }
      const options = shuffleWithState(state, Array.from(optSet));
      const correctIndex = options.indexOf(ans);
      const playMs = lvl === 2 ? LONG_PLAY_MS : PLAY_MS;
      return {
        challenge: {
          type: 'mentalmaths',
          prompt,
          options,
        },
        answer: {
          type: 'mentalmaths',
          answerVal: ans,
          correctIndex,
        },
        playMs,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 3) {
        return { valid: false };
      }
      return { valid: true, correct: value === answer.correctIndex };
    },
    view(c) {
      return {
        type: 'mentalmaths',
        prompt: c.prompt,
        options: c.options.slice(),
      };
    },
  },

  numberorder: {
    metric: 'speed',
    playMs: LONG_PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      let numbers;
      let sequence;
      if (lvl === 2) {
        const pool = Array.from({ length: 99 }, (_, i) => i + 1);
        numbers = shuffleWithState(state, pool).slice(0, 9);
        sequence = numbers.slice().sort((a, b) => a - b);
      } else {
        numbers = shuffleWithState(state, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
        sequence = [1, 2, 3, 4, 5, 6, 7, 8, 9];
      }
      return {
        challenge: {
          type: 'numberorder',
          numbers,
        },
        answer: {
          type: 'numberorder',
          sequence,
        },
        playMs: LONG_PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (!Array.isArray(value) || value.length !== 9) {
        return { valid: false };
      }
      for (let i = 0; i < 9; i++) {
        if (typeof value[i] !== 'number' || !Number.isInteger(value[i]) || value[i] < 1 || value[i] > 99) {
          return { valid: false };
        }
      }
      const seq = answer.sequence;
      const correct = value.every((v, idx) => v === seq[idx]);
      return { valid: true, correct };
    },
    view(c) {
      return {
        type: 'numberorder',
        numbers: c.numbers.slice(),
      };
    },
  },

  arrow: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const dir = DIRECTIONS[randInt(state, 0, 3)];
      const reverse = nextRand(state) < (lvl === 2 ? 0.5 : 0.4);
      const correctDir = reverse ? OPPOSITE_DIR[dir] : dir;
      let pos = null;
      if (lvl === 2) {
        const zones = [
          [20, 28], [80, 28], [20, 72], [80, 72],
          [18, 50], [82, 50], [32, 26], [68, 74],
        ];
        const z = zones[randInt(state, 0, zones.length - 1)];
        pos = {
          x: Math.max(16, Math.min(84, z[0] + randInt(state, -4, 4))),
          y: Math.max(24, Math.min(76, z[1] + randInt(state, -4, 4))),
        };
      }
      return {
        challenge: {
          type: 'arrow',
          dir,
          reverse,
          pos,
        },
        answer: {
          type: 'arrow',
          correctDir,
        },
        playMs: PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (typeof value !== 'string' || !DIRECTIONS.includes(value)) {
        return { valid: false };
      }
      return { valid: true, correct: value === answer.correctDir };
    },
    view(c) {
      return {
        type: 'arrow',
        dir: c.dir,
        reverse: c.reverse,
        pos: c.pos ? { ...c.pos } : null,
      };
    },
  },

  stroop: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const picked = shuffleWithState(state, COLOURS).slice(0, 4);
      const word = picked[0];
      const ink = picked[1];
      const mode = lvl === 0 ? 'ink' : (nextRand(state) < 0.5 ? 'ink' : 'meaning');
      const target = mode === 'ink' ? ink : word;
      const options = shuffleWithState(state, picked);
      const correctIndex = options.indexOf(target);
      return {
        challenge: {
          type: 'stroop',
          word,
          ink,
          mode,
          options,
        },
        answer: {
          type: 'stroop',
          correctIndex,
          target,
        },
        playMs: PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 3) {
        return { valid: false };
      }
      return { valid: true, correct: value === answer.correctIndex };
    },
    view(c) {
      return {
        type: 'stroop',
        word: c.word,
        ink: c.ink,
        mode: c.mode,
        options: c.options.slice(),
      };
    },
  },

  stopwatch: {
    metric: 'diff',
    playMs: 6000,
    generate(state) {
      const steps = [2500, 3000, 3500, 4000];
      const targetMs = steps[randInt(state, 0, steps.length - 1)];
      const showMs = 1000;
      const playMs = targetMs + 2000;
      return {
        challenge: {
          type: 'stopwatch',
          targetMs,
          showMs,
        },
        answer: {
          type: 'stopwatch',
          targetMs,
        },
        playMs,
      };
    },
    validate(value, _clientMs, _challenge, answer, serverElapsed) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        return { valid: false };
      }
      if (value > serverElapsed + 250) {
        return { valid: false };
      }
      const val = Math.round(value);
      const diff = Math.abs(val - answer.targetMs);
      return { valid: true, correct: diff <= 700, diff };
    },
    view(c) {
      return {
        type: 'stopwatch',
        targetMs: c.targetMs,
        showMs: c.showMs,
      };
    },
  },

  biggest: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      let entries;
      if (lvl === 0) {
        const vals = new Set();
        while (vals.size < 6) vals.add(randInt(state, 11, 98));
        entries = Array.from(vals).map((v) => ({ label: String(v), val: v }));
      } else if (lvl === 1) {
        const base = randInt(state, 120, 880);
        const vals = new Set();
        while (vals.size < 6) vals.add(base + randInt(state, 0, 28));
        entries = Array.from(vals).map((v) => ({ label: String(v), val: v }));
      } else {
        const fracs = BIGGEST_HARD_POOL.filter((e) => e.label.includes('/'));
        const decs = BIGGEST_HARD_POOL.filter((e) => !e.label.includes('/'));
        const chosen = [];
        const addEntry = (cand) => {
          if (chosen.some((x) => Math.abs(x.val - cand.val) < 0.019)) return false;
          chosen.push(cand);
          return true;
        };
        const shufF = shuffleWithState(state, fracs);
        const shufD = shuffleWithState(state, decs);
        for (let i = 0; i < shufF.length && chosen.length < 3; i++) addEntry(shufF[i]);
        for (let i = 0; i < shufD.length && chosen.length < 6; i++) addEntry(shufD[i]);
        const rest = shuffleWithState(state, BIGGEST_HARD_POOL);
        for (let i = 0; i < rest.length && chosen.length < 6; i++) addEntry(rest[i]);
        entries = chosen;
      }

      entries = shuffleWithState(state, entries);
      const sizes = shuffleWithState(state, [0, 1, 2, 3, 4, 5]);
      let maxIdx = 0;
      for (let i = 1; i < entries.length; i++) {
        if (entries[i].val > entries[maxIdx].val) maxIdx = i;
      }
      // Keep the largest number from often looking visually largest
      if (sizes[maxIdx] === 5) {
        const swapWith = (maxIdx + 1) % 6;
        const tmp = sizes[maxIdx];
        sizes[maxIdx] = sizes[swapWith];
        sizes[swapWith] = tmp;
      }

      const cards = entries.map((e, idx) => ({ label: e.label, size: sizes[idx] }));
      return {
        challenge: {
          type: 'biggest',
          cards,
        },
        answer: {
          type: 'biggest',
          correctIndex: maxIdx,
          maxLabel: entries[maxIdx].label,
        },
        playMs: PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 5) {
        return { valid: false };
      }
      return { valid: true, correct: value === answer.correctIndex };
    },
    view(c) {
      return {
        type: 'biggest',
        cards: c.cards.map((card) => ({ ...card })),
      };
    },
  },

  whack: {
    metric: 'count',
    playMs: LONG_PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const totalEvents = lvl === 0 ? 10 : (lvl === 1 ? 13 : 16);
      const bombCount = lvl === 0 ? 2 : (lvl === 1 ? 3 : 4);
      const durMin = lvl === 0 ? 900 : (lvl === 1 ? 720 : 560);
      const durMax = lvl === 0 ? 1150 : (lvl === 1 ? 940 : 760);

      const kinds = Array(totalEvents).fill('mole');
      const bombIdxs = shuffleWithState(state, Array.from({ length: totalEvents }, (_, i) => i)).slice(0, bombCount);
      for (let i = 0; i < bombIdxs.length; i++) kinds[bombIdxs[i]] = 'bomb';

      const holeBusyUntil = Array(9).fill(0);
      const schedule = [];
      const maxStart = LONG_PLAY_MS - durMax - 350;
      for (let i = 0; i < totalEvents; i++) {
        const baseAt = Math.round(180 + (i / Math.max(1, totalEvents - 1)) * (maxStart - 180));
        const at = Math.max(120, Math.min(maxStart, baseAt + randInt(state, -90, 90)));
        const dur = randInt(state, durMin, durMax);
        const holes = shuffleWithState(state, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
        let hole = holes[0];
        for (let h = 0; h < holes.length; h++) {
          if (holeBusyUntil[holes[h]] <= at) {
            hole = holes[h];
            break;
          }
        }
        const safeAt = Math.max(at, holeBusyUntil[hole]);
        const clampedAt = Math.min(safeAt, LONG_PLAY_MS - dur - 250);
        const until = clampedAt + dur;
        holeBusyUntil[hole] = until + 140;
        schedule.push({
          hole,
          at: clampedAt,
          until,
          kind: kinds[i],
        });
      }
      schedule.sort((a, b) => a.at - b.at);
      let totalMoles = 0;
      for (let i = 0; i < schedule.length; i++) {
        if (schedule[i].kind === 'mole') totalMoles += 1;
      }

      return {
        challenge: {
          type: 'whack',
          schedule,
        },
        answer: {
          type: 'whack',
          totalMoles,
        },
        playMs: LONG_PLAY_MS,
      };
    },
    validate(value, _clientMs, challenge, _answer, serverElapsed) {
      if (!Array.isArray(value) || value.length > 64) {
        return { valid: false };
      }
      const schedule = challenge.schedule || [];
      const seen = new Set();
      let score = 0;
      for (let i = 0; i < value.length; i++) {
        const hit = value[i];
        if (!Array.isArray(hit) || hit.length !== 2) return { valid: false };
        const idx = hit[0];
        const atMs = hit[1];
        if (typeof idx !== 'number' || !Number.isInteger(idx)) return { valid: false };
        if (typeof atMs !== 'number' || !Number.isFinite(atMs) || atMs < 0) return { valid: false };
        if (idx < 0 || idx >= schedule.length) continue;
        if (seen.has(idx)) continue;
        const ev = schedule[idx];
        if (atMs > serverElapsed + 250) continue;
        if (atMs < ev.at - 150 || atMs > ev.until + 150) continue;
        seen.add(idx);
        if (ev.kind === 'mole') score += 1;
        else if (ev.kind === 'bomb') score = Math.max(0, score - 2);
      }
      return { valid: true, correct: score > 0, count: score };
    },
    view(c) {
      return {
        type: 'whack',
        schedule: c.schedule.map((ev) => ({ ...ev })),
      };
    },
  },

  twins: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const total = lvl === 0 ? 12 : (lvl === 1 ? 16 : 20);
      const pool = shuffleWithState(state, TWINS_ICONS).slice(0, total - 1);
      const twinIcon = pool[0];
      const items = shuffleWithState(state, pool.concat([twinIcon]));
      const pair = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i] === twinIcon) pair.push(i);
      }
      return {
        challenge: {
          type: 'twins',
          items,
        },
        answer: {
          type: 'twins',
          pair,
          icon: twinIcon,
        },
        playMs: PLAY_MS,
      };
    },
    validate(value, _usedMs, challenge, answer) {
      const len = (challenge.items && challenge.items.length) || 12;
      if (!Array.isArray(value) || value.length !== 2) return { valid: false };
      const a = value[0];
      const b = value[1];
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || a >= len || b < 0 || b >= len || a === b) {
        return { valid: false };
      }
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const correct = lo === answer.pair[0] && hi === answer.pair[1];
      return { valid: true, correct };
    },
    view(c) {
      return {
        type: 'twins',
        items: c.items.slice(),
      };
    },
  },

  missing: {
    metric: 'speed',
    playMs: LONG_PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const count = lvl === 0 ? 5 : (lvl === 1 ? 6 : 7);
      const before = shuffleWithState(state, TWINS_ICONS).slice(0, count);
      const vanishedIdx = randInt(state, 0, count - 1);
      const vanished = before[vanishedIdx];
      const remaining = before.filter((_, idx) => idx !== vanishedIdx);
      const after = shuffleWithState(state, remaining);
      const distractors = shuffleWithState(state, remaining).slice(0, 3);
      const options = shuffleWithState(state, [vanished].concat(distractors));
      const correctIndex = options.indexOf(vanished);
      return {
        challenge: {
          type: 'missing',
          showMs: 1800,
          before,
          after,
          options,
        },
        answer: {
          type: 'missing',
          vanished,
          correctIndex,
        },
        playMs: LONG_PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 3) {
        return { valid: false };
      }
      return { valid: true, correct: value === answer.correctIndex };
    },
    view(c, playElapsed) {
      const visible = playElapsed < (c.showMs || 1800);
      return {
        type: 'missing',
        showMs: c.showMs,
        before: visible ? c.before.slice() : null,
        after: c.after.slice(),
        options: c.options.slice(),
      };
    },
  },

  rps: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const opp = RPS_MOVES[randInt(state, 0, 2)];
      const goal = lvl === 0 ? 'win' : RPS_GOALS[randInt(state, 0, 2)];
      const correctMove = goal === 'win' ? RPS_BEATS[opp] : (goal === 'lose' ? RPS_LOSES[opp] : opp);
      const options = lvl === 2 ? shuffleWithState(state, RPS_MOVES) : RPS_MOVES.slice();
      const correctIndex = options.indexOf(correctMove);
      return {
        challenge: {
          type: 'rps',
          opp,
          goal,
          options,
        },
        answer: {
          type: 'rps',
          correctMove,
          correctIndex,
        },
        playMs: PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 2) {
        return { valid: false };
      }
      return { valid: true, correct: value === answer.correctIndex };
    },
    view(c) {
      return {
        type: 'rps',
        opp: c.opp,
        goal: c.goal,
        options: c.options.slice(),
      };
    },
  },

  moredots: {
    metric: 'speed',
    playMs: PLAY_MS,
    generate(state) {
      const lvl = levelOf(state);
      const diff = lvl === 0 ? 5 : (lvl === 1 ? 3 : 2);
      const small = lvl === 0 ? randInt(state, 9, 14) : (lvl === 1 ? randInt(state, 12, 18) : randInt(state, 14, 20));
      const large = small + diff;
      const side = randInt(state, 0, 1);
      const leftCount = side === 0 ? large : small;
      const rightCount = side === 1 ? large : small;
      const showMs = lvl === 2 ? 1200 : null;
      return {
        challenge: {
          type: 'moredots',
          showMs,
          left: buildDotField(state, leftCount),
          right: buildDotField(state, rightCount),
        },
        answer: {
          type: 'moredots',
          side,
          leftCount,
          rightCount,
        },
        playMs: PLAY_MS,
      };
    },
    validate(value, _usedMs, _challenge, answer) {
      if (value !== 0 && value !== 1) return { valid: false };
      return { valid: true, correct: value === answer.side };
    },
    view(c, playElapsed) {
      const hasHide = typeof c.showMs === 'number' && c.showMs > 0;
      const visible = !hasHide || playElapsed < c.showMs;
      return {
        type: 'moredots',
        showMs: c.showMs || null,
        left: visible ? c.left.map((d) => ({ ...d })) : null,
        right: visible ? c.right.map((d) => ({ ...d })) : null,
      };
    },
  },
};

function computeRanking(state) {
  const n = state.playerCount || 0;
  const list = [];
  for (let p = 0; p < n; p++) {
    const correctCount = (state.correctCounts && state.correctCounts[p]) || 0;
    const speedCount = state._speedCorrectCounts && state._speedCorrectCounts[p] !== undefined
      ? state._speedCorrectCounts[p]
      : correctCount;
    const totalMs = (state.totalTimeMs && state.totalTimeMs[p]) || 0;
    const avgTimeMs = speedCount > 0 ? Math.round(totalMs / speedCount) : 0;
    list.push({
      player: p,
      score: (state.scores && state.scores[p]) || 0,
      correctCount,
      answeredCount: (state.answeredCounts && state.answeredCounts[p]) || 0,
      avgTimeMs,
    });
  }
  list.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.avgTimeMs !== b.avgTimeMs) {
      if (a.avgTimeMs === 0) return 1;
      if (b.avgTimeMs === 0) return -1;
      return a.avgTimeMs - b.avgTimeMs;
    }
    return a.player - b.player;
  });
  return list;
}

function startRound(state, index) {
  const order = state._roundOrder || [];
  const type = order[index];
  const def = CHALLENGES[type];
  if (!def) {
    finishGame(state);
    return;
  }
  const n = state.playerCount || 2;
  const totalRounds = state.totalRounds || 10;
  const now = Date.now();
  const generated = def.generate(state);

  state.phase = 'intro';
  state.roundIndex = index;
  state.currentRound = index + 1;
  state.challengeType = type;
  state.challenge = generated.challenge;
  state._answer = generated.answer;
  state.playDurationMs = generated.playMs;
  state.isDouble = index >= totalRounds - 3;
  state.phaseStartedAt = now;
  state.playStartedAt = 0;
  let nextDeadline = now + INTRO_MS;
  if (nextDeadline === state.deadline) nextDeadline += 1;
  state.deadline = nextDeadline;
  state.submitted = Array(n).fill(false);
  state.results = Array(n).fill(null);
  state.roundPoints = Array(n).fill(0);
  state.roundRanks = Array(n).fill(null);
}

function enterPlayPhase(state) {
  const now = Date.now();
  let nextDeadline = now + (state.playDurationMs || PLAY_MS);
  if (nextDeadline === state.deadline) nextDeadline += 1;
  state.phase = 'play';
  state.phaseStartedAt = now;
  state.playStartedAt = now;
  state.deadline = nextDeadline;
}

function enterRevealPhase(state) {
  const n = state.playerCount || 0;
  const type = state.challengeType;
  const def = CHALLENGES[type];
  const metric = (def && def.metric) || 'speed';
  const winners = [];

  for (let p = 0; p < n; p++) {
    const res = state.results && state.results[p];
    if (res && res.correct) {
      winners.push({
        player: p,
        ms: typeof res.ms === 'number' ? res.ms : 0,
        count: typeof res.count === 'number' ? res.count : 0,
        diff: typeof res.diff === 'number' ? res.diff : 0,
      });
    }
  }

  winners.sort((a, b) => {
    if (metric === 'count') {
      if (b.count !== a.count) return b.count - a.count;
      return a.player - b.player;
    }
    if (metric === 'diff') {
      if (a.diff !== b.diff) return a.diff - b.diff;
      return a.player - b.player;
    }
    if (a.ms !== b.ms) return a.ms - b.ms;
    return a.player - b.player;
  });

  state.roundPoints = Array(n).fill(0);
  state.roundRanks = Array(n).fill(null);

  let rank = 0;
  for (let i = 0; i < winners.length; i++) {
    const p = winners[i].player;
    if (i === 0) {
      rank = 0;
    } else if (metric === 'count') {
      if (winners[i].count !== winners[i - 1].count) rank = i;
    } else if (metric === 'diff') {
      if (winners[i].diff !== winners[i - 1].diff) rank = i;
    } else {
      rank = i;
    }
    const basePts = RANK_POINTS[rank] !== undefined ? RANK_POINTS[rank] : 1;
    const pts = state.isDouble ? basePts * 2 : basePts;
    state.roundPoints[p] = pts;
    state.roundRanks[p] = rank + 1;
    state.scores[p] = (state.scores[p] || 0) + pts;
    state.correctCounts[p] = (state.correctCounts[p] || 0) + 1;
    if (metric === 'speed') {
      state.totalTimeMs[p] = (state.totalTimeMs[p] || 0) + winners[i].ms;
      if (state._speedCorrectCounts) {
        state._speedCorrectCounts[p] = (state._speedCorrectCounts[p] || 0) + 1;
      }
    }
  }

  state.ranking = computeRanking(state);

  const now = Date.now();
  let nextDeadline = now + REVEAL_MS;
  if (nextDeadline === state.deadline) nextDeadline += 1;
  state.phase = 'reveal';
  state.phaseStartedAt = now;
  state.deadline = nextDeadline;
}

function finishGame(state) {
  state.phase = 'over';
  state.deadline = 0;
  state.ranking = computeRanking(state);
  const scores = state.scores || [];
  if (!scores.length) {
    state.winner = 0;
    state.winners = [0];
    return;
  }
  let maxScore = -Infinity;
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > maxScore) maxScore = scores[i];
  }
  const tied = [];
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] === maxScore) tied.push(i);
  }
  state.winner = tied[0];
  state.winners = tied;
}

exports.createState = () => ({
  phase: 'waiting',
  playerCount: 0,
  totalRounds: 10,
  roundIndex: 0,
  currentRound: 0,
  challengeType: null,
  challenge: null,
  answer: null,
  isDouble: false,
  playDurationMs: PLAY_MS,
  phaseStartedAt: 0,
  playStartedAt: 0,
  deadline: 0,
  submitted: [],
  results: [],
  roundPoints: [],
  roundRanks: [],
  scores: [],
  correctCounts: [],
  answeredCounts: [],
  totalTimeMs: [],
  ranking: [],
  winner: null,
  winners: null,
});

exports.initGame = (state, playerCount) => {
  const n = Math.max(1, Math.min(8, Number(playerCount) || 2));
  const opts = state._options || {};
  const rawRounds = Number(opts.rounds);
  const totalRounds = ROUND_OPTIONS.includes(rawRounds) ? rawRounds : 10;

  const seed = Number.isFinite(Number(opts.seed))
    ? (Number(opts.seed) >>> 0) || 1
    : ((Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0) || 1;

  state._rngSeed = seed;
  state.playerCount = n;
  state.totalRounds = totalRounds;
  state.scores = Array(n).fill(0);
  state.correctCounts = Array(n).fill(0);
  state.answeredCounts = Array(n).fill(0);
  state.totalTimeMs = Array(n).fill(0);
  state._speedCorrectCounts = Array(n).fill(0);
  state.winner = null;
  state.winners = null;
  state._roundOrder = buildRoundOrder(state, totalRounds);

  startRound(state, 0);
  state.ranking = computeRanking(state);
};

exports.handleMove = (data, state, playerIndex) => {
  if (!state || state.winner !== null || state.phase === 'over') return 'g_game_over';
  if (state.phase === 'reveal') return 'rp_reveal_wait';
  if (state.phase !== 'play') return 'rp_not_now';
  if (
    typeof playerIndex !== 'number' ||
    !Number.isInteger(playerIndex) ||
    playerIndex < 0 ||
    playerIndex >= state.playerCount
  ) {
    return 'rp_invalid_player';
  }
  if (!data || typeof data !== 'object') return 'rp_invalid_answer';

  // Allow bots/clients to defer while waiting for reaction / thinking delay
  if (
    data.wait === true ||
    data.pass === true ||
    (Object.keys(data).length === 0 && !state.submitted[playerIndex])
  ) {
    return null;
  }

  if (state.submitted[playerIndex]) return 'rp_already_answered';
  if (data.type !== 'answer') return 'rp_invalid_answer';

  const type = state.challengeType;
  const def = CHALLENGES[type];
  if (!def || !state.challenge || !state._answer) return 'rp_not_now';

  const now = Date.now();
  const playDuration = state.playDurationMs || PLAY_MS;
  const startedAt = state.playStartedAt || now;
  const serverElapsed = Math.max(0, now - startedAt);
  const hasClientMs = typeof data.ms === 'number' && Number.isFinite(data.ms) && data.ms >= 0;
  const clientMs = hasClientMs ? Math.round(data.ms) : serverElapsed;
  const cappedServerElapsed = Math.min(playDuration, serverElapsed);
  const usedMs = Math.max(0, Math.min(clientMs, cappedServerElapsed));

  const verdict = def.validate(data.value, data.ms, state.challenge, state._answer, serverElapsed);
  if (!verdict || !verdict.valid) return 'rp_invalid_answer';

  const finalMs = typeof verdict.usedMs === 'number' ? Math.max(0, verdict.usedMs) : usedMs;
  const storedVal = clonePlain(data.value);

  state.submitted[playerIndex] = true;
  state.answeredCounts[playerIndex] = (state.answeredCounts[playerIndex] || 0) + 1;
  state.results[playerIndex] = {
    value: storedVal,
    ms: finalMs,
    serverMs: serverElapsed,
    correct: Boolean(verdict.correct),
    count: verdict.count !== undefined ? verdict.count : undefined,
    diff: verdict.diff !== undefined ? verdict.diff : undefined,
    early: Boolean(verdict.early),
  };

  if (state.submitted.every(Boolean)) {
    enterRevealPhase(state);
  }

  return null;
};

exports.getPhaseDeadline = (state) => {
  if (!state || state.winner !== null || state.phase === 'over' || state.phase === 'waiting') {
    return 0;
  }
  return state.deadline || 0;
};

exports.onTimeout = (state) => {
  if (!state || state.winner !== null || state.phase === 'over') return;
  if (state.phase === 'intro') {
    enterPlayPhase(state);
  } else if (state.phase === 'play') {
    enterRevealPhase(state);
  } else if (state.phase === 'reveal') {
    const nextIdx = (state.roundIndex || 0) + 1;
    const total = state.totalRounds || (state._roundOrder ? state._roundOrder.length : 10);
    if (nextIdx < total) {
      startRound(state, nextIdx);
    } else {
      finishGame(state);
    }
  }
};

exports.getPendingActors = (state) => {
  if (!state || state.winner !== null || state.phase !== 'play') return [];
  const pending = [];
  const n = state.playerCount || 0;
  for (let p = 0; p < n; p++) {
    if (!state.submitted || !state.submitted[p]) pending.push(p);
  }
  return pending;
};

exports.getCurrentActor = () => -1;
exports.setCurrentActor = () => {};

exports.playerView = (state, playerIndex) => {
  if (!state || typeof state !== 'object') return {};
  const phase = state.phase || 'waiting';
  const n = state.playerCount || 0;
  const isRevealOrOver = phase === 'reveal' || phase === 'over' || state.winner !== null;
  const isPlay = phase === 'play';
  const now = Date.now();
  const playElapsed = isPlay && state.playStartedAt ? Math.max(0, now - state.playStartedAt) : 0;

  let challengeView = null;
  if (state.challenge) {
    if (isRevealOrOver) {
      challengeView = clonePlain(state.challenge);
    } else if (phase === 'intro') {
      challengeView = {
        type: state.challenge.type,
        showMs: state.challenge.showMs,
        length: state.challenge.length,
        size: state.challenge.size,
      };
    } else if (isPlay) {
      const def = CHALLENGES[state.challenge.type];
      challengeView = def && def.view ? def.view(state.challenge, playElapsed) : clonePlain(state.challenge);
    }
  }

  const results = Array.isArray(state.results)
    ? state.results.map((r, idx) => (isRevealOrOver ? clonePlain(r) : idx === playerIndex ? clonePlain(r) : null))
    : [];

  return {
    phase,
    playerCount: n,
    totalRounds: state.totalRounds || 10,
    roundIndex: state.roundIndex || 0,
    currentRound: state.currentRound || 0,
    challengeType: state.challengeType || null,
    challenge: challengeView,
    answer: isRevealOrOver ? clonePlain(state._answer) : null,
    isDouble: Boolean(state.isDouble),
    playDurationMs: state.playDurationMs || PLAY_MS,
    phaseStartedAt: state.phaseStartedAt || 0,
    playStartedAt: state.playStartedAt || 0,
    deadline: state.deadline || 0,
    msLeft: state.deadline ? Math.max(0, state.deadline - Date.now()) : 0, // for clients: their clock may be off
    submitted: Array.isArray(state.submitted) ? state.submitted.slice() : [],
    results,
    myResult:
      typeof playerIndex === 'number' && Array.isArray(state.results) && playerIndex >= 0 && playerIndex < n
        ? clonePlain(state.results[playerIndex])
        : null,
    roundPoints: isRevealOrOver && Array.isArray(state.roundPoints) ? state.roundPoints.slice() : Array(n).fill(0),
    roundRanks: isRevealOrOver && Array.isArray(state.roundRanks) ? state.roundRanks.slice() : Array(n).fill(null),
    scores: Array.isArray(state.scores) ? state.scores.slice() : [],
    correctCounts: Array.isArray(state.correctCounts) ? state.correctCounts.slice() : [],
    answeredCounts: Array.isArray(state.answeredCounts) ? state.answeredCounts.slice() : [],
    totalTimeMs: Array.isArray(state.totalTimeMs) ? state.totalTimeMs.slice() : [],
    ranking: Array.isArray(state.ranking) ? state.ranking.map((r) => ({ ...r })) : [],
    winner: state.winner ?? null,
    winners: Array.isArray(state.winners) ? state.winners.slice() : null,
    _options: state._options ? { ...state._options } : undefined,
  };
};

exports._CHALLENGES = CHALLENGES;
