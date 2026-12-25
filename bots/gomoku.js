// bots/gomoku.js — Gomoku AI with pattern scoring and VCF threat search
const { botName } = require('./lib/bot-name');
const { getDepth, getDifficulty, isNightmare, pickFor } = require('./lib/difficulty');
const { forbiddenReason, isSkills, isSealed, skillsUnlocked, hasFiveAt } = require('../games/gomoku');

function isRenjuBlack(state, player) {
  if (isSkills(state)) return false;
  return player === 0 && !!(state && state._options && (state._options.renju === true || state._options.renju === 'true'));
}

exports.name = 'gomoku';
exports.nightmare = true;

const SIZE = 15;
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
const DEPTHS = { easy: 1, normal: 2, hard: 3 };
const PICK = { temp: { easy: 20000, normal: 300 }, maxLoss: { easy: 90000, normal: 15000 } };
const MAX_VCF_DEPTH = 12;
const MAX_VCF_NODES = 20000;

// Fixed-size Zobrist transposition table for VCF search (zero per-call allocation)
const TT_SIZE = 16384;
const TT_MASK = TT_SIZE - 1;
const ttKey1 = new Int32Array(TT_SIZE);
const ttKey2 = new Int32Array(TT_SIZE);
const ttRem = new Int16Array(TT_SIZE);
const ttStamp = new Int32Array(TT_SIZE);
let currentStamp = 0;

const Z1 = [new Int32Array(225), new Int32Array(225)];
const Z2 = [new Int32Array(225), new Int32Array(225)];
{
  let seed = 0x13579bdf;
  const nextInt = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return t ^ (t >>> 14);
  };
  for (let p = 0; p < 2; p++) {
    for (let i = 0; i < 225; i++) {
      Z1[p][i] = nextInt();
      Z2[p][i] = nextInt();
    }
  }
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  playerIndex,
  getMove(state) {
    if (isSkills(state)) {
      return getSkillModeMove(state, playerIndex);
    }
    const board = state.board.map((row) => row.slice());
    const me = playerIndex;
    const opp = 1 - me;
    const renjuBlack = isRenjuBlack(state, me);

    if (isNightmare(state)) {
      const nm = getNightmareMove(state, me);
      if (nm) {
        if (nm.pass === true) {
          let hasLegal = false;
          for (let r = 0; r < SIZE && !hasLegal; r++) {
            for (let c = 0; c < SIZE; c++) {
              if (state.board[r][c] === null && !(renjuBlack && forbiddenReason(state.board, r, c) !== null)) {
                hasLegal = true;
                break;
              }
            }
          }
          if (!hasLegal) return { pass: true };
        } else if (Number.isInteger(nm.row) && Number.isInteger(nm.col) &&
                   nm.row >= 0 && nm.row < SIZE && nm.col >= 0 && nm.col < SIZE &&
                   state.board[nm.row][nm.col] === null &&
                   !(renjuBlack && forbiddenReason(state.board, nm.row, nm.col) !== null)) {
          return { row: nm.row, col: nm.col };
        }
      }
    }

    const cands = [];

    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] !== null) continue;
        // Only consider positions near existing stones
        if (!hasNeighbor(board, r, c)) continue;
        if (renjuBlack && forbiddenReason(board, r, c) !== null) continue;

        const atk = evaluate(board, r, c, me);
        const def = evaluate(board, r, c, opp);

        let score;
        if (atk >= 100000) {
          score = atk * 3; // Immediate win takes absolute priority
        } else if (def >= 100000) {
          score = def * 2.5; // Must block immediate opponent win
        } else {
          score = Math.max(atk * 1.15, def * 1.35) + Math.min(atk, def) * 0.2;
        }
        cands.push({ row: r, col: c, score, atk, def });
      }
    }

    if (cands.length > 0) {
      cands.sort((x, y) => y.score - x.score);
      if (cands[0].atk >= 100000 || cands[0].def >= 100000) {
        const win = cands.find((c) => c.atk >= 100000);
        return win ? { row: win.row, col: win.col } : { row: cands[0].row, col: cands[0].col };
      }

      const depth = getDepth(state, DEPTHS);
      if (depth >= 3) {
        // 1. VCF search for itself before anything else
        const vcfMove = findVCF(board, me, MAX_VCF_DEPTH, MAX_VCF_NODES, renjuBlack);
        if (vcfMove) return vcfMove;

        // 2. Depth-2 refine + check whether opponent has a VCF after the chosen move
        const scored = refine(board, cands, me, opp);
        scored.sort((a, b) => b.score - a.score);

        const bestMove = scored[0].move;
        board[bestMove.row][bestMove.col] = me;
        const oppVcfAfter = findVCFInternal(board, opp, MAX_VCF_DEPTH, MAX_VCF_NODES);
        board[bestMove.row][bestMove.col] = null;

        if (oppVcfAfter) {
          const oppVcfNow = findVCFInternal(board, opp, MAX_VCF_DEPTH, MAX_VCF_NODES);
          const defMove = pickVCFDefense(board, cands, scored, me, opp, oppVcfNow, oppVcfAfter, renjuBlack);
          if (defMove) return defMove;
        } else {
          enhanceHardCandidates(board, scored, me, opp, renjuBlack);
        }
        return pickFor(state, scored, PICK);
      }

      // depth 2 subtracts the opponent's best reply (normal); depth 1 judges each stone on its own (easy)
      const scored = depth >= 2 ? refine(board, cands, me, opp)
        : cands.slice(0, 10).map((cd) => ({ move: { row: cd.row, col: cd.col }, score: cd.score }));
      return pickFor(state, scored, PICK);
    }

    // Fallback when no neighboured cell exists (e.g. empty board, or stones only at edges):
    // take the center if free, otherwise the first empty cell anywhere on the board.
    {
      const mid = (SIZE - 1) / 2 | 0;
      if (board[mid][mid] === null && !(renjuBlack && forbiddenReason(board, mid, mid) !== null)) {
        return { row: mid, col: mid };
      }
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          if (board[r][c] === null && !(renjuBlack && forbiddenReason(board, r, c) !== null)) {
            return { row: r, col: c };
          }
        }
      }
      return { pass: true }; // board full — game should already be a draw
    }
  },
});

// 2-ply refinement: for the top candidates, place the stone and subtract the opponent's best reply.
function refine(board, cands, me, opp) {
  const out = [];
  for (const cd of cands.slice(0, 10)) {
    board[cd.row][cd.col] = me;
    let reply = 0;
    let replyR = -1, replyC = -1;
    let bestOppMove = -1;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] !== null || !hasNeighbor(board, r, c)) continue;
        const v = evaluate(board, r, c, opp);
        if (v > reply) reply = v;
        const d = evaluate(board, r, c, me);
        const mScore = v >= 100000 ? v * 3 : d >= 100000 ? d * 2.5 : Math.max(v * 1.15, d * 1.35);
        if (mScore > bestOppMove) {
          bestOppMove = mScore;
          replyR = r;
          replyC = c;
        }
      }
    }
    board[cd.row][cd.col] = null;
    out.push({
      move: { row: cd.row, col: cd.col },
      score: cd.score - 0.5 * reply,
      reply,
      replyR,
      replyC,
    });
  }
  return out;
}

// When the opponent has a VCF after our top refined move, prefer a move that breaks the VCF.
function pickVCFDefense(board, cands, scored, me, opp, oppVcfNow, oppVcfAfter, renjuBlack) {
  const seen = new Uint8Array(225);
  const pool = [];

  const scoreMap = new Float64Array(225);
  scoreMap.fill(-1e9);
  for (const cd of cands) {
    scoreMap[cd.row * SIZE + cd.col] = cd.score;
  }
  for (const s of scored) {
    scoreMap[s.move.row * SIZE + s.move.col] = s.score;
  }

  const addCell = (r, c, bonus) => {
    if (r < 0 || r >= SIZE || c < 0 || c >= SIZE || board[r][c] !== null) return;
    if (renjuBlack && forbiddenReason(board, r, c) !== null) return;
    const idx = r * SIZE + c;
    if (seen[idx]) return;
    seen[idx] = 1;
    let base = scoreMap[idx];
    if (base <= -1e8) {
      const atk = evaluate(board, r, c, me);
      const def = evaluate(board, r, c, opp);
      base = Math.max(atk * 1.15, def * 1.35);
    }
    pool.push({ row: r, col: c, score: base + bonus });
  };

  if (oppVcfNow && oppVcfNow.line) {
    for (let i = 0; i < oppVcfNow.line.length; i++) {
      addCell(oppVcfNow.line[i].row, oppVcfNow.line[i].col, i < 2 ? 5000 : 2000);
    }
  }
  if (oppVcfAfter && oppVcfAfter.line) {
    for (let i = 0; i < oppVcfAfter.line.length; i++) {
      addCell(oppVcfAfter.line[i].row, oppVcfAfter.line[i].col, i < 2 ? 4000 : 1500);
    }
  }
  for (let i = 1; i < scored.length; i++) {
    addCell(scored[i].move.row, scored[i].move.col, 0);
  }

  pool.sort((a, b) => b.score - a.score);

  for (const dm of pool) {
    board[dm.row][dm.col] = me;
    const stillVcf = findVCFInternal(board, opp, MAX_VCF_DEPTH, MAX_VCF_NODES);
    board[dm.row][dm.col] = null;
    if (!stillVcf) {
      return { row: dm.row, col: dm.col };
    }
  }

  // Fallback if opponent has multiple independent VCFs: play on the opponent's first VCF cell
  if (oppVcfNow && oppVcfNow.move && board[oppVcfNow.move.row][oppVcfNow.move.col] === null
    && !(renjuBlack && forbiddenReason(board, oppVcfNow.move.row, oppVcfNow.move.col) !== null)) {
    return oppVcfNow.move;
  }
  if (oppVcfAfter && oppVcfAfter.move && board[oppVcfAfter.move.row][oppVcfAfter.move.col] === null
    && !(renjuBlack && forbiddenReason(board, oppVcfAfter.move.row, oppVcfAfter.move.col) !== null)) {
    return oppVcfAfter.move;
  }
  return pool.length > 0 ? { row: pool[0].row, col: pool[0].col } : null;
}

// Enhance top candidate moves for hard tier using VCF threat lookahead and 3-in-5 window counts.
function enhanceHardCandidates(board, scored, me, opp, renjuBlack) {
  const limit = Math.min(scored.length, 6);
  for (let i = 0; i < limit; i++) {
    const item = scored[i];
    const { row, col } = item.move;
    const myTw = countThreeWindows(board, row, col, me);
    const oppTw = countThreeWindows(board, row, col, opp);
    item.score += myTw * 600 + oppTw * 450;

    board[row][col] = me;
    if (i > 0 && findVCFInternal(board, opp, 8, 2500)) {
      item.score -= 80000;
      board[row][col] = null;
      continue;
    }

    if (item.reply < 35000) {
      const myNextVcf = findVCFInternal(board, me, 8, 2500, renjuBlack);
      if (myNextVcf) {
        board[myNextVcf.move.row][myNextVcf.move.col] = opp;
        const unstoppable = findVCFInternal(board, me, 6, 1500, renjuBlack);
        board[myNextVcf.move.row][myNextVcf.move.col] = null;
        item.score += unstoppable ? 50000 : 12000;
      }
    }

    if (item.replyR !== -1 && board[item.replyR][item.replyC] === null) {
      board[item.replyR][item.replyC] = opp;
      if (findVCFInternal(board, opp, 6, 1500)) {
        item.score -= 30000;
      }
      board[item.replyR][item.replyC] = null;
    }

    board[row][col] = null;
  }
}

