const { getDifficulty } = require('./lib/difficulty');
const { COLOURS, DIRECTIONS, OPPOSITE_DIR } = require('../games/reflexparty');

const ACCURACY = {
  easy: 0.6,
  normal: 0.8,
  hard: 0.95,
};

const TIME_RANGE = {
  easy: { normal: [2300, 3800], long: [3800, 5600], reaction: [360, 620], taps: [16, 26], whackRate: 0.58 },
  normal: { normal: [1500, 2800], long: [2700, 4400], reaction: [220, 380], taps: [27, 40], whackRate: 0.78 },
  hard: { normal: [900, 1800], long: [1800, 3200], reaction: [130, 240], taps: [40, 55], whackRate: 0.95 },
};

const RPS_BEATS = { rock: 'paper', scissors: 'rock', paper: 'scissors' };
const RPS_LOSES = { rock: 'scissors', scissors: 'paper', paper: 'rock' };

function randInt(lo, hi) {
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

function pickWrongIndex(correctIdx, len) {
  const choices = [];
  for (let i = 0; i < len; i++) {
    if (i !== correctIdx) choices.push(i);
  }
  return choices[Math.floor(Math.random() * choices.length)] ?? 0;
}

function parseMathPrompt(prompt) {
  if (typeof prompt !== 'string') return null;
  const s = prompt.trim();
  let m = /^\?\s*[×x*]\s*(\d+)\s*=\s*(\d+)$/.exec(s);
  if (m) return Number(m[2]) / Number(m[1]);
  m = /^(\d+)\s*[×x*]\s*\?\s*=\s*(\d+)$/.exec(s);
  if (m) return Number(m[2]) / Number(m[1]);

  const expr = s.replace(/\s*=\s*\??\s*$/, '');
  const tokens = expr.match(/\d+|[+\-\u2212×x*÷/]/g);
  if (!tokens || tokens.length < 3 || tokens.length % 2 === 0) return null;

  const nums = [Number(tokens[0])];
  const ops = [];
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i];
    const rhs = Number(tokens[i + 1]);
    if (!Number.isFinite(rhs)) return null;
    if (op === '×' || op === 'x' || op === '*') {
      nums[nums.length - 1] *= rhs;
    } else if (op === '÷' || op === '/') {
      if (rhs === 0) return null;
      nums[nums.length - 1] /= rhs;
    } else {
      ops.push(op);
      nums.push(rhs);
    }
  }
  let acc = nums[0];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i] === '+') acc += nums[i + 1];
    else acc -= nums[i + 1];
  }
  return Number.isFinite(acc) ? Math.round(acc) : null;
}

function parseNumLabel(label) {
  const s = String(label || '').trim();
  const slash = s.indexOf('/');
  if (slash > 0) {
    const num = Number(s.slice(0, slash));
    const den = Number(s.slice(slash + 1));
    return den ? num / den : NaN;
  }
  return Number(s);
}

function findOddIndex(grid) {
  if (!Array.isArray(grid) || !grid.length) return -1;
  const counts = new Map();
  for (let i = 0; i < grid.length; i++) {
    counts.set(grid[i], (counts.get(grid[i]) || 0) + 1);
  }
  for (let i = 0; i < grid.length; i++) {
    if (counts.get(grid[i]) === 1) return i;
  }
  return -1;
}

function findTwinPair(items) {
  if (!Array.isArray(items)) return null;
  const seen = new Map();
  for (let i = 0; i < items.length; i++) {
    if (seen.has(items[i])) return [seen.get(items[i]), i];
    seen.set(items[i], i);
  }
  return null;
}

