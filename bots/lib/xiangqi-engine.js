// bots/lib/xiangqi-engine.js
// Compact 16x16 padded-mailbox Xiangqi engine for nightmare mode.

const ROWS = 10;
const COLS = 9;
const RED = 0;
const BLACK = 1;

const EMPTY = 0;
const OFFBOARD = -1;

// Piece type IDs (1..7)
const K = 1, A = 2, E = 3, H = 4, R = 5, C = 6, P = 7;

// Piece codes: (side << 3) | type -> Red: 1..7, Black: 9..15
const RED_K = 1, RED_A = 2, RED_E = 3, RED_H = 4, RED_R = 5, RED_C = 6, RED_P = 7;
const BLACK_K = 9, BLACK_A = 10, BLACK_E = 11, BLACK_H = 12, BLACK_R = 13, BLACK_C = 14, BLACK_P = 15;

const MATE = 30000;
const MATE_BOUND = 29000;
const INF = 32000;
const MAX_PLY = 64;
const MAX_MOVES = 128;
const MAX_STACK = 128;
const MAX_HIST = 2048;
const QUIET_LIMIT = 120;

const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS; // 262144 entries
const TT_MASK = TT_SIZE - 1;
const TT_NONE = 0, TT_EXACT = 1, TT_LOWER = 2, TT_UPPER = 3;

// Padded 16x16 board helpers: row r in 0..9 -> mr = r + 3, col c in 0..8 -> mc = c + 3
function toSq(r, c) { return ((r + 3) << 4) | (c + 3); }
function sqRow(sq) { return (sq >> 4) - 3; }
function sqCol(sq) { return (sq & 15) - 3; }

// Palace mask (1 = Red palace, 2 = Black palace) and home-side mask (-1 offboard, 0 Red half, 1 Black half)
const PALACE = new Uint8Array(256);
const HOME_SIDE = new Int8Array(256);
HOME_SIDE.fill(-1);

for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const sq = toSq(r, c);
    HOME_SIDE[sq] = r >= 5 ? RED : BLACK;
    if (c >= 3 && c <= 5) {
      if (r >= 7) PALACE[sq] = 1;
      else if (r <= 2) PALACE[sq] = 2;
    }
  }
}

// Piece values: middlegame / endgame (index 0..7)
const MG_VAL = new Int16Array([0, 0, 200, 200, 400, 900, 450, 80]);
const EG_VAL = new Int16Array([0, 0, 210, 210, 440, 950, 400, 140]);
const DELTA_VAL = new Int16Array([0, 10000, 210, 210, 450, 950, 450, 150]);
const MVV_VAL = new Int16Array([0, 100, 20, 20, 40, 90, 45, 10]);
const NON_PAWN_VAL = new Int16Array([0, 0, 0, 0, 400, 900, 450, 0]);
const PHASE_W = new Int8Array([0, 0, 0, 0, 2, 4, 2, 0]); // max phase = 32