// Count 5-cell windows through (r, c) that contain 3 stones of `player` and 2 empty cells.
function countThreeWindows(board, r, c, player) {
  board[r][c] = player;
  let count = 0;
  for (let d = 0; d < 4; d++) {
    const dr = DIRS[d][0], dc = DIRS[d][1];
    for (let s = -4; s <= 0; s++) {
      const r1 = r + dr * s, c1 = c + dc * s;
      const r2 = r + dr * (s + 4), c2 = c + dc * (s + 4);
      if (r1 < 0 || r1 >= SIZE || c1 < 0 || c1 >= SIZE || r2 < 0 || r2 >= SIZE || c2 < 0 || c2 >= SIZE) continue;
      let p = 0, empty = 0;
      for (let k = 0; k < 5; k++) {
        const v = board[r + dr * (s + k)][c + dc * (s + k)];
        if (v === player) p++;
        else if (v === null) empty++;
        else break;
      }
      if (p === 3 && empty === 2) count++;
    }
  }
  board[r][c] = null;
  return count;
}

// Inspects placing `player` at empty cell (r, c) without mutating `board`.
// Returns:
//   null — makes neither a five nor a four
//   { win: true, five: true } — makes 5+ contiguous stones immediately
//   { win: true, five: false, b1r, b1c, b2r, b2c } — makes a four requiring >= 2 blocks (open four / double four)
//   { win: false, br, bc } — makes a four with a single forced blocking cell (br, bc)
function classifyAttackMove(board, r, c, player) {
  if (board[r][c] !== null) return null;
  let b1r = -1, b1c = -1, b2r = -1, b2c = -1;
  let multi = false;

  for (let d = 0; d < 4; d++) {
    const dr = DIRS[d][0], dc = DIRS[d][1];
    let a1 = 0;
    for (let i = 1; i < 5; i++) {
      const nr = r + dr * i, nc = c + dc * i;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) a1++;
      else break;
    }
    let a2 = 0;
    for (let i = 1; i < 5; i++) {
      const nr = r - dr * i, nc = c - dc * i;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) a2++;
      else break;
    }
    if (1 + a1 + a2 >= 5) {
      return { win: true, five: true };
    }
    if (multi) continue;

    const er1 = r + dr * (a1 + 1), ec1 = c + dc * (a1 + 1);
    if (er1 >= 0 && er1 < SIZE && ec1 >= 0 && ec1 < SIZE && board[er1][ec1] === null) {
      let b1 = 0;
      const maxB1 = 3 - a1;
      for (let i = 1; i <= maxB1; i++) {
        const nr = er1 + dr * i, nc = ec1 + dc * i;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) b1++;
        else break;
      }
      if (a1 + a2 + b1 >= 3) {
        if (b1r === -1) {
          b1r = er1; b1c = ec1;
        } else {
          b2r = er1; b2c = ec1;
          multi = true;
        }
      }
    }

    if (multi) continue;

    const er2 = r - dr * (a2 + 1), ec2 = c - dc * (a2 + 1);
    if (er2 >= 0 && er2 < SIZE && ec2 >= 0 && ec2 < SIZE && board[er2][ec2] === null) {
      let b2 = 0;
      const maxB2 = 3 - a2;
      for (let i = 1; i <= maxB2; i++) {
        const nr = er2 - dr * i, nc = ec2 - dc * i;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) b2++;
        else break;
      }
      if (a1 + a2 + b2 >= 3) {
        if (b1r === -1) {
          b1r = er2; b1c = ec2;
        } else {
          b2r = er2; b2c = ec2;
          multi = true;
        }
      }
    }
  }

  if (multi) return { win: true, five: false, b1r, b1c, b2r, b2c };
  if (b1r !== -1) return { win: false, br: b1r, bc: b1c };
  return null;
}

// Depth-limited VCF (Victory by Continuous Fours) search.
function findVCFInternal(srcBoard, attacker, maxDepth = MAX_VCF_DEPTH, maxNodes = MAX_VCF_NODES, renjuBlack = false) {
  const board = srcBoard.map((row) => row.slice());
  const defender = 1 - attacker;
  const rootCands = [];
  let winFourMove = null;

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== null) continue;
      if (renjuBlack && attacker === 0 && forbiddenReason(board, r, c) !== null) continue;
      const res = classifyAttackMove(board, r, c, attacker);
      if (!res) continue;
      if (res.five) {
        return { move: { row: r, col: c }, line: [{ row: r, col: c }] };
      }
      if (res.win) {
        if (!winFourMove) {
          winFourMove = {
            move: { row: r, col: c },
            line: [
              { row: r, col: c },
              { row: res.b1r, col: res.b1c },
              { row: res.b2r, col: res.b2c },
            ],
          };
        }
      } else {
        rootCands.push(r * SIZE + c);
      }
    }
  }

  if (winFourMove) return winFourMove;
  if (maxDepth <= 1 || rootCands.length === 0) return null;

  const stamp = ++currentStamp;
  let nodes = 0;

  function dfs(depth, candIdxs, forcedIdx, h1, h2) {
    if (++nodes > maxNodes || depth >= maxDepth) return null;

    const remDepth = maxDepth - depth;
    const kh1 = (h1 ^ Math.imul(forcedIdx + 2, 0x9e3779b1)) | 0;
    const kh2 = (h2 ^ Math.imul(forcedIdx + 2, 0x85ebca6b)) | 0;
    const slot = kh1 & TT_MASK;
    if (ttStamp[slot] === stamp && ttKey1[slot] === kh1 && ttKey2[slot] === kh2 && ttRem[slot] >= remDepth) {
      return null;
    }

    const singles = [];
    if (forcedIdx !== -1) {
      const r = (forcedIdx / SIZE) | 0, c = forcedIdx % SIZE;
      if (board[r][c] !== null) return null;
      if (renjuBlack && attacker === 0 && forbiddenReason(board, r, c) !== null) return null;
      const res = classifyAttackMove(board, r, c, attacker);
      if (!res) return null;
      if (res.win) {
        const line = [{ row: r, col: c }];
        if (!res.five) {
          line.push({ row: res.b1r, col: res.b1c }, { row: res.b2r, col: res.b2c });
        }
        return { move: { row: r, col: c }, line };
      }
      singles.push({ r, c, br: res.br, bc: res.bc, idx: forcedIdx });
    } else {
      for (let i = 0; i < candIdxs.length; i++) {
        const idx = candIdxs[i];
        const r = (idx / SIZE) | 0, c = idx % SIZE;
        if (board[r][c] !== null) continue;
        if (renjuBlack && attacker === 0 && forbiddenReason(board, r, c) !== null) continue;
        const res = classifyAttackMove(board, r, c, attacker);
        if (!res) continue;
        if (res.win) {
          const line = [{ row: r, col: c }];
          if (!res.five) {
            line.push({ row: res.b1r, col: res.b1c }, { row: res.b2r, col: res.b2c });
          }
          return { move: { row: r, col: c }, line };
        }
        singles.push({ r, c, br: res.br, bc: res.bc, idx });
      }
    }

    if (depth + 1 >= maxDepth || singles.length === 0) {
      ttStamp[slot] = stamp; ttKey1[slot] = kh1; ttKey2[slot] = kh2; ttRem[slot] = remDepth;
      return null;
    }

    for (let i = 0; i < singles.length; i++) {
      const { r, c, br, bc, idx } = singles[i];
      board[r][c] = attacker;

      // Check what defender's forced reply at (br, bc) does for defender
      const defRes = classifyAttackMove(board, br, bc, defender);
      if (defRes && defRes.win) {
        board[r][c] = null;
        continue;
      }

      const nextForcedIdx = defRes ? (defRes.br * SIZE + defRes.bc) : -1;
      board[br][bc] = defender;

      const nextCands = [];
      if (nextForcedIdx === -1) {
        const seen = new Uint8Array(225);
        for (let d = 0; d < 4; d++) {
          const dr = DIRS[d][0], dc = DIRS[d][1];
          for (let s = -4; s <= 4; s++) {
            if (s === 0) continue;
            const nr = r + dr * s, nc = c + dc * s;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === null) {
              const nIdx = nr * SIZE + nc;
              if (!seen[nIdx]) {
                seen[nIdx] = 1;
                nextCands.push(nIdx);
              }
            }
          }
        }
        if (forcedIdx === -1) {
          for (let j = 0; j < singles.length; j++) {
            const sIdx = singles[j].idx;
            if (!seen[sIdx] && board[singles[j].r][singles[j].c] === null) {
              seen[sIdx] = 1;
              nextCands.push(sIdx);
            }
          }
        } else {
          for (let j = 0; j < candIdxs.length; j++) {
            const cIdx = candIdxs[j];
            const cr = (cIdx / SIZE) | 0, cc = cIdx % SIZE;
            if (!seen[cIdx] && board[cr][cc] === null) {
              seen[cIdx] = 1;
              nextCands.push(cIdx);
            }
          }
        }
      } else {
        for (let j = 0; j < candIdxs.length; j++) nextCands.push(candIdxs[j]);
        for (let d = 0; d < 4; d++) {
          const dr = DIRS[d][0], dc = DIRS[d][1];
          for (let s = -4; s <= 4; s++) {
            if (s === 0) continue;
            const nr = r + dr * s, nc = c + dc * s;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === null) {
              nextCands.push(nr * SIZE + nc);
            }
          }
        }
      }

      const bIdx = br * SIZE + bc;
      const nh1 = h1 ^ Z1[attacker][idx] ^ Z1[defender][bIdx];
      const nh2 = h2 ^ Z2[attacker][idx] ^ Z2[defender][bIdx];

      const sub = dfs(depth + 1, nextCands, nextForcedIdx, nh1, nh2);
      board[br][bc] = null;
      board[r][c] = null;

      if (sub) {
        return {
          move: { row: r, col: c },
          line: [{ row: r, col: c }, { row: br, col: bc }, ...sub.line],
        };
      }
      if (nodes > maxNodes) return null;
    }

    if (nodes <= maxNodes) {
      ttStamp[slot] = stamp; ttKey1[slot] = kh1; ttKey2[slot] = kh2; ttRem[slot] = remDepth;
    }
    return null;
  }

  return dfs(0, rootCands, -1, 0, 0);
}

function findVCF(boardOrState, attacker, maxDepth = MAX_VCF_DEPTH, maxNodes = MAX_VCF_NODES, renjuBlack) {
  const srcBoard = Array.isArray(boardOrState) ? boardOrState : (boardOrState && boardOrState.board);
  if (!srcBoard) return null;
  if (attacker === undefined || attacker === null) {
    attacker = (!Array.isArray(boardOrState) && boardOrState && Number.isInteger(boardOrState.currentPlayer))
      ? boardOrState.currentPlayer : 0;
  }
  const useRenju = renjuBlack !== undefined ? renjuBlack : (!Array.isArray(boardOrState) && isRenjuBlack(boardOrState, attacker));
  const res = findVCFInternal(srcBoard, attacker, maxDepth, maxNodes, useRenju);
  return res ? res.move : null;
}

exports._findVCF = findVCF;

function hasNeighbor(board, r, c) {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] !== null) return true;
    }
  }
  return false;
}

