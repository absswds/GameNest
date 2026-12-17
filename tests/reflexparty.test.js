const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const rp = require('../games/reflexparty');
const botMod = require('../bots/reflexparty');

function startGame(n = 3, opts = {}) {
  const s = rp.createState();
  s._options = opts;
  rp.initGame(s, n);
  return s;
}

function advanceToPlay(s) {
  if (s.phase === 'intro') {
    rp.onTimeout(s);
  }
  assert.equal(s.phase, 'play');
}

function evalMathPrompt(prompt) {
  const s = String(prompt).trim();
  let m = /^\?\s*×\s*(\d+)\s*=\s*(\d+)$/.exec(s);
  if (m) return Number(m[2]) / Number(m[1]);
  m = /^(\d+)\s*×\s*\?\s*=\s*(\d+)$/.exec(s);
  if (m) return Number(m[2]) / Number(m[1]);

  const expr = s.replace(/\s*=\s*\?\s*$/, '');
  const tokens = expr.match(/\d+|[+\-×÷]/g);
  assert.ok(tokens && tokens.length >= 3, 'valid tokens in ' + prompt);
  const nums = [Number(tokens[0])];
  const ops = [];
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i];
    const rhs = Number(tokens[i + 1]);
    if (op === '×') nums[nums.length - 1] *= rhs;
    else if (op === '÷') nums[nums.length - 1] /= rhs;
    else {
      ops.push(op);
      nums.push(rhs);
    }
  }
  let acc = nums[0];
  for (let i = 0; i < ops.length; i++) {
    acc = ops[i] === '+' ? acc + nums[i + 1] : acc - nums[i + 1];
  }
  return acc;
}

function parseNumLabel(label) {
  const s = String(label);
  const slash = s.indexOf('/');
  if (slash > 0) return Number(s.slice(0, slash)) / Number(s.slice(slash + 1));
  return Number(s);
}

function solveFromServerState(s) {
  const type = s.challengeType;
  const ch = s.challenge;
  const ans = s._answer;
  if (type === 'tapfrenzy') return { type: 'answer', value: 30, ms: 4000 };
  if (type === 'gogreen') return { type: 'answer', value: true, ms: 220 };
  if (type === 'colourmemory') return { type: 'answer', value: ans.sequence.slice(), ms: 3000 };
  if (type === 'oddout') return { type: 'answer', value: ans.oddIndex, ms: 1500 };
  if (type === 'quickcount') return { type: 'answer', value: ans.correctIndex, ms: 2000 };
  if (type === 'mentalmaths') return { type: 'answer', value: ans.correctIndex, ms: 1800 };
  if (type === 'numberorder') return { type: 'answer', value: ans.sequence.slice(), ms: 3500 };
  if (type === 'arrow') return { type: 'answer', value: ans.correctDir, ms: 1200 };
  if (type === 'stroop') return { type: 'answer', value: ans.correctIndex, ms: 1200 };
  if (type === 'stopwatch') return { type: 'answer', value: ans.targetMs, ms: ans.targetMs };
  if (type === 'biggest') return { type: 'answer', value: ans.correctIndex, ms: 1400 };
  if (type === 'whack') {
    const hits = [];
    for (let i = 0; i < ch.schedule.length; i++) {
      if (ch.schedule[i].kind === 'mole') hits.push([i, ch.schedule[i].at + 50]);
    }
    return { type: 'answer', value: hits, ms: 6500 };
  }
  if (type === 'twins') return { type: 'answer', value: ans.pair.slice(), ms: 1800 };
  if (type === 'missing') return { type: 'answer', value: ans.correctIndex, ms: 2500 };
  if (type === 'rps') return { type: 'answer', value: ans.correctIndex, ms: 1200 };
  if (type === 'moredots') return { type: 'answer', value: ans.side, ms: 1300 };
  throw new Error('unknown challenge: ' + type);
}