// Piece-square tables from Red's perspective (row 0 = Black's back rank, row 9 = Red's back rank)
const PST_RAW_MG = {
  [K]: [
    [0, 0, 0,  0,  0,  0, 0, 0, 0],
    [0, 0, 0,  0,  0,  0, 0, 0, 0],
    [0, 0, 0,  0,  0,  0, 0, 0, 0],
    [0, 0, 0,  0,  0,  0, 0, 0, 0],
    [0, 0, 0,  0,  0,  0, 0, 0, 0],
    [0, 0, 0,  0,  0,  0, 0, 0, 0],
    [0, 0, 0,  0,  0,  0, 0, 0, 0],
    [0, 0, 0, -6, -4, -6, 0, 0, 0],
    [0, 0, 0,  0,  4,  0, 0, 0, 0],
    [0, 0, 0,  4, 10,  4, 0, 0, 0],
  ],
  [A]: [
    [0, 0, 0, 0,  0, 0, 0, 0, 0],
    [0, 0, 0, 0,  0, 0, 0, 0, 0],
    [0, 0, 0, 0,  0, 0, 0, 0, 0],
    [0, 0, 0, 0,  0, 0, 0, 0, 0],
    [0, 0, 0, 0,  0, 0, 0, 0, 0],
    [0, 0, 0, 0,  0, 0, 0, 0, 0],
    [0, 0, 0, 0,  0, 0, 0, 0, 0],
    [0, 0, 0, 0,  0, 0, 0, 0, 0],
    [0, 0, 0, 0, 12, 0, 0, 0, 0],
    [0, 0, 0, 6,  0, 6, 0, 0, 0],
  ],
  [E]: [
    [0, 0,  0, 0,  0, 0,  0, 0, 0],
    [0, 0,  0, 0,  0, 0,  0, 0, 0],
    [0, 0,  0, 0,  0, 0,  0, 0, 0],
    [0, 0,  0, 0,  0, 0,  0, 0, 0],
    [0, 0,  0, 0,  0, 0,  0, 0, 0],
    [0, 0,  6, 0,  0, 0,  6, 0, 0],
    [0, 0,  0, 0,  0, 0,  0, 0, 0],
    [2, 0,  0, 0, 14, 0,  0, 0, 2],
    [0, 0,  0, 0,  0, 0,  0, 0, 0],
    [0, 0,  6, 0,  0, 0,  6, 0, 0],
  ],
  [H]: [
    [  4,  8, 16, 12,  4, 12, 16,  8,  4],
    [  4, 10, 28, 16,  8, 16, 28, 10,  4],
    [ 12, 14, 16, 20, 18, 20, 16, 14, 12],
    [  8, 24, 18, 24, 20, 24, 18, 24,  8],
    [  6, 16, 14, 18, 16, 18, 14, 16,  6],
    [  4, 12, 16, 14, 12, 14, 16, 12,  4],
    [  2,  6,  8,  6, 10,  6,  8,  6,  2],
    [  4,  2,  8,  8,  4,  8,  8,  2,  4],
    [  0,  2,  4,  4, -2,  4,  4,  2,  0],
    [  0, -4,  0,  0,  0,  0,  0, -4,  0],
  ],
  [R]: [
    [ 14, 14, 12, 18, 16, 18, 12, 14, 14],
    [ 16, 20, 18, 24, 26, 24, 18, 20, 16],
    [ 12, 12, 12, 18, 18, 18, 12, 12, 12],
    [ 12, 18, 16, 22, 22, 22, 16, 18, 12],
    [ 12, 14, 12, 18, 18, 18, 12, 14, 12],
    [ 12, 16, 14, 20, 20, 20, 14, 16, 12],
    [  6, 10,  8, 14, 14, 14,  8, 10,  6],
    [  4,  8,  6, 14, 12, 14,  6,  8,  4],
    [  8,  4,  8, 16,  8, 16,  8,  4,  8],
    [ -2, 10,  6, 14, 12, 14,  6, 10, -2],
  ],
  [C]: [
    [  6,  4,  0, -10, -12, -10,  0,  4,  6],
    [  2,  2,  0,  -4,  -14, -4,  0,  2,  2],
    [  2,  2,  0, -10,  -8, -10,  0,  2,  2],
    [  0,  0, -2,   4,  10,   4, -2,  0,  0],
    [  0,  0,  0,   2,   8,   2,  0,  0,  0],
    [ -2,  0,  4,   2,   6,   2,  4,  0, -2],
    [  0,  0,  0,   2,   4,   2,  0,  0,  0],
    [  4,  0,  8,   6,  10,   6,  8,  0,  4],
    [  0,  2,  4,   6,   6,   6,  4,  2,  0],
    [  0,  0,  2,   6,   6,   6,  2,  0,  0],
  ],
  [P]: [
    [ 0,  3,  6,  9, 12,  9,  6,  3,  0],
    [18, 36, 56, 80, 96, 80, 56, 36, 18],
    [14, 26, 42, 60, 74, 60, 42, 26, 14],
    [10, 20, 30, 40, 50, 40, 30, 20, 10],
    [ 6, 12, 18, 22, 26, 22, 18, 12,  6],
    [ 2,  0,  6,  0,  8,  0,  6,  0,  2],
    [ 0,  0, -2,  0,  4,  0, -2,  0,  0],
    [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
    [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
    [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  ],
};

const PST_RAW_EG = {
  [K]: [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 4, 8, 4, 0, 0, 0],
    [0, 0, 0, 4, 8, 4, 0, 0, 0],
    [0, 0, 0, 0, 4, 0, 0, 0, 0],
  ],
  [A]: PST_RAW_MG[A],
  [E]: PST_RAW_MG[E],
  [H]: PST_RAW_MG[H],
  [R]: PST_RAW_MG[R],
  [C]: [
    [ 0,  0,  0, -4, -6, -4,  0,  0,  0],
    [ 0,  0,  0,  0, -4,  0,  0,  0,  0],
    [ 0,  0,  0, -2,  0, -2,  0,  0,  0],
    [ 0,  0,  0,  2,  6,  2,  0,  0,  0],
    [ 0,  0,  0,  2,  4,  2,  0,  0,  0],
    [ 0,  0,  2,  2,  4,  2,  2,  0,  0],
    [ 0,  0,  0,  0,  2,  0,  0,  0,  0],
    [ 0,  0,  4,  4,  6,  4,  4,  0,  0],
    [ 0,  0,  2,  4,  4,  4,  2,  0,  0],
    [ 0,  0,  0,  2,  2,  2,  0,  0,  0],
  ],
  [P]: [
    [ 0,  6, 12, 18, 22, 18, 12,  6,  0],
    [24, 46, 68, 96,112, 96, 68, 46, 24],
    [18, 34, 52, 74, 88, 74, 52, 34, 18],
    [12, 24, 36, 48, 58, 48, 36, 24, 12],
    [ 8, 16, 22, 28, 32, 28, 22, 16,  8],
    [ 0,  0,  4,  0,  6,  0,  4,  0,  0],
    [ 0,  0,  0,  0,  2,  0,  0,  0,  0],
    [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
    [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
    [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  ],
};

// Precompute signed PSQT indexed by (piece << 8) | sq
const PSQT_MG = new Int16Array(16 * 256);
const PSQT_EG = new Int16Array(16 * 256);

for (let type = 1; type <= 7; type++) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const sq = toSq(r, c);
      const redP = (RED << 3) | type;
      const blkP = (BLACK << 3) | type;
      PSQT_MG[(redP << 8) | sq] = MG_VAL[type] + PST_RAW_MG[type][r][c];
      PSQT_EG[(redP << 8) | sq] = EG_VAL[type] + PST_RAW_EG[type][r][c];
      PSQT_MG[(blkP << 8) | sq] = -(MG_VAL[type] + PST_RAW_MG[type][9 - r][c]);
      PSQT_EG[(blkP << 8) | sq] = -(EG_VAL[type] + PST_RAW_EG[type][9 - r][c]);
    }
  }
}

// Deterministic Zobrist keys (two 32-bit halves)
const ZOB_HI = new Int32Array(16 * 256);
const ZOB_LO = new Int32Array(16 * 256);
let rngState = 0x6D2B79F5;
function nextRand32() {
  rngState = (rngState + 0x6D2B79F5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) | 0;
}
for (let i = 0; i < 16 * 256; i++) {
  ZOB_HI[i] = nextRand32();
  ZOB_LO[i] = nextRand32();
}
const ZOB_TURN_HI = nextRand32();
const ZOB_TURN_LO = nextRand32();

// Move direction tables
const ORTHO = [-16, 16, -1, 1];
const DIAG = [-17, -15, 15, 17];
const ELEPH_D = [-34, -30, 30, 34];
const ELEPH_EYE = [-17, -15, 15, 17];
const HORSE_D = [-33, -31, 31, 33, -18, -14, 14, 18];
const HORSE_LEG = [-16, -16, 16, 16, -1, 1, -1, 1];
// Leg offsets from target square for attacking horse detection
const HORSE_CHK_LEG = [-17, -15, 15, 17, -17, -15, 15, 17];

const TYPE_MAP = { K: 1, A: 2, E: 3, B: 3, H: 4, N: 4, R: 5, C: 6, P: 7 };

// Standard initial Xiangqi setup for history replay
const INIT_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w';

class XiangqiEngine {
  constructor() {
    this.board = new Int8Array(256);
    this.boardSlot = new Int8Array(256);
    this.pieceSq = new Int16Array(64);
    this.pieceLen = new Int8Array(2);
    this.kingSq = new Int16Array(2);
    this.nonPawnMat = new Int16Array(2);

    this.side = RED;
    this.hashHi = 0;
    this.hashLo = 0;
    this.mgScore = 0;
    this.egScore = 0;
    this.phase = 0;
    this.quiet = 0;
    this.sp = 0;

    // Undo stack
    this.undoCapPiece = new Int8Array(MAX_STACK);
    this.undoCapSlot = new Int8Array(MAX_STACK);
    this.undoHashHi = new Int32Array(MAX_STACK);
    this.undoHashLo = new Int32Array(MAX_STACK);
    this.undoMg = new Int32Array(MAX_STACK);
    this.undoEg = new Int32Array(MAX_STACK);
    this.undoPhase = new Int16Array(MAX_STACK);
    this.undoQuiet = new Int16Array(MAX_STACK);
    this.undoNP0 = new Int16Array(MAX_STACK);
    this.undoNP1 = new Int16Array(MAX_STACK);
    this.undoMove = new Int32Array(MAX_STACK);

    // Repetition history stack (game plies + search plies)
    this.histHi = new Int32Array(MAX_HIST);
    this.histLo = new Int32Array(MAX_HIST);
    this.histMover = new Int8Array(MAX_HIST);
    this.histCheck = new Uint8Array(MAX_HIST);
    this.histLen = 0;

    // Preallocated move/score buffers per ply
    this.moveBuf = new Int32Array(MAX_PLY * MAX_MOVES);
    this.scoreBuf = new Int32Array(MAX_PLY * MAX_MOVES);
    this.rootMoves = new Int32Array(MAX_MOVES);
    this.rootScores = new Int32Array(MAX_MOVES);
    this.completedMoves = new Int32Array(MAX_MOVES);
    this.completedScores = new Int32Array(MAX_MOVES);

    // Transposition table (reused between moves)
    this.ttKeyHi = new Int32Array(TT_SIZE);
    this.ttKeyLo = new Int32Array(TT_SIZE);
    this.ttMove = new Int32Array(TT_SIZE);
    this.ttScore = new Int32Array(TT_SIZE);
    this.ttDepth = new Int8Array(TT_SIZE);
    this.ttBoundAge = new Uint8Array(TT_SIZE);
    this.ttAge = 0;

    // Killers & history heuristic
    this.killer1 = new Int32Array(MAX_PLY);
    this.killer2 = new Int32Array(MAX_PLY);
    this.history = new Int32Array(16 * 256);

    // Search control
    this.nodes = 0;
    this.deadline = 0;
    this.aborted = false;
    this.rootDepth = 1;
  }

  clearBoard() {
    this.board.fill(OFFBOARD);
    this.boardSlot.fill(-1);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        this.board[toSq(r, c)] = EMPTY;
      }
    }
    this.pieceSq.fill(-1);
    this.pieceLen[0] = 0;
    this.pieceLen[1] = 0;
    this.kingSq[0] = -1;
    this.kingSq[1] = -1;
    this.nonPawnMat[0] = 0;
    this.nonPawnMat[1] = 0;
    this.hashHi = 0;
    this.hashLo = 0;
    this.mgScore = 0;
    this.egScore = 0;
    this.phase = 0;
    this.quiet = 0;
    this.sp = 0;
  }

  placePiece(sq, side, type) {
    const p = (side << 3) | type;
    const slot = (side << 5) + this.pieceLen[side]++;
    this.board[sq] = p;
    this.boardSlot[sq] = slot;
    this.pieceSq[slot] = sq;
    if (type === K) this.kingSq[side] = sq;
    this.hashHi ^= ZOB_HI[(p << 8) | sq];
    this.hashLo ^= ZOB_LO[(p << 8) | sq];
    this.mgScore += PSQT_MG[(p << 8) | sq];
    this.egScore += PSQT_EG[(p << 8) | sq];
    this.phase += PHASE_W[type];
    this.nonPawnMat[side] += NON_PAWN_VAL[type];
  }

  loadFen(fen) {
    this.clearBoard();
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split('/');
    for (let r = 0; r < ROWS && r < rows.length; r++) {
      let c = 0;
      const line = rows[r];
      for (let i = 0; i < line.length && c < COLS; i++) {
        const ch = line[i];
        if (ch >= '1' && ch <= '9') {
          c += ch.charCodeAt(0) - 48;
        } else {
          const upper = ch.toUpperCase();
          const type = TYPE_MAP[upper];
          if (type) {
            const side = ch === upper ? RED : BLACK;
            this.placePiece(toSq(r, c), side, type);
          }
          c++;
        }
      }
    }
    const turnStr = (parts[1] || 'w').toLowerCase();
    this.side = (turnStr === 'b') ? BLACK : RED;
    if (this.side === BLACK) {
      this.hashHi ^= ZOB_TURN_HI;
      this.hashLo ^= ZOB_TURN_LO;
    }
  }

  loadBoard(board2d, turn) {
    this.clearBoard();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board2d[r][c];
        if (!cell) continue;
        const type = TYPE_MAP[cell.type];
        if (type) this.placePiece(toSq(r, c), cell.side, type);
      }
    }
    this.side = turn ? BLACK : RED;
    if (this.side === BLACK) {
      this.hashHi ^= ZOB_TURN_HI;
      this.hashLo ^= ZOB_TURN_LO;
    }
  }

  loadPosition(pos) {
    if (!pos) {
      this.loadFen(INIT_FEN);
    } else if (typeof pos === 'string') {
      this.loadFen(pos);
    } else if (Array.isArray(pos.board)) {
      this.loadBoard(pos.board, pos.currentPlayer || 0);
    } else if (Array.isArray(pos)) {
      this.loadBoard(pos, 0);
    } else {
      this.loadFen(INIT_FEN);
    }
  }

  boardsMatch(board2d) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board2d[r][c];
        const p = this.board[toSq(r, c)];
        if (!cell) {
          if (p !== EMPTY) return false;
        } else {
          const expected = (cell.side << 3) | TYPE_MAP[cell.type];
          if (p !== expected) return false;
        }
      }
    }
    return true;
  }

  loadState(state, playerIndex) {
    const moveHistory = state.moveHistory || [];
    this.histLen = 0;
    let replayed = false;

    if (moveHistory.length > 0 && moveHistory.length + 1 < MAX_HIST) {
      this.loadFen(INIT_FEN);
      this.histHi[0] = this.hashHi;
      this.histLo[0] = this.hashLo;
      this.histMover[0] = -1;
      this.histCheck[0] = 0;
      let idx = 1;
      let ok = true;
      for (let i = 0; i < moveHistory.length; i++) {
        const hm = moveHistory[i];
        const fr = hm.fromRow !== undefined ? hm.fromRow : (hm.from && hm.from.row);
        const fc = hm.fromCol !== undefined ? hm.fromCol : (hm.from && hm.from.col);
        const tr = hm.toRow !== undefined ? hm.toRow : (hm.to && hm.to.row);
        const tc = hm.toCol !== undefined ? hm.toCol : (hm.to && hm.to.col);
        const fromSq = toSq(fr, fc);
        const to = toSq(tr, tc);
        const cap = this.board[to];
        const m = fromSq | (to << 8) | (cap << 16);
        const moverSide = this.side;
        if (this.board[fromSq] <= 0 || !this.makeMoveRaw(m)) {
          ok = false;
          break;
        }
        this.sp = 0; // keep undo stack flat during replay
        this.histHi[idx] = this.hashHi;
        this.histLo[idx] = this.hashLo;
        this.histMover[idx] = moverSide;
        this.histCheck[idx] = this.isInCheck(this.side) ? 1 : 0;
        idx++;
      }
      if (ok && this.side === playerIndex && this.boardsMatch(state.board)) {
        this.histLen = idx;
        replayed = true;
      }
    }

    if (!replayed) {
      this.loadBoard(state.board, playerIndex);
      this.histLen = 1;
      this.histHi[0] = this.hashHi;
      this.histLo[0] = this.hashLo;
      this.histMover[0] = -1;
      this.histCheck[0] = 0;
    }

    this.quiet = state._quiet || 0;
    this.sp = 0;
  }

  isInCheck(s) {
    const ksq = this.kingSq[s];
    if (ksq < 0) return true;
    const enemy = 1 - s;
    const base = enemy << 3;
    const enemyR = base | R;
    const enemyC = base | C;
    const enemyH = base | H;
    const enemyP = base | P;
    const b = this.board;

    // Rook & Cannon along 4 orthogonal rays
    for (let d = 0; d < 4; d++) {
      const dir = ORTHO[d];
      let sq = ksq + dir;
      while (b[sq] === EMPTY) sq += dir;
      if (b[sq] > 0) {
        if (b[sq] === enemyR) return true;
        sq += dir;
        while (b[sq] === EMPTY) sq += dir;
        if (b[sq] === enemyC) return true;
      }
    }

    // Horse attacks (leg is adjacent to horse, i.e. diagonal from king)
    for (let i = 0; i < 8; i++) {
      if (b[ksq + HORSE_D[i]] === enemyH && b[ksq + HORSE_CHK_LEG[i]] === EMPTY) {
        return true;
      }
    }

    // Pawn attacks
    if (enemy === RED) {
      if (b[ksq + 16] === enemyP) return true;
      if ((ksq >> 4) <= 7 && (b[ksq - 1] === enemyP || b[ksq + 1] === enemyP)) return true;
    } else {
      if (b[ksq - 16] === enemyP) return true;
      if ((ksq >> 4) >= 8 && (b[ksq - 1] === enemyP || b[ksq + 1] === enemyP)) return true;
    }

    return false;
  }

  kingsFacing() {
    const rSq = this.kingSq[RED];
    const bSq = this.kingSq[BLACK];
    if (rSq < 0 || bSq < 0) return false;
    if ((rSq & 15) !== (bSq & 15)) return false;
    const minSq = bSq < rSq ? bSq : rSq;
    const maxSq = bSq < rSq ? rSq : bSq;
    const b = this.board;
    for (let sq = minSq + 16; sq < maxSq; sq += 16) {
      if (b[sq] !== EMPTY) return false;
    }
    return true;
  }

  makeMoveRaw(m) {
    const from = m & 0xFF;
    const to = (m >> 8) & 0xFF;
    const mover = this.board[from];
    const cap = this.board[to];
    const sp = this.sp++;

    this.undoCapPiece[sp] = cap;
    this.undoCapSlot[sp] = this.boardSlot[to];
    this.undoHashHi[sp] = this.hashHi;
    this.undoHashLo[sp] = this.hashLo;
    this.undoMg[sp] = this.mgScore;
    this.undoEg[sp] = this.egScore;
    this.undoPhase[sp] = this.phase;
    this.undoQuiet[sp] = this.quiet;
    this.undoNP0[sp] = this.nonPawnMat[0];
    this.undoNP1[sp] = this.nonPawnMat[1];
    this.undoMove[sp] = m;

    const moverSide = this.side;
    const moverSlot = this.boardSlot[from];
    const moverType = mover & 7;

    if (cap > 0) {
      const capSlot = this.boardSlot[to];
      const capType = cap & 7;
      const capSide = cap >> 3;
      this.pieceSq[capSlot] = -1;
      this.hashHi ^= ZOB_HI[(cap << 8) | to];
      this.hashLo ^= ZOB_LO[(cap << 8) | to];
      this.mgScore -= PSQT_MG[(cap << 8) | to];
      this.egScore -= PSQT_EG[(cap << 8) | to];
      this.phase -= PHASE_W[capType];
      this.nonPawnMat[capSide] -= NON_PAWN_VAL[capType];
      this.quiet = 0;
    } else {
      this.quiet++;
    }

    this.board[to] = mover;
    this.board[from] = EMPTY;
    this.boardSlot[to] = moverSlot;
    this.boardSlot[from] = -1;
    this.pieceSq[moverSlot] = to;
    if (moverType === K) this.kingSq[moverSide] = to;

    this.hashHi ^= ZOB_HI[(mover << 8) | from] ^ ZOB_HI[(mover << 8) | to] ^ ZOB_TURN_HI;
    this.hashLo ^= ZOB_LO[(mover << 8) | from] ^ ZOB_LO[(mover << 8) | to] ^ ZOB_TURN_LO;
    this.mgScore += PSQT_MG[(mover << 8) | to] - PSQT_MG[(mover << 8) | from];
    this.egScore += PSQT_EG[(mover << 8) | to] - PSQT_EG[(mover << 8) | from];

    this.side = 1 - moverSide;
    return true;
  }

  makeMove(m) {
    const moverSide = this.side;
    this.makeMoveRaw(m);
    if (this.isInCheck(moverSide) || this.kingsFacing()) {
      this.unmakeMove();
      return false;
    }
    return true;
  }

  unmakeMove() {
    const sp = --this.sp;
    const m = this.undoMove[sp];
    const from = m & 0xFF;
    const to = (m >> 8) & 0xFF;
    const cap = this.undoCapPiece[sp];
    const capSlot = this.undoCapSlot[sp];
    const mover = this.board[to];
    const moverSide = 1 - this.side;
    const moverSlot = this.boardSlot[to];

    this.side = moverSide;
    this.board[from] = mover;
    this.board[to] = cap;
    this.boardSlot[from] = moverSlot;
    this.boardSlot[to] = capSlot;
    this.pieceSq[moverSlot] = from;
    if ((mover & 7) === K) this.kingSq[moverSide] = from;
    if (capSlot >= 0) this.pieceSq[capSlot] = to;

    this.hashHi = this.undoHashHi[sp];
    this.hashLo = this.undoHashLo[sp];
    this.mgScore = this.undoMg[sp];
    this.egScore = this.undoEg[sp];
    this.phase = this.undoPhase[sp];
    this.quiet = this.undoQuiet[sp];
    this.nonPawnMat[0] = this.undoNP0[sp];
    this.nonPawnMat[1] = this.undoNP1[sp];
  }

  makeNullMove() {
    const sp = this.sp++;
    this.undoHashHi[sp] = this.hashHi;
    this.undoHashLo[sp] = this.hashLo;
    this.undoQuiet[sp] = this.quiet;
    this.hashHi ^= ZOB_TURN_HI;
    this.hashLo ^= ZOB_TURN_LO;
    this.quiet = 0;
    this.side = 1 - this.side;
  }

  unmakeNullMove() {
    const sp = --this.sp;
    this.side = 1 - this.side;
    this.hashHi = this.undoHashHi[sp];
    this.hashLo = this.undoHashLo[sp];
    this.quiet = this.undoQuiet[sp];
  }

  genMoves(buf, offset, capturesOnly) {
    const s = this.side;
    const enemy = 1 - s;
    const palaceCode = s + 1;
    const b = this.board;
    const start = s << 5;
    const end = start + this.pieceLen[s];
    let count = offset;

    for (let idx = start; idx < end; idx++) {
      const sq = this.pieceSq[idx];
      if (sq < 0) continue;
      const p = b[sq];
      const type = p & 7;

      switch (type) {
        case K: {
          for (let d = 0; d < 4; d++) {
            const to = sq + ORTHO[d];
            if (PALACE[to] !== palaceCode) continue;
            const t = b[to];
            if (t === EMPTY) {
              if (!capturesOnly) buf[count++] = sq | (to << 8);
            } else if (t > 0 && (t >> 3) === enemy) {
              buf[count++] = sq | (to << 8) | (t << 16);
            }
          }
          break;
        }
        case A: {
          for (let d = 0; d < 4; d++) {
            const to = sq + DIAG[d];
            if (PALACE[to] !== palaceCode) continue;
            const t = b[to];
            if (t === EMPTY) {
              if (!capturesOnly) buf[count++] = sq | (to << 8);
            } else if (t > 0 && (t >> 3) === enemy) {
              buf[count++] = sq | (to << 8) | (t << 16);
            }
          }
          break;
        }
        case E: {
          for (let d = 0; d < 4; d++) {
            const to = sq + ELEPH_D[d];
            if (HOME_SIDE[to] !== s) continue;
            if (b[sq + ELEPH_EYE[d]] !== EMPTY) continue;
            const t = b[to];
            if (t === EMPTY) {
              if (!capturesOnly) buf[count++] = sq | (to << 8);
            } else if (t > 0 && (t >> 3) === enemy) {
              buf[count++] = sq | (to << 8) | (t << 16);
            }
          }
          break;
        }
        case H: {
          for (let d = 0; d < 8; d++) {
            const to = sq + HORSE_D[d];
            const t = b[to];
            if (t < 0) continue;
            if (b[sq + HORSE_LEG[d]] !== EMPTY) continue;
            if (t === EMPTY) {
              if (!capturesOnly) buf[count++] = sq | (to << 8);
            } else if ((t >> 3) === enemy) {
              buf[count++] = sq | (to << 8) | (t << 16);
            }
          }
          break;
        }
        case R: {
          for (let d = 0; d < 4; d++) {
            const dir = ORTHO[d];
            let to = sq + dir;
            while (b[to] === EMPTY) {
              if (!capturesOnly) buf[count++] = sq | (to << 8);
              to += dir;
            }
            const t = b[to];
            if (t > 0 && (t >> 3) === enemy) {
              buf[count++] = sq | (to << 8) | (t << 16);
            }
          }
          break;
        }
        case C: {
          for (let d = 0; d < 4; d++) {
            const dir = ORTHO[d];
            let to = sq + dir;
            while (b[to] === EMPTY) {
              if (!capturesOnly) buf[count++] = sq | (to << 8);
              to += dir;
            }
            if (b[to] > 0) {
              to += dir;
              while (b[to] === EMPTY) to += dir;
              const t = b[to];
              if (t > 0 && (t >> 3) === enemy) {
                buf[count++] = sq | (to << 8) | (t << 16);
              }
            }
          }
          break;
        }
        case P: {
          const fwd = s === RED ? -16 : 16;
          let to = sq + fwd;
          let t = b[to];
          if (t === EMPTY) {
            if (!capturesOnly) buf[count++] = sq | (to << 8);
          } else if (t > 0 && (t >> 3) === enemy) {
            buf[count++] = sq | (to << 8) | (t << 16);
          }
          if (HOME_SIDE[sq] !== s) {
            to = sq - 1;
            t = b[to];
            if (t === EMPTY) {
              if (!capturesOnly) buf[count++] = sq | (to << 8);
            } else if (t > 0 && (t >> 3) === enemy) {
              buf[count++] = sq | (to << 8) | (t << 16);
            }
            to = sq + 1;
            t = b[to];
            if (t === EMPTY) {
              if (!capturesOnly) buf[count++] = sq | (to << 8);
            } else if (t > 0 && (t >> 3) === enemy) {
              buf[count++] = sq | (to << 8) | (t << 16);
            }
          }
          break;
        }
      }
    }
    return count - offset;
  }

  evaluate() {
    const p = this.phase > 32 ? 32 : this.phase;
    let score = ((this.mgScore * p + this.egScore * (32 - p)) / 32) | 0;

    const b = this.board;
    const pSq = this.pieceSq;

    // Per-side dynamic features (Red = +, Black = -)
    for (let s = 0; s < 2; s++) {
      const sign = s === RED ? 1 : -1;
      const start = s << 5;
      const end = start + this.pieceLen[s];
      let aCount = 0;
      let eCount = 0;
      let passedPawns = 0;
      let dynMg = 0;
      let dynEg = 0;

      for (let idx = start; idx < end; idx++) {
        const sq = pSq[idx];
        if (sq < 0) continue;
        const type = b[sq] & 7;

        if (type === A) {
          aCount++;
        } else if (type === E) {
          eCount++;
        } else if (type === R) {
          let mob = 0;
          for (let d = 0; d < 4; d++) {
            const dir = ORTHO[d];
            let to = sq + dir;
            while (b[to] === EMPTY) { mob++; to += dir; }
            if (b[to] > 0 && (b[to] >> 3) !== s) mob++;
          }
          dynMg += mob * 4;
          dynEg += mob * 5;
          // Open file bonus if no friendly pawns on this file
          const col = sq & 15;
          let hasOwnPawn = false;
          const ownP = (s << 3) | P;
          for (let mr = 3; mr <= 12; mr++) {
            if (b[(mr << 4) | col] === ownP) { hasOwnPawn = true; break; }
          }
          if (!hasOwnPawn) { dynMg += 12; dynEg += 8; }
        } else if (type === H) {
          let freeLegs = 0;
          for (let d = 0; d < 4; d++) {
            if (b[sq + ORTHO[d]] === EMPTY) freeLegs++;
          }
          const blocked = 4 - freeLegs;
          dynMg += freeLegs * 7 - blocked * 10;
          dynEg += freeLegs * 8 - blocked * 12;
        } else if (type === C) {
          // Central cannon bonus
          if ((sq & 15) === 7) { // col 4 => mc = 4 + 3 = 7
            dynMg += 24;
            dynEg += 10;
            const eKing = this.kingSq[1 - s];
            if (eKing >= 0 && (eKing & 15) === 7) {
              dynMg += 18;
            }
          }
        } else if (type === P) {
          if (HOME_SIDE[sq] !== s) {
            passedPawns++;
            const r = sqRow(sq);
            const adv = s === RED ? (4 - r) : (r - 5);
            if (adv >= 2) {
              const col = sqCol(sq);
              if (col >= 2 && col <= 6) {
                dynMg += 12;
                dynEg += 20;
              }
            }
          }
        }
      }

      if (passedPawns >= 2) {
        dynMg += 10;
        dynEg += 22;
      }

      // King exposure when missing advisors/elephants under enemy attack
      const enemyMat = this.nonPawnMat[1 - s];
      if (enemyMat >= 850) {
        if (aCount === 0) dynMg -= 55;
        else if (aCount === 1) dynMg -= 18;
        if (eCount === 0) dynMg -= 36;
        else if (eCount === 1) dynMg -= 12;
        if (aCount + eCount <= 1 && enemyMat >= 1300) dynMg -= 25;
      }

      const dyn = ((dynMg * p + dynEg * (32 - p)) / 32) | 0;
      score += sign * dyn;
    }

    const tempo = 8;
    return (this.side === RED ? score : -score) + tempo;
  }

  // Check repetition at curIdx = histLen - 1 + ply (before making next move)
  checkRepetition(ply) {
    const curIdx = this.histLen - 1 + ply;
    const hHi = this.hashHi;
    const hLo = this.hashLo;
    const minIdx = Math.max(0, curIdx - this.quiet);
    let firstMatch = -1;
    let matches = 0;

    for (let i = curIdx - 2; i >= minIdx; i -= 2) {
      if (this.histHi[i] === hHi && this.histLo[i] === hLo) {
        firstMatch = i;
        matches++;
        // Repetition entirely within search tree, or 3rd overall occurrence
        if (i >= this.histLen - 1 || matches >= 2) {
          return this.evalRepetitionCycle(firstMatch, curIdx, ply);
        }
      }
    }
    return INF;
  }

  // Matches games/chinesechess.js repetitionResult: perpetual checker loses
  evalRepetitionCycle(firstIdx, curIdx, ply) {
    const perp = [true, true];
    const moved = [false, false];
    for (let i = firstIdx + 1; i <= curIdx; i++) {
      const m = this.histMover[i];
      if (m < 0) continue;
      moved[m] = true;
      if (!this.histCheck[i]) perp[m] = false;
    }
    const redPerp = moved[RED] && perp[RED];
    const blkPerp = moved[BLACK] && perp[BLACK];
    let winner = -1;
    if (redPerp && !blkPerp) winner = BLACK;
    else if (blkPerp && !redPerp) winner = RED;

    if (winner < 0) return 0; // draw
    return winner === this.side ? (MATE - ply) : (-MATE + ply);
  }

  scoreMoves(offset, count, ttMove, ply) {
    const buf = this.moveBuf;
    const scores = this.scoreBuf;
    const b = this.board;
    const k1 = this.killer1[ply];
    const k2 = this.killer2[ply];
    const hist = this.history;

    for (let i = offset; i < offset + count; i++) {
      const m = buf[i];
      if (m === ttMove) {
        scores[i] = 3000000;
      } else {
        const cap = (m >> 16) & 0xF;
        if (cap > 0) {
          const att = b[m & 0xFF] & 7;
          scores[i] = 1000000 + MVV_VAL[cap & 7] * 16 - MVV_VAL[att];
        } else if (m === k1) {
          scores[i] = 900000;
        } else if (m === k2) {
          scores[i] = 800000;
        } else {
          const mover = b[m & 0xFF];
          const to = (m >> 8) & 0xFF;
          scores[i] = hist[(mover << 8) | to];
        }
      }
    }
  }

  scoreCaptures(offset, count) {
    const buf = this.moveBuf;
    const scores = this.scoreBuf;
    const b = this.board;
    for (let i = offset; i < offset + count; i++) {
      const m = buf[i];
      const cap = (m >> 16) & 7;
      const att = b[m & 0xFF] & 7;
      scores[i] = MVV_VAL[cap] * 16 - MVV_VAL[att];
    }
  }

  pickMove(offset, index, count) {
    const end = offset + count;
    let bestIdx = offset + index;
    let bestScore = this.scoreBuf[bestIdx];
    for (let j = bestIdx + 1; j < end; j++) {
      if (this.scoreBuf[j] > bestScore) {
        bestScore = this.scoreBuf[j];
        bestIdx = j;
      }
    }
    if (bestIdx !== offset + index) {
      const cur = offset + index;
      const tm = this.moveBuf[cur];
      this.moveBuf[cur] = this.moveBuf[bestIdx];
      this.moveBuf[bestIdx] = tm;
      const ts = this.scoreBuf[cur];
      this.scoreBuf[cur] = this.scoreBuf[bestIdx];
      this.scoreBuf[bestIdx] = ts;
    }
    return this.moveBuf[offset + index];
  }

  storeTT(depth, score, bound, move, ply) {
    if (this.aborted) return;
    const idx = (this.hashLo >>> 0) & TT_MASK;
    const curBound = this.ttBoundAge[idx] & 3;
    const curAge = this.ttBoundAge[idx] >> 2;
    if (curBound !== TT_NONE && curAge === this.ttAge && this.ttDepth[idx] > depth && bound !== TT_EXACT) {
      return;
    }
    let stored = score;
    if (stored > MATE_BOUND) stored += ply;
    else if (stored < -MATE_BOUND) stored -= ply;

    this.ttKeyHi[idx] = this.hashHi;
    this.ttKeyLo[idx] = this.hashLo;
    this.ttScore[idx] = stored;
    this.ttDepth[idx] = depth;
    this.ttBoundAge[idx] = (this.ttAge << 2) | bound;
    if (move !== 0) this.ttMove[idx] = move;
  }

  quiescence(alpha, beta, ply, inCheck) {
    if ((++this.nodes & 1023) === 0 && performance.now() >= this.deadline) {
      this.aborted = true;
      return 0;
    }
    if (this.aborted) return 0;
    if (ply >= MAX_PLY - 1) return this.evaluate();

    const offset = ply * MAX_MOVES;
    if (inCheck) {
      const count = this.genMoves(this.moveBuf, offset, false);
      this.scoreMoves(offset, count, 0, ply);
      let bestScore = -MATE + ply;
      let legal = 0;
      const hIdx = this.histLen + ply;

      for (let i = 0; i < count; i++) {
        const m = this.pickMove(offset, i, count);
        const moverSide = this.side;
        if (!this.makeMove(m)) continue;
        legal++;
        const givesCheck = this.isInCheck(this.side);
        this.histHi[hIdx] = this.hashHi;
        this.histLo[hIdx] = this.hashLo;
        this.histMover[hIdx] = moverSide;
        this.histCheck[hIdx] = givesCheck ? 1 : 0;

        const score = -this.quiescence(-beta, -alpha, ply + 1, givesCheck);
        this.unmakeMove();
        if (this.aborted) return 0;

        if (score > bestScore) bestScore = score;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) return alpha;
        }
      }
      return legal === 0 ? (-MATE + ply) : bestScore;
    }

    const standPat = this.evaluate();
    if (standPat >= beta) return standPat;
    if (standPat > alpha) alpha = standPat;

    const count = this.genMoves(this.moveBuf, offset, true);
    this.scoreCaptures(offset, count);
    const hIdx = this.histLen + ply;

    for (let i = 0; i < count; i++) {
      const m = this.pickMove(offset, i, count);
      const capType = (m >> 16) & 7;
      if (standPat + DELTA_VAL[capType] + 180 <= alpha) continue;

      const moverSide = this.side;
      if (!this.makeMove(m)) continue;
      const givesCheck = this.isInCheck(this.side);
      this.histHi[hIdx] = this.hashHi;
      this.histLo[hIdx] = this.hashLo;
      this.histMover[hIdx] = moverSide;
      this.histCheck[hIdx] = givesCheck ? 1 : 0;

      const score = -this.quiescence(-beta, -alpha, ply + 1, givesCheck);
      this.unmakeMove();
      if (this.aborted) return 0;

      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) return alpha;
      }
    }
    return alpha;
  }

  search(depth, alpha, beta, ply, allowNull, inCheck) {
    if ((++this.nodes & 1023) === 0 && performance.now() >= this.deadline) {
      this.aborted = true;
      return 0;
    }
    if (this.aborted) return 0;
    if (ply >= MAX_PLY - 1) return this.evaluate();

    // Mate distance pruning
    if (alpha < -MATE + ply) alpha = -MATE + ply;
    if (beta > MATE - ply - 1) beta = MATE - ply - 1;
    if (alpha >= beta) return alpha;

    if (ply > 0) {
      if (this.quiet >= QUIET_LIMIT) return 0;
      const repScore = this.checkRepetition(ply);
      if (repScore !== INF) return repScore;
    }

    // Check extension
    if (inCheck && ply < MAX_PLY - 4 && ply < this.rootDepth * 2) {
      depth++;
    }

    if (depth <= 0) {
      return this.quiescence(alpha, beta, ply, inCheck);
    }

    const isPV = (beta - alpha) > 1;
    const origAlpha = alpha;

    // TT probe
    let ttMove = 0;
    const ttIdx = (this.hashLo >>> 0) & TT_MASK;
    const boundAge = this.ttBoundAge[ttIdx];
    const ttBound = boundAge & 3;
    if (ttBound !== TT_NONE && this.ttKeyHi[ttIdx] === this.hashHi && this.ttKeyLo[ttIdx] === this.hashLo) {
      ttMove = this.ttMove[ttIdx];
      if (!isPV && this.ttDepth[ttIdx] >= depth) {
        let ttVal = this.ttScore[ttIdx];
        if (ttVal > MATE_BOUND) ttVal -= ply;
        else if (ttVal < -MATE_BOUND) ttVal += ply;

        if (ttBound === TT_EXACT) return ttVal;
        if (ttBound === TT_LOWER && ttVal >= beta) return ttVal;
        if (ttBound === TT_UPPER && ttVal <= alpha) return ttVal;
      }
    }

    // Null-move pruning
    if (!isPV && !inCheck && allowNull && depth >= 3 && this.nonPawnMat[this.side] >= 400) {
      const r = depth >= 6 ? 3 : 2;
      this.makeNullMove();
      const hIdx = this.histLen + ply;
      this.histHi[hIdx] = this.hashHi;
      this.histLo[hIdx] = this.hashLo;
      this.histMover[hIdx] = -1;
      this.histCheck[hIdx] = 0;
      const nullScore = -this.search(depth - 1 - r, -beta, -beta + 1, ply + 1, false, false);
      this.unmakeNullMove();
      if (this.aborted) return 0;
      if (nullScore >= beta) {
        return nullScore >= MATE_BOUND ? beta : nullScore;
      }
    }

    const offset = ply * MAX_MOVES;
    const count = this.genMoves(this.moveBuf, offset, false);
    this.scoreMoves(offset, count, ttMove, ply);

    let bestScore = -INF;
    let bestMove = 0;
    let legal = 0;
    const hIdx = this.histLen + ply;
    const k1 = this.killer1[ply];
    const k2 = this.killer2[ply];

    for (let i = 0; i < count; i++) {
      const m = this.pickMove(offset, i, count);
      const isCapture = ((m >> 16) & 0xF) !== 0;
      const moverPiece = this.board[m & 0xFF];
      const moverSide = this.side;

      if (!this.makeMove(m)) continue;
      legal++;

      const givesCheck = this.isInCheck(this.side);
      this.histHi[hIdx] = this.hashHi;
      this.histLo[hIdx] = this.hashLo;
      this.histMover[hIdx] = moverSide;
      this.histCheck[hIdx] = givesCheck ? 1 : 0;

      let score;
      if (legal === 1) {
        score = -this.search(depth - 1, -beta, -alpha, ply + 1, true, givesCheck);
      } else {
        // Late move reductions
        let red = 0;
        if (depth >= 3 && legal >= 4 && !inCheck && !isCapture && !givesCheck && m !== k1 && m !== k2) {
          red = 1 + (depth >= 6 && legal >= 8 ? 1 : 0);
          if (depth - 1 - red < 1) red = depth - 2;
        }
        score = -this.search(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true, givesCheck);
        if (!this.aborted && red > 0 && score > alpha) {
          score = -this.search(depth - 1, -alpha - 1, -alpha, ply + 1, true, givesCheck);
        }
        if (!this.aborted && score > alpha && score < beta) {
          score = -this.search(depth - 1, -beta, -alpha, ply + 1, true, givesCheck);
        }
      }

      this.unmakeMove();
      if (this.aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) {
            if (!isCapture) {
              if (k1 !== m) {
                this.killer2[ply] = k1;
                this.killer1[ply] = m;
              }
              const hKey = (moverPiece << 8) | ((m >> 8) & 0xFF);
              let hv = this.history[hKey] + depth * depth;
              if (hv > 700000) {
                for (let j = 0; j < this.history.length; j++) this.history[j] >>= 1;
                hv >>= 1;
              }
              this.history[hKey] = hv;
            }
            this.storeTT(depth, bestScore, TT_LOWER, bestMove, ply);
            return bestScore;
          }
        }
      }
    }

    if (legal === 0) {
      return -MATE + ply;
    }

    const bound = bestScore > origAlpha ? TT_EXACT : TT_UPPER;
    this.storeTT(depth, bestScore, bound, bestMove, ply);
    return bestScore;
  }

  chooseMove(state, playerIndex) {
    this.loadState(state, playerIndex);
    const botMs = (state._options && state._options.botMs) || 400;
    this.deadline = performance.now() + botMs;
    this.nodes = 0;
    this.aborted = false;
    this.ttAge = (this.ttAge + 1) & 63;

    this.killer1.fill(0);
    this.killer2.fill(0);
    for (let i = 0; i < this.history.length; i++) this.history[i] >>= 2;

    const pseudoCount = this.genMoves(this.moveBuf, 0, false);
    if (pseudoCount === 0) return null;

    // Filter to strictly legal root moves
    let ttMove = 0;
    const ttIdx = (this.hashLo >>> 0) & TT_MASK;
    if ((this.ttBoundAge[ttIdx] & 3) !== TT_NONE &&
        this.ttKeyHi[ttIdx] === this.hashHi &&
        this.ttKeyLo[ttIdx] === this.hashLo) {
      ttMove = this.ttMove[ttIdx];
    }
    this.scoreMoves(0, pseudoCount, ttMove, 0);

    let rootCount = 0;
    for (let i = 0; i < pseudoCount; i++) {
      const m = this.pickMove(0, i, pseudoCount);
      if (this.makeMove(m)) {
        this.unmakeMove();
        this.rootMoves[rootCount++] = m;
      }
    }
    if (rootCount === 0) return null;

    const firstMove = this.rootMoves[0];
    if (rootCount === 1) {
      return this.unpackMove(firstMove);
    }

    const inOpening = ((state.moveHistory && state.moveHistory.length) || 0) < 4;
    const hIdx = this.histLen;

    let bestMove = firstMove;
    let bestScore = 0;
    let completedDepth = 0;
    const completedScores = this.completedScores;
    const completedMoves = this.completedMoves;

    for (let depth = 1; depth < MAX_PLY - 4; depth++) {
      this.rootDepth = depth;
      let alpha = -INF;
      let beta = INF;
      let delta = 35;

      if (depth >= 4 && !inOpening && Math.abs(bestScore) < MATE_BOUND) {
        alpha = bestScore - delta;
        beta = bestScore + delta;
      }

      // Aspiration loop
      let iterBestMove = this.rootMoves[0];
      let iterBestScore = -INF;
      let firstMoveFinished = false;

      while (true) {
        iterBestMove = this.rootMoves[0];
        iterBestScore = -INF;
        firstMoveFinished = false;
        let curAlpha = alpha;
        let failedLow = false;
        let failedHigh = false;

        for (let i = 0; i < rootCount; i++) {
          const m = this.rootMoves[i];
          const moverSide = this.side;
          this.makeMove(m);
          const givesCheck = this.isInCheck(this.side);
          this.histHi[hIdx] = this.hashHi;
          this.histLo[hIdx] = this.hashLo;
          this.histMover[hIdx] = moverSide;
          this.histCheck[hIdx] = givesCheck ? 1 : 0;

          let score;
          if (i === 0) {
            score = -this.search(depth - 1, -beta, -curAlpha, 1, true, givesCheck);
          } else if (inOpening) {
            // Keep exact scores within ~15cp of best for opening variety
            const bandLow = Math.max(-INF, curAlpha - 16);
            score = -this.search(depth - 1, -bandLow - 1, -bandLow, 1, true, givesCheck);
            if (!this.aborted && score > bandLow) {
              score = -this.search(depth - 1, -beta, -bandLow, 1, true, givesCheck);
            }
          } else {
            score = -this.search(depth - 1, -curAlpha - 1, -curAlpha, 1, true, givesCheck);
            if (!this.aborted && score > curAlpha && score < beta) {
              score = -this.search(depth - 1, -beta, -curAlpha, 1, true, givesCheck);
            }
          }

          this.unmakeMove();

          if (this.aborted) break;
          if (i === 0) {
            firstMoveFinished = true;
            if (score <= alpha) {
              failedLow = true;
              break;
            }
          }

          if (inOpening) this.rootScores[i] = score;

          if (score > iterBestScore) {
            iterBestScore = score;
            iterBestMove = m;
            if (score > curAlpha) {
              curAlpha = score;
              if (curAlpha >= beta) {
                failedHigh = true;
                break;
              }
            }
          }
        }

        if (this.aborted) break;

        if (failedLow) {
          delta *= 2;
          alpha = delta > 400 ? -INF : Math.max(-INF, alpha - delta);
          continue;
        }
        if (failedHigh) {
          // Promote the fail-high move to front for re-search
          for (let i = 1; i < rootCount; i++) {
            if (this.rootMoves[i] === iterBestMove) {
              this.rootMoves[i] = this.rootMoves[0];
              this.rootMoves[0] = iterBestMove;
              break;
            }
          }
          delta *= 2;
          beta = delta > 400 ? INF : Math.min(INF, beta + delta);
          continue;
        }
        break;
      }

      if (this.aborted) {
        if (firstMoveFinished) {
          bestMove = iterBestMove;
          bestScore = iterBestScore;
        }
        break;
      }

      bestMove = iterBestMove;
      bestScore = iterBestScore;
      completedDepth = depth;
      this.storeTT(depth, bestScore, TT_EXACT, bestMove, 0);

      // Move bestMove to front for next iteration
      for (let i = 1; i < rootCount; i++) {
        if (this.rootMoves[i] === bestMove) {
          const rs = inOpening ? this.rootScores[i] : 0;
          for (let j = i; j > 0; j--) {
            this.rootMoves[j] = this.rootMoves[j - 1];
            if (inOpening) this.rootScores[j] = this.rootScores[j - 1];
          }
          this.rootMoves[0] = bestMove;
          if (inOpening) this.rootScores[0] = rs;
          break;
        }
      }

      if (inOpening) {
        for (let i = 0; i < rootCount; i++) {
          completedMoves[i] = this.rootMoves[i];
          completedScores[i] = this.rootScores[i];
        }
      }

      // Stop early on forced mate found at this depth
      if (bestScore > MATE_BOUND && (MATE - bestScore) <= depth + 1) {
        break;
      }
      if (performance.now() >= this.deadline) break;
    }

    if (inOpening && completedDepth >= 1) {
      let topScore = -INF;
      for (let i = 0; i < rootCount; i++) {
        if (completedScores[i] > topScore) topScore = completedScores[i];
      }
      const threshold = topScore - 15;
      let poolCount = 0;
      for (let i = 0; i < rootCount; i++) {
        if (completedScores[i] >= threshold) {
          this.rootMoves[poolCount++] = completedMoves[i];
        }
      }
      if (poolCount > 1) {
        bestMove = this.rootMoves[Math.floor(Math.random() * poolCount)];
      }
    }

    return this.unpackMove(bestMove);
  }

  unpackMove(m) {
    const from = m & 0xFF;
    const to = (m >> 8) & 0xFF;
    return {
      fromRow: sqRow(from),
      fromCol: sqCol(from),
      toRow: sqRow(to),
      toCol: sqCol(to),
    };
  }
}

const sharedEngine = new XiangqiEngine();
const perftEngine = new XiangqiEngine();
const PERFT_BUF = new Int32Array(MAX_PLY * MAX_MOVES);

function perftRec(eng, depth, ply) {
  if (depth <= 0) return 1;
  const offset = ply * MAX_MOVES;
  const count = eng.genMoves(PERFT_BUF, offset, false);
  let nodes = 0;
  for (let i = 0; i < count; i++) {
    const m = PERFT_BUF[offset + i];
    if (!eng.makeMove(m)) continue;
    nodes += depth === 1 ? 1 : perftRec(eng, depth - 1, ply + 1);
    eng.unmakeMove();
  }
  return nodes;
}

function perft(position, depth) {
  perftEngine.loadPosition(position);
  if (!depth || depth <= 0) return 1;
  return perftRec(perftEngine, depth, 0);
}

function chooseMove(state, playerIndex) {
  return sharedEngine.chooseMove(state, playerIndex);
}

module.exports = { XiangqiEngine, chooseMove, perft };