function evaluate(board, r, c, player) {
  board[r][c] = player;
  let score = 0;
  let threats = 0;

  for (const [dr, dc] of DIRS) {
    let count = 1, open = 0;
    for (let i = 1; i < 5; i++) {
      const nr = r + dr * i, nc = c + dc * i;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) count++;
      else { if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === null) open++; break; }
    }
    for (let i = 1; i < 5; i++) {
      const nr = r - dr * i, nc = c - dc * i;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) count++;
      else { if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === null) open++; break; }
    }
    if (count >= 5) {
      score += 100000;
    } else if (count === 4 && open >= 2) {
      score += 20000;
      threats += 2;
    } else if (count === 4 && open >= 1) {
      score += 10000;
      threats++;
    } else if (count === 3 && open >= 2) {
      score += 2000;
      threats++;
    } else if (count === 3 && open >= 1) {
      score += 200;
    } else if (count === 2 && open >= 2) {
      score += 15;
    } else if (count === 2 && open >= 1) {
      score += 4;
    } else {
      score += 1;
    }
  }

  // Double threat combo (e.g. 4-3, 3-3, 4-4, open-4) is virtually unstoppable
  if (threats >= 2) {
    score += 35000;
  }

  board[r][c] = null;
  return score;
}

// ==================== Nightmare Mode Engine ====================

const NM_MAX_PLY = 24;
const NM_MAX_CANDS = 14;
const NM_MATE = 10000000;
const NM_TT_SIZE = 1 << 17; // 131072 entries
const NM_TT_MASK = NM_TT_SIZE - 1;
const NM_TT_NONE = 0, NM_TT_EXACT = 1, NM_TT_LOWER = 2, NM_TT_UPPER = 3;

const LINE_COUNT = 88; // 15 rows + 15 cols + 29 main diags + 29 anti diags
const LINE_LEN = new Uint8Array(LINE_COUNT);
const CELL_LINE = new Uint8Array(225 * 4);
const CELL_POS = new Uint8Array(225 * 4);

// Precompute 2-ring neighbor list (Chebyshev distance <= 2) for each cell
const NEIGHBOR2 = Array.from({ length: 225 }, () => []);
for (let r = 0; r < SIZE; r++) {
  for (let c = 0; c < SIZE; c++) {
    const idx = r * SIZE + c;
    // Dir 0: horizontal
    CELL_LINE[idx * 4 + 0] = r;
    CELL_POS[idx * 4 + 0] = c;
    LINE_LEN[r] = 15;
    // Dir 1: vertical
    CELL_LINE[idx * 4 + 1] = 15 + c;
    CELL_POS[idx * 4 + 1] = r;
    LINE_LEN[15 + c] = 15;
    // Dir 2: main diagonal (r - c + 14)
    const d2 = r - c + 14;
    CELL_LINE[idx * 4 + 2] = 30 + d2;
    CELL_POS[idx * 4 + 2] = r < c ? r : c;
    LINE_LEN[30 + d2] = 15 - Math.abs(r - c);
    // Dir 3: anti diagonal (r + c)
    const d3 = r + c;
    CELL_LINE[idx * 4 + 3] = 59 + d3;
    CELL_POS[idx * 4 + 3] = d3 <= 14 ? r : 14 - c;
    LINE_LEN[59 + d3] = d3 <= 14 ? d3 + 1 : 29 - d3;

    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
          NEIGHBOR2[idx].push(nr * SIZE + nc);
        }
      }
    }
  }
}

const POP5 = new Uint8Array(32);
for (let i = 0; i < 32; i++) {
  let x = i, p = 0;
  while (x) { p += x & 1; x >>= 1; }
  POP5[i] = p;
}
const WIN_W = new Int32Array([0, 2, 22, 320]);

// Evaluate a single line's bitmasks for both players (Black=0, White=1)
let evalTmpS0 = 0, evalTmpS1 = 0, evalTmpF0 = 0, evalTmpF1 = 0, evalTmpT0 = 0, evalTmpT1 = 0;

function evalLineMasks(bm, wm, len, renju) {
  if (len < 5) {
    evalTmpS0 = 0; evalTmpS1 = 0; evalTmpF0 = 0; evalTmpF1 = 0; evalTmpT0 = 0; evalTmpT1 = 0;
    return;
  }
  let s0 = 0, s1 = 0, f0 = 0, f1 = 0, t0 = 0, t1 = 0;
  const wEnd = len - 5;

  for (let s = 0; s <= wEnd; s++) {
    const b5 = (bm >> s) & 31;
    const w5 = (wm >> s) & 31;
    if (w5 === 0 && b5 !== 0) {
      const cnt = POP5[b5];
      if (cnt === 5) {
        if (!renju || !((s > 0 && ((bm >> (s - 1)) & 1)) || (s + 5 < len && ((bm >> (s + 5)) & 1)))) {
          s0 += 1000000;
        }
      } else if (cnt === 4) {
        if (renju) {
          const emptyBit = 31 ^ b5;
          const ovLeft = emptyBit === 1 && s > 0 && ((bm >> (s - 1)) & 1);
          const ovRight = emptyBit === 16 && s + 5 < len && ((bm >> (s + 5)) & 1);
          if (!ovLeft && !ovRight) { f0++; s0 += 3500; }
        } else {
          f0++; s0 += 3500;
        }
      } else {
        s0 += WIN_W[cnt];
      }
    } else if (b5 === 0 && w5 !== 0) {
      const cnt = POP5[w5];
      if (cnt === 5) {
        s1 += 1000000;
      } else if (cnt === 4) {
        f1++; s1 += 3500;
      } else {
        s1 += WIN_W[cnt];
      }
    }
  }

  const occ = bm | wm;
  let lastT0 = -2, lastT1 = -2;
  const tEnd = len - 6;
  for (let s = 0; s <= tEnd; s++) {
    const o6 = (occ >> s) & 63;
    if ((o6 & 33) === 0) {
      const b4 = (bm >> (s + 1)) & 15;
      const w4 = (wm >> (s + 1)) & 15;
      if (w4 === 0 && POP5[b4] === 3) {
        if (s > lastT0 + 1) { t0++; lastT0 = s; s0 += 400; }
      } else if (b4 === 0 && POP5[w4] === 3) {
        if (s > lastT1 + 1) { t1++; lastT1 = s; s1 += 400; }
      }
    }
  }

  evalTmpS0 = s0; evalTmpS1 = s1;
  evalTmpF0 = f0; evalTmpF1 = f1;
  evalTmpT0 = t0; evalTmpT1 = t1;
}

// Renju-aware attack move classifier (returns null | { win, five, b1r, b1c, b2r, b2c } | { win: false, br, bc })
function classifyMoveNightmare(board, r, c, player, renju) {
  if (board[r][c] !== null) return null;
  const isRenjuBlk = renju && player === 0;
  let b1r = -1, b1c = -1, b2r = -1, b2c = -1;
  let multi = false;

  for (let d = 0; d < 4; d++) {
    const dr = DIRS[d][0], dc = DIRS[d][1];
    let a1 = 0;
    for (let i = 1; i < 6; i++) {
      const nr = r + dr * i, nc = c + dc * i;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) a1++;
      else break;
    }
    let a2 = 0;
    for (let i = 1; i < 6; i++) {
      const nr = r - dr * i, nc = c - dc * i;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) a2++;
      else break;
    }
    const len = 1 + a1 + a2;
    if (isRenjuBlk ? len === 5 : len >= 5) {
      return { win: true, five: true };
    }
    if (isRenjuBlk && len >= 6) continue;
    if (multi) continue;

    const er1 = r + dr * (a1 + 1), ec1 = c + dc * (a1 + 1);
    if (er1 >= 0 && er1 < SIZE && ec1 >= 0 && ec1 < SIZE && board[er1][ec1] === null) {
      let b1 = 0;
      for (let i = 1; i <= 4; i++) {
        const nr = er1 + dr * i, nc = ec1 + dc * i;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) b1++;
        else break;
      }
      const total1 = len + b1;
      if (isRenjuBlk ? total1 === 4 : total1 >= 4) {
        if (b1r === -1) { b1r = er1; b1c = ec1; }
        else { b2r = er1; b2c = ec1; multi = true; }
      }
    }

    if (multi) continue;

    const er2 = r - dr * (a2 + 1), ec2 = c - dc * (a2 + 1);
    if (er2 >= 0 && er2 < SIZE && ec2 >= 0 && ec2 < SIZE && board[er2][ec2] === null) {
      let b2 = 0;
      for (let i = 1; i <= 4; i++) {
        const nr = er2 - dr * i, nc = ec2 - dc * i;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) b2++;
        else break;
      }
      const total2 = len + b2;
      if (isRenjuBlk ? total2 === 4 : total2 >= 4) {
        if (b1r === -1) { b1r = er2; b1c = ec2; }
        else { b2r = er2; b2c = ec2; multi = true; }
      }
    }
  }

  if (multi) return { win: true, five: false, b1r, b1c, b2r, b2c };
  if (b1r !== -1) return { win: false, br: b1r, bc: b1c };
  return null;
}