function wrongFromServerState(s) {
  const type = s.challengeType;
  const ch = s.challenge;
  const ans = s._answer;
  if (type === 'tapfrenzy') return { type: 'answer', value: 0, ms: 4000 };
  if (type === 'gogreen') return { type: 'answer', value: true, ms: 30 };
  if (type === 'colourmemory') {
    const seq = ans.sequence.slice();
    seq[0] = seq[0] === 'red' ? 'blue' : 'red';
    return { type: 'answer', value: seq, ms: 3000 };
  }
  if (type === 'oddout') return { type: 'answer', value: (ans.oddIndex + 1) % ch.grid.length, ms: 1500 };
  if (type === 'quickcount') return { type: 'answer', value: (ans.correctIndex + 1) % 4, ms: 2000 };
  if (type === 'mentalmaths') return { type: 'answer', value: (ans.correctIndex + 1) % 4, ms: 1800 };
  if (type === 'numberorder') {
    const wrong = ans.sequence.slice();
    const tmp = wrong[0];
    wrong[0] = wrong[1];
    wrong[1] = tmp;
    return { type: 'answer', value: wrong, ms: 3500 };
  }
  if (type === 'arrow') return { type: 'answer', value: ans.correctDir === 'up' ? 'down' : 'up', ms: 1200 };
  if (type === 'stroop') return { type: 'answer', value: (ans.correctIndex + 1) % 4, ms: 1200 };
  if (type === 'stopwatch') return { type: 'answer', value: Math.max(0, ans.targetMs - 1000), ms: 1000 };
  if (type === 'biggest') return { type: 'answer', value: (ans.correctIndex + 1) % 6, ms: 1400 };
  if (type === 'whack') return { type: 'answer', value: [], ms: 6500 };
  if (type === 'twins') {
    const pair = ans.pair[0] === 0 && ans.pair[1] === 1 ? [0, 2] : [0, 1];
    return { type: 'answer', value: pair, ms: 1800 };
  }
  if (type === 'missing') return { type: 'answer', value: (ans.correctIndex + 1) % 4, ms: 2500 };
  if (type === 'rps') return { type: 'answer', value: (ans.correctIndex + 1) % 3, ms: 1200 };
  if (type === 'moredots') return { type: 'answer', value: 1 - ans.side, ms: 1300 };
  throw new Error('unknown challenge: ' + type);
}

function setSimulatedPlayElapsed(s, ms) {
  s.playStartedAt = Date.now() - ms;
}

describe('reflexparty options, levelOf, and 15-round non-repeating order', () => {
  it('reads rounds and difficulty via levelOf (missing=normal, nightmare=hard)', () => {
    assert.equal(rp.CHALLENGE_TYPES.length, 16);
    assert.equal(rp.levelOf({}), 1);
    assert.equal(rp.levelOf({ _options: { difficulty: 'easy' } }), 0);
    assert.equal(rp.levelOf({ _options: { difficulty: 'normal' } }), 1);
    assert.equal(rp.levelOf({ _options: { difficulty: 'hard' } }), 2);
    assert.equal(rp.levelOf({ _options: { difficulty: 'nightmare' } }), 2);

    const def = startGame(2);
    assert.equal(def.totalRounds, 10);
    assert.equal(def.phase, 'intro');

    for (const r of [5, 10, 15]) {
      const s = startGame(4, { rounds: r });
      assert.equal(s.totalRounds, r);
    }
    const invalid = startGame(2, { rounds: 99 });
    assert.equal(invalid.totalRounds, 10);
  });

  it('never repeats a challenge type in 15-round games and constrains hard last-3 doubles', () => {
    for (const diff of ['easy', 'normal', 'hard', 'nightmare']) {
      for (let seed = 1; seed <= 40; seed++) {
        const s = startGame(2, { rounds: 15, difficulty: diff, seed });
        const seen = [];
        for (let r = 0; r < 15; r++) {
          seen.push(s.challengeType);
          if (diff === 'hard' || diff === 'nightmare') {
            if (r >= 12) {
              assert.ok(rp.HARD_DOUBLE_TYPES.includes(s.challengeType), `${diff} round ${r} should be in HARD_DOUBLE_TYPES`);
            }
          }
          rp.onTimeout(s); // intro -> play
          rp.onTimeout(s); // play -> reveal
          rp.onTimeout(s); // reveal -> next
        }
        assert.equal(new Set(seen).size, 15, `no repeated type in 15 rounds (${diff}, seed ${seed})`);
        assert.equal(s.phase, 'over');
      }
    }
  });
});