function computeMoveForChallenge(state, tier, willBeRight, simMs, elapsed, cache, stopwatchTargetVal) {
  const ch = state.challenge;
  const type = (ch && ch.type) || state.challengeType;
  const ans = state._answer || state.answer || null;
  const rng = TIME_RANGE[tier] || TIME_RANGE.normal;

  if (type === 'tapfrenzy') {
    const base = randInt(rng.taps[0], rng.taps[1]);
    const val = willBeRight ? base : Math.max(1, Math.floor(base * 0.55));
    return { type: 'answer', value: val, ms: simMs };
  }

  if (type === 'gogreen') {
    if (willBeRight) {
      return { type: 'answer', value: true, ms: simMs };
    }
    return { type: 'answer', value: true, ms: 40 };
  }

  if (type === 'colourmemory') {
    const seq = (ch && Array.isArray(ch.sequence) && ch.sequence) ||
      (ans && Array.isArray(ans.sequence) && ans.sequence) ||
      cache.sequence;
    const len = (ch && ch.length) || (seq ? seq.length : 4);
    const palette = (ch && Array.isArray(ch.colours) && ch.colours.length) ? ch.colours : COLOURS;

    if (!seq) {
      const guess = [];
      for (let i = 0; i < len; i++) {
        guess.push(palette[Math.floor(Math.random() * palette.length)]);
      }
      return { type: 'answer', value: guess, ms: simMs };
    }

    if (willBeRight) {
      return { type: 'answer', value: seq.slice(), ms: simMs };
    }
    const wrong = seq.slice();
    const flipIdx = Math.floor(Math.random() * wrong.length);
    const alts = palette.filter((c) => c !== wrong[flipIdx]);
    wrong[flipIdx] = alts[Math.floor(Math.random() * alts.length)] || palette[0];
    return { type: 'answer', value: wrong, ms: simMs };
  }

  if (type === 'oddout') {
    const total = (ch && Array.isArray(ch.grid) ? ch.grid.length : 25);
    let oddIdx = -1;
    if (ch && Array.isArray(ch.grid)) {
      oddIdx = findOddIndex(ch.grid);
    }
    if (oddIdx < 0 && ans && typeof ans.oddIndex === 'number') {
      oddIdx = ans.oddIndex;
    }
    if (oddIdx < 0) {
      return { type: 'answer', value: randInt(0, total - 1), ms: simMs };
    }
    const val = willBeRight ? oddIdx : pickWrongIndex(oddIdx, total);
    return { type: 'answer', value: val, ms: simMs };
  }

  if (type === 'quickcount') {
    const opts = (ch && Array.isArray(ch.options)) ? ch.options : [];
    const targetShape = (ch && (ch.target || ch.shape)) || null;
    const liveCount = ch && Array.isArray(ch.items)
      ? (targetShape ? ch.items.filter((it) => it.shape === targetShape).length : ch.items.length)
      : null;
    const count = liveCount ??
      (ans && typeof ans.count === 'number' ? ans.count : null) ??
      cache.count;
    let correctIdx = -1;
    if (typeof count === 'number' && opts.length) {
      correctIdx = opts.indexOf(count);
    } else if (ans && typeof ans.correctIndex === 'number') {
      correctIdx = ans.correctIndex;
    }
    if (correctIdx < 0) {
      return { type: 'answer', value: randInt(0, Math.max(0, opts.length - 1)), ms: simMs };
    }
    const val = willBeRight ? correctIdx : pickWrongIndex(correctIdx, opts.length || 4);
    return { type: 'answer', value: val, ms: simMs };
  }

  if (type === 'mentalmaths') {
    const opts = (ch && Array.isArray(ch.options)) ? ch.options : [];
    const evalVal = ch ? parseMathPrompt(ch.prompt) : null;
    let correctIdx = evalVal !== null ? opts.indexOf(evalVal) : -1;
    if (correctIdx < 0 && ans && typeof ans.correctIndex === 'number') {
      correctIdx = ans.correctIndex;
    }
    if (correctIdx < 0) {
      return { type: 'answer', value: randInt(0, Math.max(0, opts.length - 1)), ms: simMs };
    }
    const val = willBeRight ? correctIdx : pickWrongIndex(correctIdx, opts.length || 4);
    return { type: 'answer', value: val, ms: simMs };
  }

  if (type === 'numberorder') {
    const correctSeq = (ch && Array.isArray(ch.numbers))
      ? ch.numbers.slice().sort((a, b) => a - b)
      : (ans && Array.isArray(ans.sequence) ? ans.sequence.slice() : [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    if (willBeRight) {
      return { type: 'answer', value: correctSeq, ms: simMs };
    }
    const wrong = correctSeq.slice();
    const idx = randInt(0, Math.max(0, wrong.length - 2));
    const tmp = wrong[idx];
    wrong[idx] = wrong[idx + 1];
    wrong[idx + 1] = tmp;
    return { type: 'answer', value: wrong, ms: simMs };
  }

  if (type === 'arrow') {
    let correctDir = null;
    if (ch && ch.dir) {
      correctDir = ch.reverse ? OPPOSITE_DIR[ch.dir] : ch.dir;
    } else if (ans && ans.correctDir) {
      correctDir = ans.correctDir;
    }
    if (!correctDir) {
      return { type: 'answer', value: DIRECTIONS[randInt(0, 3)], ms: simMs };
    }
    if (willBeRight) {
      return { type: 'answer', value: correctDir, ms: simMs };
    }
    const others = DIRECTIONS.filter((d) => d !== correctDir);
    return { type: 'answer', value: others[Math.floor(Math.random() * others.length)], ms: simMs };
  }

  if (type === 'stroop') {
    const opts = (ch && Array.isArray(ch.options)) ? ch.options : [];
    const target = ch ? (ch.mode === 'ink' ? ch.ink : ch.word) : null;
    let correctIdx = target ? opts.indexOf(target) : -1;
    if (correctIdx < 0 && ans && typeof ans.correctIndex === 'number') {
      correctIdx = ans.correctIndex;
    }
    if (correctIdx < 0) {
      return { type: 'answer', value: randInt(0, Math.max(0, opts.length - 1)), ms: simMs };
    }
    const val = willBeRight ? correctIdx : pickWrongIndex(correctIdx, opts.length || 4);
    return { type: 'answer', value: val, ms: simMs };
  }

  if (type === 'stopwatch') {
    const val = Math.min(Math.max(0, stopwatchTargetVal), Math.max(0, Math.round(elapsed + 180)));
    return { type: 'answer', value: val, ms: val };
  }

  if (type === 'biggest') {
    const cards = (ch && Array.isArray(ch.cards)) ? ch.cards : [];
    let bestIdx = -1;
    let bestVal = -Infinity;
    for (let i = 0; i < cards.length; i++) {
      const v = parseNumLabel(cards[i].label);
      if (Number.isFinite(v) && v > bestVal) {
        bestVal = v;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 && ans && typeof ans.correctIndex === 'number') bestIdx = ans.correctIndex;
    if (bestIdx < 0) return { type: 'answer', value: randInt(0, 5), ms: simMs };
    const val = willBeRight ? bestIdx : pickWrongIndex(bestIdx, cards.length || 6);
    return { type: 'answer', value: val, ms: simMs };
  }

  if (type === 'whack') {
    const schedule = (ch && Array.isArray(ch.schedule)) ? ch.schedule : [];
    const hits = [];
    const rate = willBeRight ? rng.whackRate : 0.2;
    for (let i = 0; i < schedule.length; i++) {
      const ev = schedule[i];
      if (ev.at > elapsed) continue;
      const atMs = Math.min(elapsed, Math.round(ev.at + Math.min(ev.until - ev.at, 260)));
      if (ev.kind === 'mole') {
        if (Math.random() < rate) hits.push([i, atMs]);
      } else if (ev.kind === 'bomb') {
        if (!willBeRight && Math.random() < 0.35) hits.push([i, atMs]);
        else if (tier === 'easy' && Math.random() < 0.15) hits.push([i, atMs]);
      }
    }
    if (willBeRight && hits.length === 0) {
      for (let i = 0; i < schedule.length; i++) {
        const ev = schedule[i];
        if (ev.kind === 'mole' && ev.at <= elapsed) {
          hits.push([i, Math.min(elapsed, ev.at + 120)]);
          break;
        }
      }
    }
    return { type: 'answer', value: hits, ms: simMs };
  }

  if (type === 'twins') {
    const items = (ch && Array.isArray(ch.items)) ? ch.items : [];
    const pair = findTwinPair(items) || (ans && Array.isArray(ans.pair) ? ans.pair.slice() : null);
    if (!pair || pair.length !== 2) {
      return { type: 'answer', value: [0, 1], ms: simMs };
    }
    if (willBeRight) {
      return { type: 'answer', value: pair, ms: simMs };
    }
    let wrongA = 0;
    let wrongB = 1;
    if (items.length >= 2) {
      for (let i = 0; i < items.length; i++) {
        if (items[i] !== items[0]) {
          wrongA = 0;
          wrongB = i;
          break;
        }
      }
    }
    return { type: 'answer', value: [wrongA, wrongB], ms: simMs };
  }

  if (type === 'missing') {
    const opts = (ch && Array.isArray(ch.options)) ? ch.options : [];
    const before = (ch && Array.isArray(ch.before) && ch.before) || cache.before || null;
    const after = (ch && Array.isArray(ch.after)) ? ch.after : [];
    let correctIdx = -1;
    if (before && after.length) {
      const afterSet = new Set(after);
      const vanished = before.find((x) => !afterSet.has(x));
      if (vanished) correctIdx = opts.indexOf(vanished);
    }
    if (correctIdx < 0 && ans && typeof ans.correctIndex === 'number') {
      correctIdx = ans.correctIndex;
    }
    if (correctIdx < 0) {
      return { type: 'answer', value: randInt(0, Math.max(0, opts.length - 1)), ms: simMs };
    }
    const val = willBeRight ? correctIdx : pickWrongIndex(correctIdx, opts.length || 4);
    return { type: 'answer', value: val, ms: simMs };
  }

  if (type === 'rps') {
    const opts = (ch && Array.isArray(ch.options)) ? ch.options : ['rock', 'scissors', 'paper'];
    let correctIdx = -1;
    if (ch && ch.opp && ch.goal) {
      const move = ch.goal === 'win'
        ? RPS_BEATS[ch.opp]
        : (ch.goal === 'lose' ? RPS_LOSES[ch.opp] : ch.opp);
      correctIdx = opts.indexOf(move);
    }
    if (correctIdx < 0 && ans && typeof ans.correctIndex === 'number') {
      correctIdx = ans.correctIndex;
    }
    if (correctIdx < 0) {
      return { type: 'answer', value: randInt(0, 2), ms: simMs };
    }
    const val = willBeRight ? correctIdx : pickWrongIndex(correctIdx, opts.length || 3);
    return { type: 'answer', value: val, ms: simMs };
  }

  if (type === 'moredots') {
    let side = null;
    if (ch && Array.isArray(ch.left) && Array.isArray(ch.right)) {
      side = ch.left.length > ch.right.length ? 0 : 1;
    } else if (typeof cache.side === 'number') {
      side = cache.side;
    } else if (ans && typeof ans.side === 'number') {
      side = ans.side;
    }
    if (side === null) {
      return { type: 'answer', value: randInt(0, 1), ms: simMs };
    }
    return { type: 'answer', value: willBeRight ? side : (1 - side), ms: simMs };
  }

  return {};
}

exports.name = 'reflexparty';

exports.createBot = (playerIndex) => {
  let trackedKey = null;
  let targetDelayMs = 0;
  let plannedSimMs = 0;
  let plannedStopwatchVal = 3000;
  let plannedRight = true;
  let plannedMove = null;
  let cache = {};
  let polls = 0;
  let lastPollAt = 0;

  return {
    playerIndex,
    getMove(state, idx) {
      const p = typeof idx === 'number' ? idx : playerIndex;
      if (!state || state.winner !== null || state.phase !== 'play') return {};
      if (Array.isArray(state.submitted) && state.submitted[p]) return {};

      const ch = state.challenge;
      const type = (ch && ch.type) || state.challengeType;
      const rKey = `${state.currentRound || 0}:${state.playStartedAt || 0}:${type || ''}`;
      const now = Date.now();

      if (rKey !== trackedKey) {
        trackedKey = rKey;
        polls = 0;
        lastPollAt = now;
        cache = {};

        const rawDiff = getDifficulty(state);
        const tier = ACCURACY[rawDiff] ? rawDiff : 'normal';
        const rng = TIME_RANGE[tier];
        const acc = ACCURACY[tier];
        plannedRight = Math.random() < acc;

        const playMs = state.playDurationMs || 5000;
        if (type === 'gogreen') {
          const delayMs = (ch && typeof ch.delayMs === 'number') ? ch.delayMs : 2500;
          plannedSimMs = randInt(rng.reaction[0], rng.reaction[1]);
          if (plannedRight) {
            targetDelayMs = Math.min(playMs - 250, delayMs + plannedSimMs);
          } else {
            targetDelayMs = Math.max(400, delayMs - randInt(200, 700));
          }
        } else if (type === 'tapfrenzy') {
          targetDelayMs = randInt(2800, 4100);
          plannedSimMs = targetDelayMs;
        } else if (type === 'whack') {
          targetDelayMs = randInt(3600, 4350);
          plannedSimMs = targetDelayMs;
        } else if (type === 'stopwatch') {
          const tMs = (ch && typeof ch.targetMs === 'number') ? ch.targetMs : 3000;
          if (plannedRight) {
            const spread = tier === 'easy' ? 450 : (tier === 'normal' ? 280 : 110);
            plannedStopwatchVal = Math.max(500, tMs + randInt(-spread, spread));
          } else {
            plannedStopwatchVal = Math.max(300, tMs - randInt(820, 1200));
          }
          targetDelayMs = Math.min(playMs - 300, Math.max(400, plannedStopwatchVal));
          plannedSimMs = plannedStopwatchVal;
        } else if (type === 'colourmemory' || type === 'numberorder' || type === 'missing') {
          const minWait = type === 'missing' ? 2000 : (type === 'colourmemory' ? 2200 : rng.long[0] - 600);
          const lo = Math.max(minWait, rng.long[0] - 800);
          const hi = Math.min(playMs - 900, rng.long[1] - 400);
          targetDelayMs = randInt(Math.max(1200, lo), Math.max(Math.max(1500, lo + 100), hi));
          plannedSimMs = randInt(rng.long[0], rng.long[1]);
        } else {
          targetDelayMs = randInt(rng.normal[0], Math.min(playMs - 900, rng.normal[1]));
          plannedSimMs = randInt(rng.normal[0], rng.normal[1]);
        }
        plannedMove = null;
      }

      // Cache visible transient info before it hides after showMs
      if (ch) {
        if (Array.isArray(ch.sequence) && ch.sequence.length) {
          cache.sequence = ch.sequence.slice();
        }
        if (Array.isArray(ch.items) && type === 'quickcount') {
          const targetShape = ch.target || ch.shape;
          cache.count = targetShape
            ? ch.items.filter((it) => it.shape === targetShape).length
            : ch.items.length;
        }
        if (Array.isArray(ch.before) && ch.before.length) {
          cache.before = ch.before.slice();
        }
        if (Array.isArray(ch.left) && Array.isArray(ch.right)) {
          cache.side = ch.left.length > ch.right.length ? 0 : 1;
        }
      }

      polls += 1;
      const pollGap = now - lastPollAt;
      lastPollAt = now;

      const startedAt = state.playStartedAt || now;
      const elapsed = now - startedAt;
      const playMs = state.playDurationMs || 5000;

      const nearDeadline = type === 'gogreen' && plannedRight
        ? elapsed >= ((ch && ch.delayMs) || 2500) + 90 && playMs - elapsed < 2200
        : false;

      if (elapsed < targetDelayMs && !nearDeadline) {
        if (polls < 3 || pollGap >= 50) {
          return {};
        }
      }

      const tier = ACCURACY[getDifficulty(state)] ? getDifficulty(state) : 'normal';
      if (!plannedMove) {
        plannedMove = computeMoveForChallenge(state, tier, plannedRight, plannedSimMs, elapsed, cache, plannedStopwatchVal);
      }
      return plannedMove;
    },
  };
};