// Nightmare VCF search (handles renju for both sides + time deadline)
function findNightmareVCF(srcBoard, attacker, maxDepth, maxNodes, renju, deadline) {
  const board = srcBoard.map((row) => row.slice());
  const defender = 1 - attacker;
  const attRenjuBlk = renju && attacker === 0;
  const defRenjuBlk = renju && defender === 0;
  const rootCands = [];
  let winFourMove = null;

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== null) continue;
      if (attRenjuBlk && forbiddenReason(board, r, c) !== null) continue;
      const res = classifyMoveNightmare(board, r, c, attacker, renju);
      if (!res) continue;
      if (res.five) {
        return { move: { row: r, col: c }, line: [{ row: r, col: c }] };
      }
      if (res.win) {
        if (!winFourMove) {
          winFourMove = {
            move: { row: r, col: c },
            line: [{ row: r, col: c }, { row: res.b1r, col: res.b1c }, { row: res.b2r, col: res.b2c }],
          };
        }
      } else if (defRenjuBlk && forbiddenReason(board, res.br, res.bc) !== null) {
        // Defender's only blocking square is forbidden for renju black
        if (!winFourMove) {
          winFourMove = {
            move: { row: r, col: c },
            line: [{ row: r, col: c }, { row: res.br, col: res.bc }],
          };
        }
      } else {
        rootCands.push(r * SIZE + c);
      }
    }
  }

  if (winFourMove) return winFourMove;
  if (maxDepth <= 1 || rootCands.length === 0) return null;

  const stamp = ++currentStamp;
  let nodes = 0;
  let timedOut = false;

  function dfs(depth, candIdxs, forcedIdx, h1, h2) {
    if (++nodes > maxNodes || depth >= maxDepth) return null;
    if ((nodes & 1023) === 0 && deadline > 0 && performance.now() >= deadline) {
      timedOut = true;
      return null;
    }

    const remDepth = maxDepth - depth;
    const kh1 = (h1 ^ Math.imul(forcedIdx + 2, 0x9e3779b1)) | 0;
    const kh2 = (h2 ^ Math.imul(forcedIdx + 2, 0x85ebca6b)) | 0;
    const slot = kh1 & TT_MASK;
    if (ttStamp[slot] === stamp && ttKey1[slot] === kh1 && ttKey2[slot] === kh2 && ttRem[slot] >= remDepth) {
      return null;
    }

    const singles = [];
    if (forcedIdx !== -1) {
      const r = (forcedIdx / SIZE) | 0, c = forcedIdx % SIZE;
      if (board[r][c] !== null) return null;
      if (attRenjuBlk && forbiddenReason(board, r, c) !== null) return null;
      const res = classifyMoveNightmare(board, r, c, attacker, renju);
      if (!res) return null;
      if (res.win) {
        const line = [{ row: r, col: c }];
        if (!res.five) line.push({ row: res.b1r, col: res.b1c }, { row: res.b2r, col: res.b2c });
        return { move: { row: r, col: c }, line };
      }
      if (defRenjuBlk && forbiddenReason(board, res.br, res.bc) !== null) {
        return { move: { row: r, col: c }, line: [{ row: r, col: c }, { row: res.br, col: res.bc }] };
      }
      singles.push({ r, c, br: res.br, bc: res.bc, idx: forcedIdx });
    } else {
      for (let i = 0; i < candIdxs.length; i++) {
        const idx = candIdxs[i];
        const r = (idx / SIZE) | 0, c = idx % SIZE;
        if (board[r][c] !== null) continue;
        if (attRenjuBlk && forbiddenReason(board, r, c) !== null) continue;
        const res = classifyMoveNightmare(board, r, c, attacker, renju);
        if (!res) continue;
        if (res.win) {
          const line = [{ row: r, col: c }];
          if (!res.five) line.push({ row: res.b1r, col: res.b1c }, { row: res.b2r, col: res.b2c });
          return { move: { row: r, col: c }, line };
        }
        if (defRenjuBlk && forbiddenReason(board, res.br, res.bc) !== null) {
          return { move: { row: r, col: c }, line: [{ row: r, col: c }, { row: res.br, col: res.bc }] };
        }
        singles.push({ r, c, br: res.br, bc: res.bc, idx });
      }
    }

    if (depth + 1 >= maxDepth || singles.length === 0) {
      ttStamp[slot] = stamp; ttKey1[slot] = kh1; ttKey2[slot] = kh2; ttRem[slot] = remDepth;
      return null;
    }

    for (let i = 0; i < singles.length; i++) {
      const { r, c, br, bc, idx } = singles[i];
      board[r][c] = attacker;

      const defRes = classifyMoveNightmare(board, br, bc, defender, renju);
      if (defRes && defRes.win) {
        board[r][c] = null;
        continue;
      }

      const nextForcedIdx = defRes ? (defRes.br * SIZE + defRes.bc) : -1;
      board[br][bc] = defender;

      const nextCands = [];
      if (nextForcedIdx === -1) {
        const seen = new Uint8Array(225);
        for (let d = 0; d < 4; d++) {
          const dr = DIRS[d][0], dc = DIRS[d][1];
          for (let s = -4; s <= 4; s++) {
            if (s === 0) continue;
            const nr = r + dr * s, nc = c + dc * s;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === null) {
              const nIdx = nr * SIZE + nc;
              if (!seen[nIdx]) { seen[nIdx] = 1; nextCands.push(nIdx); }
            }
          }
        }
        if (forcedIdx === -1) {
          for (let j = 0; j < singles.length; j++) {
            const sIdx = singles[j].idx;
            if (!seen[sIdx] && board[singles[j].r][singles[j].c] === null) {
              seen[sIdx] = 1; nextCands.push(sIdx);
            }
          }
        } else {
          for (let j = 0; j < candIdxs.length; j++) {
            const cIdx = candIdxs[j];
            const cr = (cIdx / SIZE) | 0, cc = cIdx % SIZE;
            if (!seen[cIdx] && board[cr][cc] === null) {
              seen[cIdx] = 1; nextCands.push(cIdx);
            }
          }
        }
      } else {
        for (let j = 0; j < candIdxs.length; j++) nextCands.push(candIdxs[j]);
        for (let d = 0; d < 4; d++) {
          const dr = DIRS[d][0], dc = DIRS[d][1];
          for (let s = -4; s <= 4; s++) {
            if (s === 0) continue;
            const nr = r + dr * s, nc = c + dc * s;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === null) {
              nextCands.push(nr * SIZE + nc);
            }
          }
        }
      }

      const bIdx = br * SIZE + bc;
      const nh1 = h1 ^ Z1[attacker][idx] ^ Z1[defender][bIdx];
      const nh2 = h2 ^ Z2[attacker][idx] ^ Z2[defender][bIdx];

      const sub = dfs(depth + 1, nextCands, nextForcedIdx, nh1, nh2);
      board[br][bc] = null;
      board[r][c] = null;

      if (sub) {
        return {
          move: { row: r, col: c },
          line: [{ row: r, col: c }, { row: br, col: bc }, ...sub.line],
        };
      }
      if (timedOut || nodes > maxNodes) return null;
    }

    if (!timedOut && nodes <= maxNodes) {
      ttStamp[slot] = stamp; ttKey1[slot] = kh1; ttKey2[slot] = kh2; ttRem[slot] = remDepth;
    }
    return null;
  }

  return dfs(0, rootCands, -1, 0, 0);
}

// Check if `board` has an open-4 move for `player` passing through (r, c)
function hasOpenFourThrough(board, r, c, player, renju) {
  const isRenjuBlk = renju && player === 0;
  for (let d = 0; d < 4; d++) {
    const dr = DIRS[d][0], dc = DIRS[d][1];
    for (let s = -4; s <= 4; s++) {
      if (s === 0) continue;
      const nr = r + dr * s, nc = c + dc * s;
      if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE || board[nr][nc] !== null) continue;
      if (isRenjuBlk && forbiddenReason(board, nr, nc) !== null) continue;
      const res = classifyMoveNightmare(board, nr, nc, player, renju);
      if (res && res.win && !res.five) return true;
    }
  }
  return false;
}

// Find blocking squares for an open-3 placed at (r, c) by `attacker`
function getOpenThreeBlocks(board, r, c, attacker, defender, renju) {
  const blocks = [];
  const seen = new Uint8Array(225);
  const defRenjuBlk = renju && defender === 0;

  for (let d = 0; d < 4; d++) {
    const dr = DIRS[d][0], dc = DIRS[d][1];
    for (let s = -4; s <= 4; s++) {
      if (s === 0) continue;
      const nr = r + dr * s, nc = c + dc * s;
      if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE || board[nr][nc] !== null) continue;
      const idx = nr * SIZE + nc;
      if (seen[idx]) continue;
      seen[idx] = 1;
      if (defRenjuBlk && forbiddenReason(board, nr, nc) !== null) continue;
      board[nr][nc] = defender;
      const stillOpen4 = hasOpenFourThrough(board, r, c, attacker, renju);
      board[nr][nc] = null;
      if (!stillOpen4) {
        blocks.push({ r: nr, c: nc });
      }
    }
  }
  return blocks;
}

// Iterative-deepening VCT search (continuous threes and fours) within `deadline`
function findNightmareVCT(srcBoard, attacker, allowedRootSet, maxDepth, renju, deadline) {
  const board = srcBoard.map((row) => row.slice());
  const defender = 1 - attacker;
  const attRenjuBlk = renju && attacker === 0;
  const defRenjuBlk = renju && defender === 0;
  let nodes = 0;
  let timedOut = false;

  // Check if defender already has an immediate 5 or open-4 on current board
  function defenderHasImmediateWin() {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] !== null) continue;
        if (defRenjuBlk && forbiddenReason(board, r, c) !== null) continue;
        const res = classifyMoveNightmare(board, r, c, defender, renju);
        if (res && res.win) return true;
      }
    }
    return false;
  }

  function collectDefenderCounterFours(seenMask) {
    const cfs = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] !== null) continue;
        const idx = r * SIZE + c;
        if (seenMask[idx]) continue;
        if (defRenjuBlk && forbiddenReason(board, r, c) !== null) continue;
        const res = classifyMoveNightmare(board, r, c, defender, renju);
        if (res && !res.win) {
          cfs.push({ r, c, br: res.br, bc: res.bc, isCounterFour: true });
        }
      }
    }
    return cfs;
  }

  function vct(depth, curMaxDepth, forcedR, forcedC) {
    if ((++nodes & 511) === 0 && performance.now() >= deadline) {
      timedOut = true;
      return null;
    }
    if (depth >= curMaxDepth) return null;

    // Fast VCF check at leaf / interior
    if (depth > 0 && forcedR === -1) {
      const quickVcf = findNightmareVCF(board, attacker, 10, 4000, renju, deadline);
      if (quickVcf) return quickVcf.move;
      if (performance.now() >= deadline) { timedOut = true; return null; }
    }

    const fours = [];
    const threes = [];

    if (forcedR !== -1) {
      if (board[forcedR][forcedC] !== null) return null;
      if (attRenjuBlk && forbiddenReason(board, forcedR, forcedC) !== null) return null;
      const res = classifyMoveNightmare(board, forcedR, forcedC, attacker, renju);
      if (res) {
        if (res.win) return { row: forcedR, col: forcedC };
        if (defRenjuBlk && forbiddenReason(board, res.br, res.bc) !== null) {
          return { row: forcedR, col: forcedC };
        }
        fours.push({ r: forcedR, c: forcedC, br: res.br, bc: res.bc });
      } else {
        // Check if forced block creates an open-3
        board[forcedR][forcedC] = attacker;
        const isOpen3 = hasOpenFourThrough(board, forcedR, forcedC, attacker, renju);
        board[forcedR][forcedC] = null;
        if (isOpen3) threes.push({ r: forcedR, c: forcedC, tw: 1 });
      }
    } else {
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          if (board[r][c] !== null) continue;
          if (depth === 0 && allowedRootSet && !allowedRootSet[r * SIZE + c]) continue;
          if (!hasNeighbor(board, r, c)) continue;
          if (attRenjuBlk && forbiddenReason(board, r, c) !== null) continue;

          const res = classifyMoveNightmare(board, r, c, attacker, renju);
          if (res) {
            if (res.win) return { row: r, col: c };
            if (defRenjuBlk && forbiddenReason(board, res.br, res.bc) !== null) {
              return { row: r, col: c };
            }
            fours.push({ r, c, br: res.br, bc: res.bc });
          } else if (depth + 2 < curMaxDepth) {
            board[r][c] = attacker;
            if (hasOpenFourThrough(board, r, c, attacker, renju)) {
              const tw = countThreeWindows(board, r, c, attacker);
              threes.push({ r, c, tw });
            }
            board[r][c] = null;
          }
        }
      }
    }

    // 1. Try fours first
    for (let i = 0; i < fours.length; i++) {
      if (timedOut) return null;
      const { r, c, br, bc } = fours[i];
      board[r][c] = attacker;
      const defRes = classifyMoveNightmare(board, br, bc, defender, renju);
      if (defRes && defRes.win) {
        board[r][c] = null;
        continue;
      }
      board[br][bc] = defender;
      const sub = defRes
        ? vct(depth + 1, curMaxDepth, defRes.br, defRes.bc)
        : vct(depth + 1, curMaxDepth, -1, -1);
      board[br][bc] = null;
      board[r][c] = null;
      if (sub) return { row: r, col: c };
    }

    if (depth + 2 >= curMaxDepth || threes.length === 0) return null;

    // 2. Try open threes (ordered by threat richness, capped per node)
    threes.sort((a, b) => b.tw - a.tw);
    const tLim = Math.min(threes.length, depth === 0 ? 12 : 6);
    for (let i = 0; i < tLim; i++) {
      if (timedOut) return null;
      const { r, c } = threes[i];
      board[r][c] = attacker;

      // Defender can ignore open-3 if defender already has 5 or open-4
      if (defenderHasImmediateWin()) {
        board[r][c] = null;
        continue;
      }

      const blocks = getOpenThreeBlocks(board, r, c, attacker, defender, renju);
      if (blocks.length === 0) {
        // Double open-3 or no legal single block (e.g. renju forbidden blocks): check defender counter-fours
        const seenMask = new Uint8Array(225);
        const cfs = collectDefenderCounterFours(seenMask);
        if (cfs.length === 0) {
          board[r][c] = null;
          return { row: r, col: c };
        }
        let allFail = true;
        for (let k = 0; k < cfs.length; k++) {
          const cf = cfs[k];
          board[cf.r][cf.c] = defender;
          const sub = vct(depth + 2, curMaxDepth, cf.br, cf.bc);
          board[cf.r][cf.c] = null;
          if (!sub) { allFail = false; break; }
        }
        board[r][c] = null;
        if (allFail) return { row: r, col: c };
        continue;
      }

      const seenMask = new Uint8Array(225);
      for (let k = 0; k < blocks.length; k++) seenMask[blocks[k].r * SIZE + blocks[k].c] = 1;
      const cfs = collectDefenderCounterFours(seenMask);
      const defs = blocks.concat(cfs);

      let allDefensesLose = true;
      for (let k = 0; k < defs.length; k++) {
        const d = defs[k];
        board[d.r][d.c] = defender;
        let sub;
        if (d.isCounterFour) {
          sub = vct(depth + 2, curMaxDepth, d.br, d.bc);
        } else {
          const cfRes = classifyMoveNightmare(board, d.r, d.c, defender, renju);
          if (cfRes && cfRes.win) {
            sub = null;
          } else if (cfRes) {
            sub = vct(depth + 2, curMaxDepth, cfRes.br, cfRes.bc);
          } else {
            sub = vct(depth + 1, curMaxDepth, -1, -1);
          }
        }
        board[d.r][d.c] = null;
        if (!sub) {
          allDefensesLose = false;
          break;
        }
      }

      board[r][c] = null;
      if (allDefensesLose) return { row: r, col: c };
    }

    return null;
  }

  for (let d = 3; d <= maxDepth; d += 2) {
    if (performance.now() >= deadline) break;
    const res = vct(0, d, -1, -1);
    if (res) return res;
    if (timedOut) break;
  }
  return null;
}