describe('reflexparty all 16 types x 3 levels x 200 seeds', () => {
  const LEVELS = ['easy', 'normal', 'hard'];
  const FORBIDDEN_PLAY_KEYS = [
    'answerVal', 'correctIndex', 'oddIndex', 'correctDir',
    'maxLabel', 'pair', 'vanished', 'correctMove',
    'side', 'leftCount', 'rightCount', 'totalMoles',
  ];

  it('generates valid, private, JSON-serialisable challenges across all types, levels, and 200 seeds', () => {
    for (const type of rp.CHALLENGE_TYPES) {
      const def = rp._CHALLENGES[type];
      assert.ok(def, `challenge def exists for ${type}`);

      for (let lvlIdx = 0; lvlIdx < LEVELS.length; lvlIdx++) {
        const difficulty = LEVELS[lvlIdx];
        for (let seed = 1; seed <= 200; seed++) {
          const s = rp.createState();
          s._options = { rounds: 5, difficulty, seed };
          rp.initGame(s, 2);
          s._roundOrder = [type];
          // Force round 0 to `type` deterministically using seeded state
          const gen = def.generate(s);
          s.challengeType = type;
          s.challenge = gen.challenge;
          s._answer = gen.answer;
          s.playDurationMs = gen.playMs;
          s.phase = 'play';
          s.playStartedAt = Date.now();

          // JSON-serialisable
          const chCopy = JSON.parse(JSON.stringify(s.challenge));
          const ansCopy = JSON.parse(JSON.stringify(s._answer));
          assert.deepEqual(chCopy, s.challenge);
          assert.deepEqual(ansCopy, s._answer);

          // playerView in play has no answer fields
          const pv = rp.playerView(s, 0);
          assert.equal(pv.answer, null);
          assert.equal(pv._answer, undefined);
          assert.equal(pv._rngSeed, undefined);
          assert.deepEqual(JSON.parse(JSON.stringify(pv)), pv);
          for (const fk of FORBIDDEN_PLAY_KEYS) {
            assert.equal(pv.challenge[fk], undefined, `${type} ${difficulty} should not expose ${fk}`);
          }

          // Specific invariants
          if (type === 'mentalmaths') {
            assert.equal(s.challenge.options.length, 4);
            assert.equal(new Set(s.challenge.options).size, 4, '4 distinct options');
            for (const opt of s.challenge.options) {
              assert.ok(Number.isInteger(opt) && opt > 0, `option ${opt} must be positive int`);
            }
            const evaluated = evalMathPrompt(s.challenge.prompt);
            assert.equal(evaluated, s._answer.answerVal, `${s.challenge.prompt} -> ${s._answer.answerVal}`);
            assert.equal(s.challenge.options[s._answer.correctIndex], s._answer.answerVal);
          } else if (type === 'oddout') {
            const expectedSize = lvlIdx === 0 ? 4 : (lvlIdx === 1 ? 5 : 6);
            assert.equal(s.challenge.size, expectedSize);
            assert.equal(s.challenge.grid.length, expectedSize * expectedSize);
            const ones = s.challenge.grid.filter((v) => v === 1).length;
            const zeros = s.challenge.grid.filter((v) => v === 0).length;
            assert.equal(ones, 1);
            assert.equal(zeros, expectedSize * expectedSize - 1);
            assert.equal(s.challenge.grid[s._answer.oddIndex], 1);
            assert.notEqual(JSON.stringify(s.challenge.base), JSON.stringify(s.challenge.odd));
          } else if (type === 'biggest') {
            const vals = s.challenge.cards.map((c) => parseNumLabel(c.label));
            const maxVal = Math.max(...vals);
            const maxMatches = vals.filter((v) => Math.abs(v - maxVal) < 1e-6);
            assert.equal(maxMatches.length, 1, 'biggest must have unique maximum');
            assert.equal(vals[s._answer.correctIndex], maxVal);
          } else if (type === 'twins') {
            const expectedLen = lvlIdx === 0 ? 12 : (lvlIdx === 1 ? 16 : 20);
            assert.equal(s.challenge.items.length, expectedLen);
            const counts = new Map();
            for (const it of s.challenge.items) counts.set(it, (counts.get(it) || 0) + 1);
            const twos = Array.from(counts.values()).filter((c) => c === 2);
            const ones = Array.from(counts.values()).filter((c) => c === 1);
            assert.equal(twos.length, 1);
            assert.equal(ones.length, expectedLen - 2);
          } else if (type === 'moredots') {
            const expectedDiff = lvlIdx === 0 ? 5 : (lvlIdx === 1 ? 3 : 2);
            const diff = Math.abs(s.challenge.left.length - s.challenge.right.length);
            assert.equal(diff, expectedDiff);
            assert.equal(s._answer.side, s.challenge.left.length > s.challenge.right.length ? 0 : 1);
          } else if (type === 'quickcount') {
            const targetCount = s.challenge.items.filter((it) => it.shape === s.challenge.target).length;
            assert.equal(targetCount, s._answer.count);
          }

          // Transient showMs hiding in playerView
          if (type === 'colourmemory' || type === 'quickcount' || type === 'missing' || (type === 'moredots' && lvlIdx === 2)) {
            setSimulatedPlayElapsed(s, s.challenge.showMs + 150);
            const hiddenPv = rp.playerView(s, 0);
            if (type === 'colourmemory') assert.equal(hiddenPv.challenge.sequence, null);
            if (type === 'quickcount') assert.equal(hiddenPv.challenge.items, null);
            if (type === 'missing') assert.equal(hiddenPv.challenge.before, null);
            if (type === 'moredots') {
              assert.equal(hiddenPv.challenge.left, null);
              assert.equal(hiddenPv.challenge.right, null);
            }
          }

          // Correct vs wrong validation
          const simMs = type === 'gogreen'
            ? s.challenge.delayMs + 300
            : (type === 'whack' ? 6800 : (type === 'stopwatch' ? s.challenge.targetMs + 100 : 2500));
          setSimulatedPlayElapsed(s, simMs);

          const goodMove = solveFromServerState(s);
          const badMove = wrongFromServerState(s);

          const goodRes = def.validate(goodMove.value, goodMove.ms, s.challenge, s._answer, simMs);
          assert.equal(goodRes.valid, true, `${type} good valid`);
          assert.equal(goodRes.correct, true, `${type} good correct`);

          const badRes = def.validate(badMove.value, badMove.ms, s.challenge, s._answer, simMs);
          assert.equal(badRes.valid, true, `${type} bad valid`);
          assert.equal(badRes.correct, false, `${type} bad wrong`);
        }
      }
    }
  });
});