// Preallocated incremental line-pattern Alpha-Beta engine (zero search allocation)
class GomokuNightmareAB {
  constructor() {
    this.b = new Int8Array(225);
    this.board2d = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
    this.lineBMask = new Uint16Array(LINE_COUNT);
    this.lineWMask = new Uint16Array(LINE_COUNT);
    this.lineS0 = new Int32Array(LINE_COUNT);
    this.lineS1 = new Int32Array(LINE_COUNT);
    this.lineF0 = new Uint8Array(LINE_COUNT);
    this.lineF1 = new Uint8Array(LINE_COUNT);
    this.lineT0 = new Uint8Array(LINE_COUNT);
    this.lineT1 = new Uint8Array(LINE_COUNT);

    this.totalS0 = 0; this.totalS1 = 0;
    this.totalF0 = 0; this.totalF1 = 0;
    this.totalT0 = 0; this.totalT1 = 0;

    this.nb2Count = new Uint8Array(225);
    this.hashHi = 0;
    this.hashLo = 0;
    this.renju = false;

    // Per-ply preallocated candidate buffers
    this.candIdx = new Uint8Array(NM_MAX_PLY * 225);
    this.candScore = new Int32Array(NM_MAX_PLY * 225);
    this.rootIdx = new Uint8Array(16);
    this.killer1 = new Int16Array(NM_MAX_PLY);
    this.killer2 = new Int16Array(NM_MAX_PLY);

    // Persistent TT
    this.ttHi = new Int32Array(NM_TT_SIZE);
    this.ttLo = new Int32Array(NM_TT_SIZE);
    this.ttScore = new Int32Array(NM_TT_SIZE);
    this.ttMove = new Int16Array(NM_TT_SIZE);
    this.ttDepth = new Int8Array(NM_TT_SIZE);
    this.ttBoundStamp = new Int32Array(NM_TT_SIZE);
    this.stamp = 0;

    this.nodes = 0;
    this.deadline = 0;
    this.aborted = false;
    this.rootDepth = 1;
  }