describe('reflexparty validation, stopwatch closeness, whack bombs, and guards', () => {
  it('refuses moves outside play, enforces one answer per round, and returns string error keys', () => {
    const s = startGame(2, { rounds: 5, seed: 7 });
    assert.equal(s.phase, 'intro');
    const introErr = rp.handleMove({ type: 'answer', value: 10, ms: 100 }, s, 0);
    assert.equal(typeof introErr, 'string');
    assert.equal(introErr, 'rp_not_now');

    advanceToPlay(s);
    setSimulatedPlayElapsed(s, 4500);

    assert.equal(rp.handleMove({ type: 'other' }, s, 0), 'rp_invalid_answer');
    assert.equal(rp.handleMove({ type: 'answer', value: 10, ms: 100 }, s, 9), 'rp_invalid_player');

    const move0 = solveFromServerState(s);
    assert.equal(rp.handleMove(move0, s, 0), null);
    assert.equal(rp.handleMove(move0, s, 0), 'rp_already_answered');

    assert.equal(rp.handleMove(solveFromServerState(s), s, 1), null);
    assert.equal(s.phase, 'reveal');
    assert.equal(rp.handleMove(move0, s, 0), 'rp_reveal_wait');
  });

  it('ranks stopwatch by closeness with ties, rejects > serverElapsed+250, and omits from avgTimeMs', () => {
    const s = startGame(4, { rounds: 5, seed: 11 });
    const def = rp._CHALLENGES.stopwatch;
    const gen = def.generate(s);
    s.challengeType = 'stopwatch';
    s.challenge = gen.challenge;
    s._answer = gen.answer;
    s.playDurationMs = gen.playMs;
    s.isDouble = false;
    s.phase = 'play';
    const tMs = s._answer.targetMs;

    // Reject value larger than serverElapsed + 250
    setSimulatedPlayElapsed(s, 1000);
    assert.equal(rp.handleMove({ type: 'answer', value: 1500, ms: 1500 }, s, 0), 'rp_invalid_answer');

    // P0: diff 100, P1: diff 50, P2: diff 50 (tied 1st!), P3: diff 800 (>700 -> wrong)
    setSimulatedPlayElapsed(s, tMs + 500);
    assert.equal(rp.handleMove({ type: 'answer', value: tMs + 100, ms: tMs + 100 }, s, 0), null);
    assert.equal(rp.handleMove({ type: 'answer', value: tMs - 50, ms: tMs - 50 }, s, 1), null);
    assert.equal(rp.handleMove({ type: 'answer', value: tMs + 50, ms: tMs + 50 }, s, 2), null);
    assert.equal(rp.handleMove({ type: 'answer', value: tMs - 800, ms: tMs - 800 }, s, 3), null);

    assert.equal(s.phase, 'reveal');
    assert.deepEqual(s.roundRanks, [3, 1, 1, null]);
    assert.deepEqual(s.roundPoints, [6, 10, 10, 0]);
    assert.deepEqual(s.totalTimeMs, [0, 0, 0, 0], 'diff rounds do not add to totalTimeMs');
  });

  it('whack counts bombs (-2 floored at 0) and ignores duplicate or out-of-window hits', () => {
    const s = startGame(3, { rounds: 5, seed: 12 });
    const def = rp._CHALLENGES.whack;
    const gen = def.generate(s);
    s.challengeType = 'whack';
    s.challenge = gen.challenge;
    s._answer = gen.answer;
    s.playDurationMs = gen.playMs;
    s.isDouble = false;
    s.phase = 'play';
    setSimulatedPlayElapsed(s, 6800);

    const moles = [];
    const bombs = [];
    s.challenge.schedule.forEach((ev, idx) => {
      if (ev.kind === 'mole') moles.push({ idx, ev });
      else bombs.push({ idx, ev });
    });
    assert.ok(moles.length >= 4);
    assert.ok(bombs.length >= 1);

    // P0 hits 3 moles, duplicates mole[0], and hits mole[3] outside window -> count = 3
    const p0Hits = [
      [moles[0].idx, moles[0].ev.at],
      [moles[0].idx, moles[0].ev.at + 20], // duplicate ignored
      [moles[1].idx, moles[1].ev.at - 140], // inside -150 tolerance -> valid
      [moles[2].idx, moles[2].ev.until + 140], // inside +150 tolerance -> valid
      [moles[3].idx, moles[3].ev.until + 200], // outside window -> ignored
    ];
    assert.equal(rp.handleMove({ type: 'answer', value: p0Hits, ms: 6800 }, s, 0), null);
    assert.equal(s.results[0].count, 3);

    // P1 hits 3 moles + 1 bomb -> 3 - 2 = 1
    const p1Hits = [
      [moles[0].idx, moles[0].ev.at],
      [moles[1].idx, moles[1].ev.at],
      [moles[2].idx, moles[2].ev.at],
      [bombs[0].idx, bombs[0].ev.at],
    ];
    assert.equal(rp.handleMove({ type: 'answer', value: p1Hits, ms: 6800 }, s, 1), null);
    assert.equal(s.results[1].count, 1);

    // P2 hits only 1 bomb -> floored at 0 (not negative, correct=false)
    const p2Hits = [[bombs[0].idx, bombs[0].ev.at]];
    assert.equal(rp.handleMove({ type: 'answer', value: p2Hits, ms: 6800 }, s, 2), null);
    assert.equal(s.results[2].count, 0);
    assert.equal(s.results[2].correct, false);

    assert.equal(s.phase, 'reveal');
    assert.deepEqual(s.roundPoints, [10, 8, 0]);
    assert.deepEqual(s.totalTimeMs, [0, 0, 0], 'count rounds do not add to totalTimeMs');
  });

  it('fails early tap and <80ms claims in go-green, and caps tapfrenzy at 60', () => {
    let ggSeed = 1;
    while (ggSeed < 200) {
      const probe = startGame(3, { rounds: 5, seed: ggSeed });
      if (probe.challengeType === 'gogreen') break;
      ggSeed++;
    }
    const s = startGame(3, { rounds: 5, seed: ggSeed });
    assert.equal(s.challengeType, 'gogreen');
    advanceToPlay(s);

    s.playStartedAt = Date.now() - (s.challenge.delayMs - 300);
    assert.equal(rp.handleMove({ type: 'answer', value: true, ms: 200 }, s, 0), null);
    assert.equal(s.results[0].correct, false);
    assert.equal(s.results[0].early, true);

    s.playStartedAt = Date.now() - (s.challenge.delayMs + 400);
    assert.equal(rp.handleMove({ type: 'answer', value: true, ms: 50 }, s, 1), null);
    assert.equal(s.results[1].correct, false);
    assert.equal(s.results[1].early, true);

    assert.equal(rp.handleMove({ type: 'answer', value: true, ms: 250 }, s, 2), null);
    assert.equal(s.results[2].correct, true);
    assert.equal(s.phase, 'reveal');
    assert.deepEqual(s.roundPoints, [0, 0, 10]);

    let tfSeed = 1;
    while (tfSeed < 200) {
      const probe = startGame(2, { rounds: 5, seed: tfSeed });
      if (probe.challengeType === 'tapfrenzy') break;
      tfSeed++;
    }
    const tf = startGame(2, { rounds: 5, seed: tfSeed });
    assert.equal(tf.challengeType, 'tapfrenzy');
    advanceToPlay(tf);
    setSimulatedPlayElapsed(tf, 4800);
    assert.equal(rp.handleMove({ type: 'answer', value: 999, ms: 4800 }, tf, 0), null);
    assert.equal(tf.results[0].count, 60);
    assert.equal(rp.handleMove({ type: 'answer', value: 45, ms: 4800 }, tf, 1), null);
    assert.deepEqual(tf.roundPoints, [10, 8]);
  });

  it('clamps client ms with server elapsed so clients cannot claim impossible speed', () => {
    let mmSeed = 1;
    while (mmSeed < 200) {
      const probe = startGame(2, { rounds: 5, seed: mmSeed });
      if (probe.challengeType === 'mentalmaths') break;
      mmSeed++;
    }
    const s = startGame(2, { rounds: 5, seed: mmSeed });
    advanceToPlay(s);
    setSimulatedPlayElapsed(s, 600);
    assert.equal(rp.handleMove({ type: 'answer', value: s._answer.correctIndex, ms: 3000 }, s, 0), null);
    assert.ok(s.results[0].ms <= 700, 'ms is capped by server elapsed');
  });
});