  load(board, renju) {
    this.b.fill(-1);
    this.nb2Count.fill(0);
    this.lineBMask.fill(0);
    this.lineWMask.fill(0);
    this.hashHi = 0;
    this.hashLo = 0;
    this.renju = renju;

    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const v = board[r][c];
        this.board2d[r][c] = v;
        if (v === null) continue;
        const idx = r * SIZE + c;
        this.b[idx] = v;
        this.hashHi ^= Z1[v][idx];
        this.hashLo ^= Z2[v][idx];
        const nbs = NEIGHBOR2[idx];
        for (let i = 0; i < nbs.length; i++) this.nb2Count[nbs[i]]++;
        for (let d = 0; d < 4; d++) {
          const lid = CELL_LINE[idx * 4 + d];
          const bit = 1 << CELL_POS[idx * 4 + d];
          if (v === 0) this.lineBMask[lid] |= bit;
          else this.lineWMask[lid] |= bit;
        }
      }
    }

    this.totalS0 = 0; this.totalS1 = 0;
    this.totalF0 = 0; this.totalF1 = 0;
    this.totalT0 = 0; this.totalT1 = 0;
    for (let lid = 0; lid < LINE_COUNT; lid++) {
      evalLineMasks(this.lineBMask[lid], this.lineWMask[lid], LINE_LEN[lid], renju);
      this.lineS0[lid] = evalTmpS0; this.lineS1[lid] = evalTmpS1;
      this.lineF0[lid] = evalTmpF0; this.lineF1[lid] = evalTmpF1;
      this.lineT0[lid] = evalTmpT0; this.lineT1[lid] = evalTmpT1;
      this.totalS0 += evalTmpS0; this.totalS1 += evalTmpS1;
      this.totalF0 += evalTmpF0; this.totalF1 += evalTmpF1;
      this.totalT0 += evalTmpT0; this.totalT1 += evalTmpT1;
    }
  }

  update4Lines(idx) {
    const renju = this.renju;
    for (let d = 0; d < 4; d++) {
      const lid = CELL_LINE[idx * 4 + d];
      this.totalS0 -= this.lineS0[lid]; this.totalS1 -= this.lineS1[lid];
      this.totalF0 -= this.lineF0[lid]; this.totalF1 -= this.lineF1[lid];
      this.totalT0 -= this.lineT0[lid]; this.totalT1 -= this.lineT1[lid];
      evalLineMasks(this.lineBMask[lid], this.lineWMask[lid], LINE_LEN[lid], renju);
      this.lineS0[lid] = evalTmpS0; this.lineS1[lid] = evalTmpS1;
      this.lineF0[lid] = evalTmpF0; this.lineF1[lid] = evalTmpF1;
      this.lineT0[lid] = evalTmpT0; this.lineT1[lid] = evalTmpT1;
      this.totalS0 += evalTmpS0; this.totalS1 += evalTmpS1;
      this.totalF0 += evalTmpF0; this.totalF1 += evalTmpF1;
      this.totalT0 += evalTmpT0; this.totalT1 += evalTmpT1;
    }
  }

  place(idx, side) {
    const r = (idx / SIZE) | 0, c = idx % SIZE;
    this.b[idx] = side;
    this.board2d[r][c] = side;
    this.hashHi ^= Z1[side][idx];
    this.hashLo ^= Z2[side][idx];
    const nbs = NEIGHBOR2[idx];
    for (let i = 0; i < nbs.length; i++) this.nb2Count[nbs[i]]++;
    for (let d = 0; d < 4; d++) {
      const lid = CELL_LINE[idx * 4 + d];
      const bit = 1 << CELL_POS[idx * 4 + d];
      if (side === 0) this.lineBMask[lid] |= bit;
      else this.lineWMask[lid] |= bit;
    }
    this.update4Lines(idx);
  }

  unplace(idx, side) {
    const r = (idx / SIZE) | 0, c = idx % SIZE;
    this.b[idx] = -1;
    this.board2d[r][c] = null;
    this.hashHi ^= Z1[side][idx];
    this.hashLo ^= Z2[side][idx];
    const nbs = NEIGHBOR2[idx];
    for (let i = 0; i < nbs.length; i++) this.nb2Count[nbs[i]]--;
    for (let d = 0; d < 4; d++) {
      const lid = CELL_LINE[idx * 4 + d];
      const bit = 1 << CELL_POS[idx * 4 + d];
      if (side === 0) this.lineBMask[lid] &= ~bit;
      else this.lineWMask[lid] &= ~bit;
    }
    this.update4Lines(idx);
  }

  evaluate(side) {
    const myS = side === 0 ? this.totalS0 : this.totalS1;
    const opS = side === 0 ? this.totalS1 : this.totalS0;
    const myF = side === 0 ? this.totalF0 : this.totalF1;
    const opF = side === 0 ? this.totalF1 : this.totalF0;
    const myT = side === 0 ? this.totalT0 : this.totalT1;
    const opT = side === 0 ? this.totalT1 : this.totalT0;

    if (myS >= 900000) return NM_MATE;
    if (opS >= 900000) return -NM_MATE;

    let bonus = 0;
    if (myF > 0) bonus += 400000;
    else if (opF >= 2) bonus -= 200000;
    else if (opF === 1) bonus -= opT > 0 ? 16000 : 5000;
    else if (myT > 0) bonus += 9000;
    else if (opT >= 2) bonus -= 22000;
    else if (opT === 1) bonus -= 3200;

    return ((myS * 1.08 - opS) | 0) + bonus;
  }

  // Score an empty cell using its 4 line bitmasks (attack + defense delta)
  scoreCell(idx, side) {
    const renju = this.renju;
    let atk = 0, def = 0;
    let atkF = 0, defF = 0, atkT = 0, defT = 0;

    for (let d = 0; d < 4; d++) {
      const lid = CELL_LINE[idx * 4 + d];
      const bit = 1 << CELL_POS[idx * 4 + d];
      const len = LINE_LEN[lid];
      const bm = this.lineBMask[lid];
      const wm = this.lineWMask[lid];

      if (side === 0) {
        evalLineMasks(bm | bit, wm, len, renju);
        atk += evalTmpS0 - this.lineS0[lid];
        atkF += evalTmpF0 - this.lineF0[lid];
        atkT += evalTmpT0 - this.lineT0[lid];

        evalLineMasks(bm, wm | bit, len, renju);
        def += evalTmpS1 - this.lineS1[lid];
        defF += evalTmpF1 - this.lineF1[lid];
        defT += evalTmpT1 - this.lineT1[lid];
      } else {
        evalLineMasks(bm, wm | bit, len, renju);
        atk += evalTmpS1 - this.lineS1[lid];
        atkF += evalTmpF1 - this.lineF1[lid];
        atkT += evalTmpT1 - this.lineT1[lid];

        evalLineMasks(bm | bit, wm, len, renju);
        def += evalTmpS0 - this.lineS0[lid];
        defF += evalTmpF0 - this.lineF0[lid];
        defT += evalTmpT0 - this.lineT0[lid];
      }
    }

    if (atk >= 900000) return 50000000;
    if (def >= 900000) return 25000000;
    if (atkF >= 2) return 10000000 + atk;
    if (defF >= 2) return 8000000 + def;
    let s = (atk * 1.15 > def * 1.3 ? atk * 1.15 : def * 1.3) | 0;
    if (atkF > 0) s += 4000;
    if (defF > 0) s += 6000;
    if (atkT > 0) s += 1200;
    if (defT > 0) s += 1500;
    if (atkF + atkT >= 2) s += 15000;
    if (defF + defT >= 2) s += 12000;
    return s;
  }

  genTopCands(ply, side, ttMove) {
    const offset = ply * 225;
    const b = this.b;
    const nb = this.nb2Count;
    const isRenjuBlk = this.renju && side === 0;
    const k1 = this.killer1[ply];
    const k2 = this.killer2[ply];
    let count = 0;

    for (let idx = 0; idx < 225; idx++) {
      if (b[idx] !== -1 || nb[idx] === 0) continue;
      if (isRenjuBlk) {
        const r = (idx / SIZE) | 0, c = idx % SIZE;
        if (forbiddenReason(this.board2d, r, c) !== null) continue;
      }
      let sc = this.scoreCell(idx, side);
      if (idx === ttMove) sc += 100000000;
      else if (idx === k1) sc += 500000;
      else if (idx === k2) sc += 300000;
      this.candIdx[offset + count] = idx;
      this.candScore[offset + count] = sc;
      count++;
    }

    const lim = count < NM_MAX_CANDS ? count : NM_MAX_CANDS;
    for (let i = 0; i < lim; i++) {
      let best = i;
      let bestSc = this.candScore[offset + i];
      for (let j = i + 1; j < count; j++) {
        if (this.candScore[offset + j] > bestSc) {
          bestSc = this.candScore[offset + j];
          best = j;
        }
      }
      if (best !== i) {
        const ti = this.candIdx[offset + i];
        this.candIdx[offset + i] = this.candIdx[offset + best];
        this.candIdx[offset + best] = ti;
        const ts = this.candScore[offset + i];
        this.candScore[offset + i] = this.candScore[offset + best];
        this.candScore[offset + best] = ts;
      }
    }
    return lim;
  }

  search(depth, alpha, beta, side, ply) {
    if ((++this.nodes & 1023) === 0 && performance.now() >= this.deadline) {
      this.aborted = true;
      return 0;
    }
    if (this.aborted) return 0;

    // Check immediate 5 already on board (opponent just made 5)
    const oppS = side === 0 ? this.totalS1 : this.totalS0;
    if (oppS >= 900000) return -NM_MATE + ply;

    if (depth <= 0 || ply >= NM_MAX_PLY - 1) {
      return this.evaluate(side);
    }

    const origAlpha = alpha;
    const kh1 = (this.hashHi ^ (side ? 0x55555555 : 0)) | 0;
    const kh2 = (this.hashLo ^ (side ? 0x33333333 : 0)) | 0;
    const ttIdx = (kh1 >>> 0) & NM_TT_MASK;
    const bs = this.ttBoundStamp[ttIdx];
    const ttBound = bs & 3;
    const ttStamp = bs >> 2;
    let ttMove = -1;

    if (ttBound !== NM_TT_NONE && this.ttHi[ttIdx] === kh1 && this.ttLo[ttIdx] === kh2) {
      ttMove = this.ttMove[ttIdx];
      if ((beta - alpha) === 1 && this.ttDepth[ttIdx] >= depth) {
        let val = this.ttScore[ttIdx];
        if (val > NM_MATE - 1000) val -= ply;
        else if (val < -NM_MATE + 1000) val += ply;
        if (ttBound === NM_TT_EXACT) return val;
        if (ttBound === NM_TT_LOWER && val >= beta) return val;
        if (ttBound === NM_TT_UPPER && val <= alpha) return val;
      }
    }

    const count = this.genTopCands(ply, side, ttMove);
    if (count === 0) return 0;

    const offset = ply * 225;
    let bestScore = -NM_MATE - 100;
    let bestMove = this.candIdx[offset];

    for (let i = 0; i < count; i++) {
      const idx = this.candIdx[offset + i];
      const prevMyF = side === 0 ? this.totalF0 : this.totalF1;
      const prevMyT = side === 0 ? this.totalT0 : this.totalT1;

      this.place(idx, side);

      const myS = side === 0 ? this.totalS0 : this.totalS1;
      if (myS >= 900000) {
        this.unplace(idx, side);
        return NM_MATE - ply - 1;
      }

      const newMyF = side === 0 ? this.totalF0 : this.totalF1;
      const newMyT = side === 0 ? this.totalT0 : this.totalT1;
      const isThreat = (newMyF > prevMyF) || (newMyT > prevMyT);
      const ext = (isThreat && ply < this.rootDepth + 6 && ply < NM_MAX_PLY - 4) ? 1 : 0;

      let score;
      if (i === 0) {
        score = -this.search(depth - 1 + ext, -beta, -alpha, 1 - side, ply + 1);
      } else {
        let red = 0;
        if (depth >= 3 && i >= 4 && !isThreat && ext === 0) {
          red = 1 + (depth >= 6 && i >= 8 ? 1 : 0);
          if (depth - 1 - red < 0) red = depth - 1;
        }
        score = -this.search(depth - 1 - red, -alpha - 1, -alpha, 1 - side, ply + 1);
        if (!this.aborted && red > 0 && score > alpha) {
          score = -this.search(depth - 1, -alpha - 1, -alpha, 1 - side, ply + 1);
        }
        if (!this.aborted && score > alpha && score < beta) {
          score = -this.search(depth - 1 + ext, -beta, -alpha, 1 - side, ply + 1);
        }
      }

      this.unplace(idx, side);
      if (this.aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = idx;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) {
            if (this.killer1[ply] !== idx) {
              this.killer2[ply] = this.killer1[ply];
              this.killer1[ply] = idx;
            }
            let stored = bestScore;
            if (stored > NM_MATE - 1000) stored += ply;
            else if (stored < -NM_MATE + 1000) stored -= ply;
            this.ttHi[ttIdx] = kh1;
            this.ttLo[ttIdx] = kh2;
            this.ttScore[ttIdx] = stored;
            this.ttMove[ttIdx] = bestMove;
            this.ttDepth[ttIdx] = depth;
            this.ttBoundStamp[ttIdx] = (this.stamp << 2) | NM_TT_LOWER;
            return bestScore;
          }
        }
      }
    }

    if (!this.aborted) {
      let stored = bestScore;
      if (stored > NM_MATE - 1000) stored += ply;
      else if (stored < -NM_MATE + 1000) stored -= ply;
      const bound = bestScore > origAlpha ? NM_TT_EXACT : NM_TT_UPPER;
      this.ttHi[ttIdx] = kh1;
      this.ttLo[ttIdx] = kh2;
      this.ttScore[ttIdx] = stored;
      this.ttMove[ttIdx] = bestMove;
      this.ttDepth[ttIdx] = depth;
      this.ttBoundStamp[ttIdx] = (this.stamp << 2) | bound;
    }
    return bestScore;
  }

  choose(board, side, rootCands, renju, deadline) {
    this.load(board, renju);
    this.deadline = deadline;
    this.nodes = 0;
    this.aborted = false;
    this.stamp = (this.stamp + 1) & 0x1FFFFFFF;
    this.killer1.fill(-1);
    this.killer2.fill(-1);

    const rootCount = Math.min(rootCands.length, 16);
    const rootIdx = this.rootIdx;
    for (let i = 0; i < rootCount; i++) {
      rootIdx[i] = rootCands[i].row * SIZE + rootCands[i].col;
    }

    let bestIdx = rootIdx[0];
    let bestScore = 0;

    for (let depth = 1; depth <= 16; depth++) {
      this.rootDepth = depth;
      let alpha = -NM_MATE - 100;
      const beta = NM_MATE + 100;
      let iterBestIdx = rootIdx[0];
      let iterBestScore = -NM_MATE - 100;
      let firstFinished = false;

      for (let i = 0; i < rootCount; i++) {
        const idx = rootIdx[i];
        this.place(idx, side);
        let score;
        if ((side === 0 ? this.totalS0 : this.totalS1) >= 900000) {
          score = NM_MATE - 1;
        } else if (i === 0) {
          score = -this.search(depth - 1, -beta, -alpha, 1 - side, 1);
        } else {
          score = -this.search(depth - 1, -alpha - 1, -alpha, 1 - side, 1);
          if (!this.aborted && score > alpha) {
            score = -this.search(depth - 1, -beta, -alpha, 1 - side, 1);
          }
        }
        this.unplace(idx, side);

        if (this.aborted) break;
        if (i === 0) firstFinished = true;

        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestIdx = idx;
          if (score > alpha) alpha = score;
        }
      }

      if (this.aborted) {
        if (firstFinished) {
          bestIdx = iterBestIdx;
          bestScore = iterBestScore;
        }
        break;
      }

      bestIdx = iterBestIdx;
      bestScore = iterBestScore;

      for (let i = 1; i < rootCount; i++) {
        if (rootIdx[i] === bestIdx) {
          for (let j = i; j > 0; j--) rootIdx[j] = rootIdx[j - 1];
          rootIdx[0] = bestIdx;
          break;
        }
      }

      if (bestScore >= NM_MATE - 100) break;
      if (performance.now() >= deadline) break;
    }

    return { row: (bestIdx / SIZE) | 0, col: bestIdx % SIZE };
  }
}

const nmAB = new GomokuNightmareAB();