describe('reflexparty ranking points, last-3 double, and winner ties', () => {
  it('awards 10/8/6/5/4/3/2/1 for 8 players and doubles the last 3 rounds', () => {
    const s = startGame(8, { rounds: 5, seed: 10 });
    for (let r = 0; r < 5; r++) {
      assert.equal(s.isDouble, r >= 2);
      advanceToPlay(s);
      setSimulatedPlayElapsed(s, 6500);
      if (s.challengeType === 'tapfrenzy') {
        for (let p = 0; p < 8; p++) {
          rp.handleMove({ type: 'answer', value: 50 - p * 3, ms: 4500 }, s, p);
        }
      } else if (s.challengeType === 'whack') {
        const moles = s.challenge.schedule.map((e, i) => (e.kind === 'mole' ? i : -1)).filter((i) => i >= 0);
        for (let p = 0; p < 8; p++) {
          const take = Math.max(1, moles.length - p);
          const hits = moles.slice(0, take).map((idx) => [idx, s.challenge.schedule[idx].at + 50]);
          rp.handleMove({ type: 'answer', value: hits, ms: 6500 }, s, p);
        }
      } else if (s.challengeType === 'stopwatch') {
        const tMs = s._answer.targetMs;
        for (let p = 0; p < 8; p++) {
          rp.handleMove({ type: 'answer', value: tMs + p * 50, ms: tMs + p * 50 }, s, p);
        }
      } else {
        for (let p = 0; p < 8; p++) {
          const mv = solveFromServerState(s);
          mv.ms = 100 + p * 100;
          rp.handleMove(mv, s, p);
        }
      }
      assert.equal(s.phase, 'reveal');
      const expected = [10, 8, 6, 5, 4, 3, 2, 1].map((pts) => (r >= 2 ? pts * 2 : pts));
      assert.deepEqual(s.roundPoints, expected);
      rp.onTimeout(s);
    }
    assert.equal(s.phase, 'over');
    assert.equal(s.winner, 0);
    assert.deepEqual(s.winners, [0]);
  });

  it('breaks ties by lowest index and records all tied winners', () => {
    const s = startGame(3, { rounds: 5, seed: 15 });
    for (let r = 0; r < 5; r++) {
      advanceToPlay(s);
      rp.onTimeout(s);
      rp.onTimeout(s);
    }
    assert.equal(s.phase, 'over');
    assert.equal(s.winner, 0);
    assert.deepEqual(s.winners, [0, 1, 2]);
  });
});