function getNightmareMove(state, me) {
  const startTime = performance.now();
  const botMs = (state._options && state._options.botMs) || 400;
  const deadline = startTime + botMs;
  const board = state.board.map((row) => row.slice());
  const opp = 1 - me;
  const renju = !!(state._options && (state._options.renju === true || state._options.renju === 'true'));
  const renjuBlack = me === 0 && renju;

  // Empty board -> center
  let hasStones = false;
  for (let r = 0; r < SIZE && !hasStones; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== null) { hasStones = true; break; }
    }
  }
  if (!hasStones) {
    const mid = (SIZE - 1) / 2 | 0;
    return { row: mid, col: mid };
  }

  // 1. Win now / block opponent's immediate five (four on board)
  const oppFives = [];
  const rawCands = [];
  let whiteForbiddenWin = null;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== null) continue;
      const myRes = !(renjuBlack && forbiddenReason(board, r, c) !== null)
        ? classifyMoveNightmare(board, r, c, me, renju) : null;
      if (myRes && myRes.five) {
        return { row: r, col: c };
      }

      const oppRes = !(renju && opp === 0 && forbiddenReason(board, r, c) !== null)
        ? classifyMoveNightmare(board, r, c, opp, renju) : null;
      if (oppRes && oppRes.five) {
        oppFives.push({ row: r, col: c });
      }

      // Distance-2 neighbor check for candidates
      let near = false;
      for (let dr = -2; dr <= 2 && !near; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] !== null) {
            near = true; break;
          }
        }
      }
      if (!near) continue;
      if (renjuBlack && forbiddenReason(board, r, c) !== null) continue;

      const atk = evaluate(board, r, c, me);
      const def = evaluate(board, r, c, opp);
      let sc = Math.max(atk * 1.15, def * 1.35) + Math.min(atk, def) * 0.2;
      if (myRes && myRes.win) sc += 500000;
      if (oppRes && oppRes.win) sc += 300000;
      if (!whiteForbiddenWin && renju && me === 1 && myRes && !myRes.win && forbiddenReason(board, myRes.br, myRes.bc) !== null) {
        whiteForbiddenWin = { row: r, col: c };
      }
      rawCands.push({ row: r, col: c, score: sc });
    }
  }

  if (oppFives.length > 0) {
    const legalBlocks = oppFives.filter((m) => !(renjuBlack && forbiddenReason(board, m.row, m.col) !== null));
    if (legalBlocks.length === 1) return legalBlocks[0];
    if (legalBlocks.length > 1) {
      let bestBlock = legalBlocks[0];
      let bestSc = -1;
      for (const m of legalBlocks) {
        const sc = evaluate(board, m.row, m.col, me) + evaluate(board, m.row, m.col, opp);
        if (sc > bestSc) { bestSc = sc; bestBlock = m; }
      }
      return bestBlock;
    }
  }

  if (whiteForbiddenWin) return whiteForbiddenWin;

  if (rawCands.length === 0) {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] === null && !(renjuBlack && forbiddenReason(board, r, c) !== null)) {
          return { row: r, col: c };
        }
      }
    }
    return { pass: true };
  }

  rawCands.sort((a, b) => b.score - a.score);

  // 2. Deeper VCF for me
  const vcfDeadline = Math.min(deadline - 20, startTime + botMs * 0.30);
  const myVcf = findNightmareVCF(board, me, 20, 80000, renju, vcfDeadline);
  if (myVcf) return myVcf.move;

  // 3. Filter out moves that leave opponent with a VCF (or break existing opponent VCF)
  const oppVcfCheckDeadline = Math.min(deadline - 20, startTime + botMs * 0.48);
  const oppVcfNow = findNightmareVCF(board, opp, 16, 40000, renju, oppVcfCheckDeadline);

  const testPool = [];
  const seenTest = new Uint8Array(225);
  if (oppVcfNow && oppVcfNow.line) {
    for (let i = 0; i < oppVcfNow.line.length; i++) {
      const p = oppVcfNow.line[i];
      if (board[p.row][p.col] !== null) continue;
      if (renjuBlack && forbiddenReason(board, p.row, p.col) !== null) continue;
      const idx = p.row * SIZE + p.col;
      if (!seenTest[idx]) {
        seenTest[idx] = 1;
        testPool.push({ row: p.row, col: p.col, score: 1000000 - i * 1000 });
      }
    }
  }
  for (let i = 0; i < rawCands.length && testPool.length < 28; i++) {
    const cd = rawCands[i];
    const idx = cd.row * SIZE + cd.col;
    if (!seenTest[idx]) {
      seenTest[idx] = 1;
      testPool.push(cd);
    }
  }

  const safeCands = [];
  const filterBudgetEnd = Math.min(deadline - 20, startTime + botMs * 0.52);
  for (let i = 0; i < testPool.length; i++) {
    if (performance.now() >= filterBudgetEnd) {
      // Out of filter budget: keep remaining candidates as fallback if needed
      if (safeCands.length === 0) safeCands.push(testPool[i]);
      continue;
    }
    const cd = testPool[i];
    const myFour = classifyMoveNightmare(board, cd.row, cd.col, me, renju);
    board[cd.row][cd.col] = me;
    let oppHasVcf = false;
    if (myFour && !myFour.win) {
      // Opponent must block our four first; check if blocking gives opp a counter-four or leaves opp's VCF intact
      const defRes = classifyMoveNightmare(board, myFour.br, myFour.bc, opp, renju);
      if (defRes && defRes.win) {
        oppHasVcf = true;
      } else if (defRes || oppVcfNow) {
        board[myFour.br][myFour.bc] = opp;
        oppHasVcf = !!findNightmareVCF(board, opp, 12, 8000, renju, filterBudgetEnd);
        board[myFour.br][myFour.bc] = null;
      }
    } else {
      oppHasVcf = !!findNightmareVCF(board, opp, 12, 10000, renju, filterBudgetEnd);
    }
    board[cd.row][cd.col] = null;
    if (!oppHasVcf) safeCands.push(cd);
  }

  const activeCands = safeCands.length > 0 ? safeCands : rawCands;
  if (activeCands.length === 1) {
    return { row: activeCands[0].row, col: activeCands[0].col };
  }

  // 4. VCT (continuous threes and fours) with ~1/3 time share
  const vctDeadline = Math.min(deadline - 20, performance.now() + botMs * 0.34);
  if (vctDeadline > performance.now() + 5) {
    const allowedSet = new Uint8Array(225);
    for (let i = 0; i < activeCands.length; i++) {
      allowedSet[activeCands[i].row * SIZE + activeCands[i].col] = 1;
    }
    const vctMove = findNightmareVCT(board, me, allowedSet, 11, renju, vctDeadline);
    if (vctMove) return vctMove;
  }

  // 5. Iterative-deepening alpha-beta until deadline
  return nmAB.choose(board, me, activeCands, renju, deadline);
}

// ==================== Skill Mode Bot (`gkSkills`) ====================

function buildSealedMask(state) {
  const mask = new Uint8Array(225);
  if (state && Array.isArray(state.seals)) {
    for (let i = 0; i < state.seals.length; i++) {
      const s = state.seals[i];
      if (s && s.turnsLeft > 0 && s.row >= 0 && s.row < SIZE && s.col >= 0 && s.col < SIZE) {
        mask[s.row * SIZE + s.col] = 1;
      }
    }
  }
  return mask;
}

function getAvailableSkills(state, me) {
  if (!skillsUnlocked(state)) return [];
  const hand = state.skills && state.skills[me];
  if (!Array.isArray(hand)) return [];
  const used = (state.skillsUsed && Array.isArray(state.skillsUsed[me])) ? state.skillsUsed[me] : [];
  return hand.filter((sk) => !used.includes(sk));
}

function evalSkillCell(board, sealed, r, c, player) {
  board[r][c] = player;
  let score = 0;
  let threats = 0;

  for (let d = 0; d < 4; d++) {
    const dr = DIRS[d][0], dc = DIRS[d][1];
    let count = 1, open = 0;
    for (let i = 1; i < 5; i++) {
      const nr = r + dr * i, nc = c + dc * i;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) count++;
      else {
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === null && !sealed[nr * SIZE + nc]) open++;
        break;
      }
    }
    for (let i = 1; i < 5; i++) {
      const nr = r - dr * i, nc = c - dc * i;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) count++;
      else {
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === null && !sealed[nr * SIZE + nc]) open++;
        break;
      }
    }
    if (count >= 5) {
      score += 100000;
    } else if (count === 4 && open >= 2) {
      score += 20000;
      threats += 2;
    } else if (count === 4 && open >= 1) {
      score += 10000;
      threats++;
    } else if (count === 3 && open >= 2) {
      score += 2000;
      threats++;
    } else if (count === 3 && open >= 1) {
      score += 200;
    } else if (count === 2 && open >= 2) {
      score += 15;
    } else if (count === 2 && open >= 1) {
      score += 4;
    } else {
      score += 1;
    }
  }

  if (threats >= 2) score += 35000;
  board[r][c] = null;
  return score;
}

function findImmediateWins(board, sealed, side) {
  const wins = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== null || sealed[r * SIZE + c]) continue;
      if (!hasNeighbor(board, r, c)) continue;
      board[r][c] = side;
      const win = hasFiveAt(board, r, c, side);
      board[r][c] = null;
      if (win) wins.push({ row: r, col: c });
    }
  }
  return wins;
}

function maxThreatNear(board, sealed, cr, cc, player, radius) {
  let best = 0;
  const r0 = Math.max(0, cr - radius), r1 = Math.min(SIZE - 1, cr + radius);
  const c0 = Math.max(0, cc - radius), c1 = Math.min(SIZE - 1, cc + radius);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (board[r][c] !== null || sealed[r * SIZE + c]) continue;
      const sc = evalSkillCell(board, sealed, r, c, player);
      if (sc > best) best = sc;
    }
  }
  return best;
}

function findWinningShift(board, sealed, me) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== me) continue;
      board[r][c] = null;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
          if (board[nr][nc] !== null || sealed[nr * SIZE + nc]) continue;
          board[nr][nc] = me;
          const win = hasFiveAt(board, nr, nc, me);
          board[nr][nc] = null;
          if (win) {
            board[r][c] = me;
            return { skill: 'shift', from: { row: r, col: c }, to: { row: nr, col: nc } };
          }
        }
      }
      board[r][c] = me;
    }
  }
  return null;
}

function findBestBlowForWins(board, sealed, me, opp, oppWinSpots) {
  const seen = new Uint8Array(225);
  const targets = [];
  for (let i = 0; i < oppWinSpots.length; i++) {
    const wp = oppWinSpots[i];
    for (let d = 0; d < 4; d++) {
      const dr = DIRS[d][0], dc = DIRS[d][1];
      for (let s = -4; s <= 4; s++) {
        if (s === 0) continue;
        const nr = wp.row + dr * s, nc = wp.col + dc * s;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (board[nr][nc] !== opp) continue;
        const idx = nr * SIZE + nc;
        if (!seen[idx]) {
          seen[idx] = 1;
          targets.push({ row: nr, col: nc });
        }
      }
    }
  }

  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    board[t.row][t.col] = null;
    const remWins = findImmediateWins(board, sealed, opp).length;
    const oppThreat = maxThreatNear(board, sealed, t.row, t.col, opp, 4);
    const myThreat = maxThreatNear(board, sealed, t.row, t.col, me, 4);
    board[t.row][t.col] = opp;

    const sc = -remWins * 1000000 - oppThreat + myThreat * 0.4;
    if (remWins < oppWinSpots.length && sc > bestScore) {
      bestScore = sc;
      best = { row: t.row, col: t.col, remWins };
    }
  }
  return best;
}

function findBestOffensiveBlow(board, sealed, me, opp) {
  const stones = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== opp) continue;
      let conn = 0;
      for (let d = 0; d < 4; d++) {
        const dr = DIRS[d][0], dc = DIRS[d][1];
        for (let s = -2; s <= 2; s++) {
          if (s === 0) continue;
          const nr = r + dr * s, nc = c + dc * s;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === opp) conn++;
        }
      }
      stones.push({ row: r, col: c, conn });
    }
  }
  stones.sort((a, b) => b.conn - a.conn);
  const pool = stones.slice(0, 24);

  let best = null;
  let bestGain = 0;
  for (let i = 0; i < pool.length; i++) {
    const s = pool[i];
    const beforeOpp = maxThreatNear(board, sealed, s.row, s.col, opp, 4);
    const beforeMe = maxThreatNear(board, sealed, s.row, s.col, me, 4);
    if (beforeOpp < 2000 && beforeMe < 2000) continue;

    board[s.row][s.col] = null;
    const afterOpp = maxThreatNear(board, sealed, s.row, s.col, opp, 4);
    const afterMe = maxThreatNear(board, sealed, s.row, s.col, me, 4);
    const myWinsAfter = findImmediateWins(board, sealed, me).length;
    board[s.row][s.col] = opp;

    const oppDrop = beforeOpp - afterOpp;
    const meBoost = afterMe - beforeMe;
    let gain = oppDrop + meBoost * 1.1;
    if (myWinsAfter >= 2) gain += 100000;
    else if (myWinsAfter === 1 && beforeMe < 100000) gain += 18000;
    if (beforeOpp >= 20000 && afterOpp < 10000) gain += 25000;

    if (gain > bestGain) {
      bestGain = gain;
      best = { row: s.row, col: s.col, gain, beforeOpp, afterOpp, myWinsAfter };
    }
  }
  return best;
}