describe('reflexparty playerView privacy', () => {
  it('does not throw before initGame and hides answers during intro and play', () => {
    const raw = rp.createState();
    const waitView = rp.playerView(raw, 0);
    assert.equal(waitView.phase, 'waiting');

    for (let seed = 1; seed <= 30; seed++) {
      const s = startGame(2, { rounds: 5, seed });
      const snapIntro = JSON.stringify(s);
      const vIntro = rp.playerView(s, 0);
      assert.equal(JSON.stringify(s), snapIntro);
      assert.equal(vIntro.answer, null);
      assert.equal(vIntro.challenge.grid, undefined);
      assert.equal(vIntro.challenge.sequence, undefined);
      assert.equal(vIntro.challenge.items, undefined);
      assert.equal(vIntro.challenge.options, undefined);
      assert.equal(vIntro.challenge.schedule, undefined);
      assert.equal(vIntro.challenge.before, undefined);

      advanceToPlay(s);
      s.playStartedAt = Date.now();
      const vEarly = rp.playerView(s, 0);
      assert.equal(vEarly.answer, null);
      assert.equal(vEarly._answer, undefined);
      assert.equal(vEarly._rngSeed, undefined);

      if (s.challengeType === 'oddout') {
        assert.equal(vEarly.challenge.oddIndex, undefined);
        assert.equal(vEarly.challenge.grid.length, vEarly.challenge.size * vEarly.challenge.size);
      }
      if (s.challengeType === 'colourmemory') {
        assert.ok(Array.isArray(vEarly.challenge.sequence), 'visible during first 2s');
        setSimulatedPlayElapsed(s, 2500);
        const vHidden = rp.playerView(s, 0);
        assert.equal(vHidden.challenge.sequence, null, 'hidden after 2s');
      }
      if (s.challengeType === 'quickcount') {
        assert.ok(Array.isArray(vEarly.challenge.items), 'visible during showMs');
        setSimulatedPlayElapsed(s, (s.challenge.showMs || 1500) + 200);
        const vHidden = rp.playerView(s, 0);
        assert.equal(vHidden.challenge.items, null, 'hidden after showMs');
      }
    }
  });
});