function findBestDoubleMove(board, sealed, me, opp, topCands, oppWinSpots) {
  // Defensive double: block 2 simultaneous opponent winning points
  if (oppWinSpots.length === 2) {
    const p1 = oppWinSpots[0], p2 = oppWinSpots[1];
    if (!sealed[p1.row * SIZE + p1.col] && !sealed[p2.row * SIZE + p2.col]) {
      const pairs = [[p1, p2], [p2, p1]];
      for (const [a, b] of pairs) {
        board[a.row][a.col] = me;
        const firstWin = hasFiveAt(board, a.row, a.col, me);
        board[b.row][b.col] = me;
        const secondWin = hasFiveAt(board, b.row, b.col, me);
        board[b.row][b.col] = null;
        board[a.row][a.col] = null;
        if (firstWin || !secondWin) {
          return {
            skill: 'double',
            stones: [{ row: a.row, col: a.col }, { row: b.row, col: b.col }],
            value: 1000000,
          };
        }
      }
    }
    return null;
  }

  // Offensive double: pair top attack/candidate cells to create open-four or double threat
  const pool = topCands.slice(0, 8);
  let best = null;
  let bestVal = 0;

  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const a = pool[i], b = pool[j];
      if (a.row === b.row && a.col === b.col) continue;
      const orders = [[a, b], [b, a]];
      for (const [s1, s2] of orders) {
        board[s1.row][s1.col] = me;
        const firstWin = hasFiveAt(board, s1.row, s1.col, me);
        board[s2.row][s2.col] = me;
        const secondWin = hasFiveAt(board, s2.row, s2.col, me);
        if (!firstWin && secondWin) {
          board[s2.row][s2.col] = null;
          board[s1.row][s1.col] = null;
          continue;
        }
        const oppWins = findImmediateWins(board, sealed, opp).length;
        let val = 0;
        if (oppWins === 0) {
          const myWins = findImmediateWins(board, sealed, me).length;
          if (myWins >= 2) {
            val = 500000 + myWins * 10000 + s1.atk + s2.atk;
          } else {
            const tA = maxThreatNear(board, sealed, s1.row, s1.col, me, 4);
            const tB = maxThreatNear(board, sealed, s2.row, s2.col, me, 4);
            const peak = Math.max(tA, tB);
            if (myWins === 1 && peak >= 100000) {
              val = 12000 + s1.atk + s2.atk;
            } else if (peak >= 35000) {
              val = 45000 + peak;
            } else if (peak >= 20000) {
              val = 30000 + peak;
            }
          }
        }
        board[s2.row][s2.col] = null;
        board[s1.row][s1.col] = null;
        if (val > bestVal) {
          bestVal = val;
          best = {
            skill: 'double',
            stones: [{ row: s1.row, col: s1.col }, { row: s2.row, col: s2.col }],
            value: val,
          };
        }
        break; // only need second order if the first order violated gk_double_no_five
      }
    }
  }
  return best;
}

function findBestOffensiveShift(board, sealed, me, opp, topCands) {
  const seen = new Uint8Array(225);
  const myStones = [];
  for (let i = 0; i < Math.min(topCands.length, 6); i++) {
    const cd = topCands[i];
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const nr = cd.row + dr, nc = cd.col + dc;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (board[nr][nc] !== me) continue;
        const idx = nr * SIZE + nc;
        if (!seen[idx]) {
          seen[idx] = 1;
          myStones.push({ row: nr, col: nc });
        }
      }
    }
  }

  let best = null;
  let bestVal = 0;
  for (let i = 0; i < Math.min(myStones.length, 18); i++) {
    const s = myStones[i];
    board[s.row][s.col] = null;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = s.row + dr, nc = s.col + dc;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (board[nr][nc] !== null || sealed[nr * SIZE + nc]) continue;
        board[nr][nc] = me;
        const oppWins = findImmediateWins(board, sealed, opp).length;
        if (oppWins === 0) {
          const myWins = findImmediateWins(board, sealed, me).length;
          if (myWins >= 2) {
            const val = 400000 + myWins * 10000;
            if (val > bestVal) {
              bestVal = val;
              best = {
                skill: 'shift',
                from: { row: s.row, col: s.col },
                to: { row: nr, col: nc },
                value: val,
              };
            }
          }
        }
        board[nr][nc] = null;
      }
    }
    board[s.row][s.col] = me;
  }
  return best;
}

function refineSkill(board, sealed, cands, me, opp) {
  const out = [];
  for (const cd of cands.slice(0, 10)) {
    board[cd.row][cd.col] = me;
    let reply = 0;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] !== null || sealed[r * SIZE + c] || !hasNeighbor(board, r, c)) continue;
        const v = evalSkillCell(board, sealed, r, c, opp);
        if (v > reply) reply = v;
      }
    }
    board[cd.row][cd.col] = null;
    out.push({ move: { row: cd.row, col: cd.col }, score: cd.score - 0.5 * reply });
  }
  return out;
}

function getSkillModeMove(state, me) {
  const board = state.board.map((row) => row.slice());
  const sealed = buildSealedMask(state);
  const opp = 1 - me;
  const diff = getDifficulty(state);
  const depth = getDepth(state, DEPTHS);
  const avail = getAvailableSkills(state, me);
  const has = (sk) => avail.includes(sk);

  // 1. Immediate winning stone placement
  const myWins = findImmediateWins(board, sealed, me);
  if (myWins.length > 0) return { row: myWins[0].row, col: myWins[0].col };

  // 2. Immediate winning shift
  if (has('shift')) {
    const winShift = findWinningShift(board, sealed, me);
    if (winShift) return winShift;
  }

  // 3. Defend opponent's immediate winning spots
  const oppWinSpots = findImmediateWins(board, sealed, opp);
  if (oppWinSpots.length >= 2) {
    if (has('blow')) {
      const blowDef = findBestBlowForWins(board, sealed, me, opp, oppWinSpots);
      if (blowDef && blowDef.remWins === 0) {
        return { skill: 'blow', row: blowDef.row, col: blowDef.col };
      }
    }
    if (has('double')) {
      const dblDef = findBestDoubleMove(board, sealed, me, opp, [], oppWinSpots);
      if (dblDef) return { skill: 'double', stones: dblDef.stones };
    }
    if (has('blow')) {
      const blowAny = findBestBlowForWins(board, sealed, me, opp, oppWinSpots);
      if (blowAny) return { skill: 'blow', row: blowAny.row, col: blowAny.col };
    }
  }

  // 4. Score all empty unsealed candidate points near stones
  const cands = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== null || sealed[r * SIZE + c]) continue;
      if (!hasNeighbor(board, r, c)) continue;
      const atk = evalSkillCell(board, sealed, r, c, me);
      const def = evalSkillCell(board, sealed, r, c, opp);
      let score;
      if (atk >= 100000) score = atk * 3;
      else if (def >= 100000) score = def * 2.5;
      else score = Math.max(atk * 1.15, def * 1.35) + Math.min(atk, def) * 0.2;
      cands.push({ row: r, col: c, score, atk, def });
    }
  }
  cands.sort((a, b) => b.score - a.score);

  // If opponent has exactly 1 unsealed winning spot, block it (or blow if it leaves a double threat)
  if (oppWinSpots.length === 1) {
    const bp = oppWinSpots[0];
    if (has('blow') && diff !== 'easy') {
      board[bp.row][bp.col] = me;
      const oppAfterBlock = maxThreatNear(board, sealed, bp.row, bp.col, opp, 4);
      board[bp.row][bp.col] = null;
      if (oppAfterBlock >= 20000) {
        const blowDef = findBestBlowForWins(board, sealed, me, opp, oppWinSpots);
        if (blowDef && blowDef.remWins === 0) {
          return { skill: 'blow', row: blowDef.row, col: blowDef.col };
        }
      }
    }
    return { row: bp.row, col: bp.col };
  }

  // 5. Offensive / tactical skill decisions
  if (avail.length > 0 && cands.length > 0) {
    const allowSkill = diff !== 'easy' || Math.random() < 0.45;
    if (allowSkill) {
      let bestDouble = null;
      if (has('double')) {
        bestDouble = findBestDoubleMove(board, sealed, me, opp, cands, oppWinSpots);
        if (bestDouble && bestDouble.value >= 500000) {
          return { skill: 'double', stones: bestDouble.stones };
        }
      }

      if (has('shift')) {
        const bestShift = findBestOffensiveShift(board, sealed, me, opp, cands);
        if (bestShift) {
          return { skill: 'shift', from: bestShift.from, to: bestShift.to };
        }
      }

      if (has('blow')) {
        const blow = findBestOffensiveBlow(board, sealed, me, opp);
        const blowThresh = diff === 'easy' ? 2000 : 12000;
        if (blow && (blow.beforeOpp >= 20000 || blow.myWinsAfter >= 2 || blow.gain >= blowThresh)) {
          return { skill: 'blow', row: blow.row, col: blow.col };
        }
      }

      if (bestDouble && bestDouble.value >= 30000) {
        return { skill: 'double', stones: bestDouble.stones };
      }

      if (has('seal') && cands[0] && oppWinSpots.length === 0) {
        let bestDef = cands[0];
        for (let i = 1; i < Math.min(cands.length, 6); i++) {
          if (cands[i].def > bestDef.def) bestDef = cands[i];
        }
        const sealReady = diff === 'easy'
          ? bestDef.def >= 2000
          : (diff === 'normal' ? bestDef.def >= 2000 && cands[0].atk < 10000 : bestDef.def >= 20000 && cands[0].atk < 10000);
        if (sealReady && bestDef.def < 100000) {
          return { skill: 'seal', row: bestDef.row, col: bestDef.col };
        }
      }
    }
  }

  // 6. Standard candidate selection (respecting seals)
  if (cands.length > 0) {
    if (depth >= 3) {
      const vcfBoard = board.map((row, r) => row.map((v, c) => (v === null && sealed[r * SIZE + c]) ? 2 : v));
      const vcfMove = findVCF(vcfBoard, me, 10, 12000, false);
      if (vcfMove && board[vcfMove.row][vcfMove.col] === null && !sealed[vcfMove.row * SIZE + vcfMove.col]) {
        return vcfMove;
      }
      const scored = refineSkill(board, sealed, cands, me, opp);
      scored.sort((a, b) => b.score - a.score);
      return pickFor(state, scored, PICK);
    }
    const scored = depth >= 2
      ? refineSkill(board, sealed, cands, me, opp)
      : cands.slice(0, 10).map((cd) => ({ move: { row: cd.row, col: cd.col }, score: cd.score }));
    return pickFor(state, scored, PICK);
  }

  // 7. Fallback when no neighboured unsealed empty cell exists
  const mid = (SIZE - 1) / 2 | 0;
  if (board[mid][mid] === null && !sealed[mid * SIZE + mid]) {
    return { row: mid, col: mid };
  }
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === null && !sealed[r * SIZE + c]) {
        return { row: r, col: c };
      }
    }
  }
  // Completely sealed empty cells left: try blow or shift
  if (has('blow')) {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] === opp) return { skill: 'blow', row: r, col: c };
      }
    }
  }
  return { pass: true };
}