describe('reflexparty bots', () => {
  it('works on playerView without mutating state and finishes a 15-round game at every difficulty', () => {
    for (const difficulty of ['easy', 'normal', 'hard', 'nightmare']) {
      const s = startGame(4, { rounds: 15, difficulty, seed: 123 });
      const bots = [0, 1, 2, 3].map((i) => botMod.createBot(i));

      let steps = 0;
      while (s.winner === null && steps++ < 400) {
        if (s.phase === 'intro') {
          rp.onTimeout(s);
        } else if (s.phase === 'play') {
          for (const p of rp.getPendingActors(s)) {
            const pv0 = rp.playerView(s, p);
            const snap0 = JSON.stringify(pv0);
            const waitMv = bots[p].getMove(pv0, p);
            assert.equal(JSON.stringify(pv0), snap0, 'bot must not mutate playerView');
            assert.equal(waitMv.type, undefined, 'bot waits at t=0');
          }
          setSimulatedPlayElapsed(s, 6500);
          const pending = rp.getPendingActors(s);
          if (!pending.length) {
            rp.onTimeout(s);
            continue;
          }
          for (const p of pending) {
            const pv = rp.playerView(s, p);
            const snap = JSON.stringify(pv);
            const mv = bots[p].getMove(pv, p);
            assert.equal(JSON.stringify(pv), snap, 'bot must not mutate playerView');
            assert.equal(mv.type, 'answer', `${difficulty} round ${s.currentRound} (${s.challengeType})`);
            const err = rp.handleMove(mv, s, p);
            assert.equal(err, null);
          }
        } else if (s.phase === 'reveal') {
          rp.onTimeout(s);
        } else {
          break;
        }
      }

      assert.equal(s.phase, 'over', `${difficulty} finished`);
      assert.ok(s.winner !== null);
      assert.equal(s.ranking.length, 4);
    }
  });

  it('easy bots are less accurate and slower than hard bots', () => {
    function sample(diff) {
      let ok = 0;
      let total = 0;
      let msSum = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const s = startGame(2, { rounds: 10, difficulty: diff, seed });
        const bot = botMod.createBot(0);
        for (let r = 0; r < 10; r++) {
          advanceToPlay(s);
          if (s.challengeType !== 'tapfrenzy' && s.challengeType !== 'whack') {
            const pv0 = rp.playerView(s, 0);
            bot.getMove(pv0, 0);
            setSimulatedPlayElapsed(s, 6500);
            const pv1 = rp.playerView(s, 0);
            const mv = bot.getMove(pv1, 0);
            rp.handleMove(mv, s, 0);
            total++;
            if (s.results[0] && s.results[0].correct) ok++;
            msSum += mv.ms || 0;
          }
          if (s.phase === 'play') rp.onTimeout(s);
          if (s.phase === 'reveal') rp.onTimeout(s);
        }
      }
      return { acc: ok / total, avgMs: msSum / total };
    }

    const easy = sample('easy');
    const hard = sample('hard');
    assert.ok(hard.acc > easy.acc + 0.15, `hard acc ${hard.acc} vs easy acc ${easy.acc}`);
    assert.ok(easy.avgMs > hard.avgMs, `easy avgMs ${easy.avgMs} vs hard avgMs ${hard.avgMs}`);
  });
});
