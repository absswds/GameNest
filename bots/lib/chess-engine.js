// bots/lib/chess-engine.js
// Compact 0x88 Chess engine for nightmare mode.

const WHITE = 0;
const BLACK = 1;
const EMPTY = 0;

// Piece types (1..6)
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;

// Piece codes: (side << 3) | type -> White: 1..6, Black: 9..14
const WP = 1, WN = 2, WB = 3, WR = 4, WQ = 5, WK_P = 6;
const BP = 9, BN = 10, BB = 11, BR = 12, BQ_P = 13, BK_P = 14;

// Castling bits
const CASTLE_WK = 1;
const CASTLE_WQ = 2;
const CASTLE_BK = 4;
const CASTLE_BQ = 8;

// Move flags (bits 21..22)
const FLAG_NONE = 0;
const FLAG_EP = 1;
const FLAG_CASTLE = 2;
const FLAG_DPUSH = 3;

const MATE = 30000;
const MATE_BOUND = 29000;
const INF = 32000;
const MAX_PLY = 64;
const MAX_MOVES = 256;
const MAX_STACK = 128;
const MAX_HIST = 2048;

const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS; // 262144 entries
const TT_MASK = TT_SIZE - 1;
const TT_NONE = 0, TT_EXACT = 1, TT_LOWER = 2, TT_UPPER = 3;

const INIT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Castling mask cleared when moving from/to corner/king squares
const CASTLE_MASK = new Uint8Array(128);
CASTLE_MASK.fill(15);
CASTLE_MASK[0x70] = 15 ^ CASTLE_WQ;
CASTLE_MASK[0x74] = 15 ^ (CASTLE_WK | CASTLE_WQ);
CASTLE_MASK[0x77] = 15 ^ CASTLE_WK;
CASTLE_MASK[0x00] = 15 ^ CASTLE_BQ;
CASTLE_MASK[0x04] = 15 ^ (CASTLE_BK | CASTLE_BQ);
CASTLE_MASK[0x07] = 15 ^ CASTLE_BK;

// Piece values (index 0..6)
const MG_VAL = new Int16Array([0, 95, 320, 330, 500, 920, 0]);
const EG_VAL = new Int16Array([0, 115, 300, 330, 530, 960, 0]);
const DELTA_VAL = new Int16Array([0, 115, 330, 340, 540, 970, 2000]);
const MVV_VAL = new Int16Array([0, 10, 32, 33, 50, 92, 100]);
const NON_PAWN_VAL = new Int16Array([0, 0, 320, 330, 500, 920, 0]);
const PHASE_W = new Int8Array([0, 0, 1, 1, 2, 4, 0]); // max phase = 24

// Tapered piece-square tables (row 0 = rank 8, row 7 = rank 1, White perspective)
const PST_MG = {
  [P]: [
    [  0,  0,  0,  0,  0,  0,  0,  0],
    [ 45, 50, 50, 55, 55, 50, 50, 45],
    [ 10, 12, 20, 28, 28, 20, 12, 10],
    [  4,  6, 12, 24, 24, 12,  6,  4],
    [  0,  2,  4, 18, 18,  4,  2,  0],
    [  4, -4, -8,  0,  0, -8, -4,  4],
    [  6, 10, 10,-20,-20, 10, 10,  6],
    [  0,  0,  0,  0,  0,  0,  0,  0],
  ],
  [N]: [
    [-50,-40,-30,-30,-30,-30,-40,-50],
    [-40,-20,  0,  4,  4,  0,-20,-40],
    [-30,  4, 12, 16, 16, 12,  4,-30],
    [-30,  6, 16, 22, 22, 16,  6,-30],
    [-30,  2, 16, 22, 22, 16,  2,-30],
    [-30,  6, 12, 16, 16, 12,  6,-30],
    [-40,-20,  0,  6,  6,  0,-20,-40],
    [-50,-40,-30,-30,-30,-30,-40,-50],
  ],
  [B]: [
    [-20,-10,-10,-10,-10,-10,-10,-20],
    [-10,  2,  0,  0,  0,  0,  2,-10],
    [-10,  4, 10, 12, 12, 10,  4,-10],
    [-10,  6,  8, 12, 12,  8,  6,-10],
    [-10,  2, 10, 12, 12, 10,  2,-10],
    [-10,  8,  8,  8,  8,  8,  8,-10],
    [-10, 10,  2,  0,  0,  2, 10,-10],
    [-20,-10,-12,-10,-10,-12,-10,-20],
  ],
  [R]: [
    [  4,  4,  6,  8,  8,  6,  4,  4],
    [ 10, 16, 16, 18, 18, 16, 16, 10],
    [ -4,  0,  2,  4,  4,  2,  0, -4],
    [ -4,  0,  2,  4,  4,  2,  0, -4],
    [ -4,  0,  2,  4,  4,  2,  0, -4],
    [ -4,  0,  2,  4,  4,  2,  0, -4],
    [ -4,  0,  2,  4,  4,  2,  0, -4],
    [  0,  0,  4,  8,  8,  4,  0,  0],
  ],
  [Q]: [
    [-20,-10,-10, -4, -4,-10,-10,-20],
    [-10,  0,  2,  2,  2,  2,  0,-10],
    [-10,  2,  6,  6,  6,  6,  2,-10],
    [ -4,  0,  6,  8,  8,  6,  0, -4],
    [  0,  0,  6,  8,  8,  6,  0, -4],
    [-10,  4,  6,  6,  6,  6,  0,-10],
    [-10,  0,  4,  2,  2,  0,  0,-10],
    [-20,-10,-10, -4, -4,-10,-10,-20],
  ],
  [K]: [
    [-40,-50,-50,-60,-60,-50,-50,-40],
    [-40,-50,-50,-60,-60,-50,-50,-40],
    [-40,-50,-50,-60,-60,-50,-50,-40],
    [-35,-45,-45,-55,-55,-45,-45,-35],
    [-25,-35,-35,-45,-45,-35,-35,-25],
    [-15,-22,-22,-25,-25,-22,-22,-15],
    [ 16, 18,  0,-10,-10,  0, 18, 16],
    [ 22, 32, 12,-12,-12, 10, 32, 22],
  ],
};

const PST_EG = {
  [P]: [
    [  0,  0,  0,  0,  0,  0,  0,  0],
    [ 70, 70, 70, 70, 70, 70, 70, 70],
    [ 35, 35, 35, 35, 35, 35, 35, 35],
    [ 18, 18, 18, 18, 18, 18, 18, 18],
    [  8,  8,  8,  8,  8,  8,  8,  8],
    [  2,  2,  2,  2,  2,  2,  2,  2],
    [  0,  0,  0,  0,  0,  0,  0,  0],
    [  0,  0,  0,  0,  0,  0,  0,  0],
  ],
  [N]: PST_MG[N],
  [B]: [
    [-14, -8, -8, -8, -8, -8, -8,-14],
    [ -8,  0,  2,  2,  2,  2,  0, -8],
    [ -8,  2,  8, 10, 10,  8,  2, -8],
    [ -8,  4,  8, 12, 12,  8,  4, -8],
    [ -8,  4,  8, 12, 12,  8,  4, -8],
    [ -8,  2,  8, 10, 10,  8,  2, -8],
    [ -8,  0,  2,  2,  2,  2,  0, -8],
    [-14, -8, -8, -8, -8, -8, -8,-14],
  ],
  [R]: [
    [ 6,  6,  6,  8,  8,  6,  6,  6],
    [12, 14, 14, 16, 16, 14, 14, 12],
    [ 0,  2,  4,  4,  4,  4,  2,  0],
    [ 0,  2,  4,  4,  4,  4,  2,  0],
    [ 0,  2,  4,  4,  4,  4,  2,  0],
    [ 0,  2,  4,  4,  4,  4,  2,  0],
    [-2,  0,  2,  2,  2,  2,  0, -2],
    [-2,  0,  2,  4,  4,  2,  0, -2],
  ],
  [Q]: PST_MG[Q],
  [K]: [
    [-50,-35,-25,-18,-18,-25,-35,-50],
    [-30,-15, -5,  4,  4, -5,-15,-30],
    [-25, -5, 18, 28, 28, 18, -5,-25],
    [-25, -5, 24, 36, 36, 24, -5,-25],
    [-25, -5, 24, 36, 36, 24, -5,-25],
    [-25, -5, 18, 28, 28, 18, -5,-25],
    [-30,-20, -2,  4,  4, -2,-20,-30],
    [-50,-35,-25,-20,-20,-25,-35,-50],
  ],
};

// Precompute signed PSQT indexed by (piece << 7) | sq
const PSQT_MG = new Int16Array(16 * 128);
const PSQT_EG = new Int16Array(16 * 128);

for (let type = 1; type <= 6; type++) {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = (r << 4) | c;
      const wp = (WHITE << 3) | type;
      const bp = (BLACK << 3) | type;
      PSQT_MG[(wp << 7) | sq] = MG_VAL[type] + PST_MG[type][r][c];
      PSQT_EG[(wp << 7) | sq] = EG_VAL[type] + PST_EG[type][r][c];
      PSQT_MG[(bp << 7) | sq] = -(MG_VAL[type] + PST_MG[type][7 - r][c]);
      PSQT_EG[(bp << 7) | sq] = -(EG_VAL[type] + PST_EG[type][7 - r][c]);
    }
  }
}

const PASSED_EG = new Int16Array([0, 10, 16, 26, 44, 72, 110, 0]);
const PASSED_MG = new Int16Array([0,  4,  8, 12, 22, 38,  60, 0]);

// Deterministic Zobrist keys
const ZOB_HI = new Int32Array(16 * 128);
const ZOB_LO = new Int32Array(16 * 128);
const ZOB_CASTLE_HI = new Int32Array(16);
const ZOB_CASTLE_LO = new Int32Array(16);
const ZOB_EP_HI = new Int32Array(8);
const ZOB_EP_LO = new Int32Array(8);

let rngState = 0x243F6A88;
function nextRand32() {
  rngState = (rngState + 0x9E3779B9) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 16), 0x85EBCA6B);
  t = Math.imul(t ^ (t >>> 13), 0xC2B2AE35);
  return (t ^ (t >>> 16)) | 0;
}
for (let i = 0; i < 16 * 128; i++) {
  ZOB_HI[i] = nextRand32();
  ZOB_LO[i] = nextRand32();
}
for (let i = 0; i < 16; i++) {
  ZOB_CASTLE_HI[i] = nextRand32();
  ZOB_CASTLE_LO[i] = nextRand32();
}
for (let i = 0; i < 8; i++) {
  ZOB_EP_HI[i] = nextRand32();
  ZOB_EP_LO[i] = nextRand32();
}
const ZOB_TURN_HI = nextRand32();
const ZOB_TURN_LO = nextRand32();

// Direction offsets for 0x88
const KNIGHT_D = [-33, -31, -18, -14, 14, 18, 31, 33];
const BISHOP_D = [-17, -15, 15, 17];
const ROOK_D = [-16, 16, -1, 1];
const KING_D = [-17, -16, -15, -1, 1, 15, 16, 17];
const PROMO_TYPES = [Q, R, B, N];
const PROMO_CHARS = ['', '', 'n', 'b', 'r', 'q'];
const FEN_TYPE = { p: P, n: N, b: B, r: R, q: Q, k: K };

function packMove(from, to, promo, cap, flag) {
  return from | (to << 7) | (promo << 14) | (cap << 17) | (flag << 21);
}

class ChessEngine {
  constructor() {
    this.board = new Int8Array(128);
    this.boardSlot = new Int8Array(128);
    this.pieceSq = new Int16Array(64);
    this.pieceLen = new Int8Array(2);
    this.kingSq = new Int16Array(2);
    this.nonPawnMat = new Int16Array(2);

    this.side = WHITE;
    this.castle = 0;
    this.epSq = -1;
    this.epHashed = -1;
    this.halfmove = 0;

    this.hashHi = 0;
    this.hashLo = 0;
    this.mgScore = 0;
    this.egScore = 0;
    this.phase = 0;
    this.sp = 0;

    // Undo stack
    this.undoCapPiece = new Int8Array(MAX_STACK);
    this.undoCapSlot = new Int8Array(MAX_STACK);
    this.undoCapSq = new Int16Array(MAX_STACK);
    this.undoCastle = new Uint8Array(MAX_STACK);
    this.undoEpSq = new Int16Array(MAX_STACK);
    this.undoEpHashed = new Int8Array(MAX_STACK);
    this.undoHalfmove = new Int16Array(MAX_STACK);
    this.undoHashHi = new Int32Array(MAX_STACK);
    this.undoHashLo = new Int32Array(MAX_STACK);
    this.undoMg = new Int32Array(MAX_STACK);
    this.undoEg = new Int32Array(MAX_STACK);
    this.undoPhase = new Int16Array(MAX_STACK);
    this.undoNP0 = new Int16Array(MAX_STACK);
    this.undoNP1 = new Int16Array(MAX_STACK);
    this.undoMove = new Int32Array(MAX_STACK);

    // Repetition history stack
    this.histHi = new Int32Array(MAX_HIST);
    this.histLo = new Int32Array(MAX_HIST);
    this.histLen = 0;

    // Fallback external repetition hashes from state._positions
    this.extRepHi = new Int32Array(256);
    this.extRepLo = new Int32Array(256);
    this.extRepCount = new Uint8Array(256);
    this.extRepLen = 0;

    // Preallocated eval pawn structure scratch buffers
    this.pawnCount = new Uint8Array(16);
    this.pawnMinRow = new Int8Array(16);
    this.pawnMaxRow = new Int8Array(16);

    // Preallocated move/score buffers
    this.moveBuf = new Int32Array(MAX_PLY * MAX_MOVES);
    this.scoreBuf = new Int32Array(MAX_PLY * MAX_MOVES);
    this.rootMoves = new Int32Array(MAX_MOVES);
    this.rootScores = new Int32Array(MAX_MOVES);
    this.completedMoves = new Int32Array(MAX_MOVES);
    this.completedScores = new Int32Array(MAX_MOVES);

    // Transposition table (reused across moves)
    this.ttKeyHi = new Int32Array(TT_SIZE);
    this.ttKeyLo = new Int32Array(TT_SIZE);
    this.ttMove = new Int32Array(TT_SIZE);
    this.ttScore = new Int32Array(TT_SIZE);
    this.ttDepth = new Int8Array(TT_SIZE);
    this.ttBoundAge = new Uint8Array(TT_SIZE);
    this.ttAge = 0;

    // Killers & history
    this.killer1 = new Int32Array(MAX_PLY);
    this.killer2 = new Int32Array(MAX_PLY);
    this.history = new Int32Array(16 * 128);

    // Search control
    this.nodes = 0;
    this.deadline = 0;
    this.aborted = false;
    this.rootDepth = 1;
  }

  clearBoard() {
    this.board.fill(EMPTY);
    this.boardSlot.fill(-1);
    this.pieceSq.fill(-1);
    this.pieceLen[0] = 0;
    this.pieceLen[1] = 0;
    this.kingSq[0] = -1;
    this.kingSq[1] = -1;
    this.nonPawnMat[0] = 0;
    this.nonPawnMat[1] = 0;
    this.side = WHITE;
    this.castle = 0;
    this.epSq = -1;
    this.epHashed = -1;
    this.halfmove = 0;
    this.hashHi = 0;
    this.hashLo = 0;
    this.mgScore = 0;
    this.egScore = 0;
    this.phase = 0;
    this.sp = 0;
  }

  placePiece(sq, side, type) {
    const p = (side << 3) | type;
    const slot = (side << 5) + this.pieceLen[side]++;
    this.board[sq] = p;
    this.boardSlot[sq] = slot;
    this.pieceSq[slot] = sq;
    if (type === K) this.kingSq[side] = sq;
    this.hashHi ^= ZOB_HI[(p << 7) | sq];
    this.hashLo ^= ZOB_LO[(p << 7) | sq];
    this.mgScore += PSQT_MG[(p << 7) | sq];
    this.egScore += PSQT_EG[(p << 7) | sq];
    this.phase += PHASE_W[type];
    this.nonPawnMat[side] += NON_PAWN_VAL[type];
  }

  epFileIfCapturable() {
    if (this.epSq < 0) return -1;
    const ownP = (this.side << 3) | P;
    const capRankSq = this.side === WHITE ? this.epSq + 16 : this.epSq - 16;
    const left = capRankSq - 1;
    const right = capRankSq + 1;
    if ((left & 0x88) === 0 && this.board[left] === ownP) return this.epSq & 7;
    if ((right & 0x88) === 0 && this.board[right] === ownP) return this.epSq & 7;
    return -1;
  }

  loadFen(fen) {
    this.clearBoard();
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split('/');
    for (let r = 0; r < 8 && r < rows.length; r++) {
      let c = 0;
      const line = rows[r];
      for (let i = 0; i < line.length && c < 8; i++) {
        const ch = line[i];
        if (ch >= '1' && ch <= '8') {
          c += ch.charCodeAt(0) - 48;
        } else {
          const lower = ch.toLowerCase();
          const type = FEN_TYPE[lower];
          if (type) {
            const side = ch === lower ? BLACK : WHITE;
            this.placePiece((r << 4) | c, side, type);
          }
          c++;
        }
      }
    }

    this.side = parts[1] === 'b' ? BLACK : WHITE;
    if (this.side === BLACK) {
      this.hashHi ^= ZOB_TURN_HI;
      this.hashLo ^= ZOB_TURN_LO;
    }

    const cStr = parts[2] || '-';
    let castle = 0;
    if (cStr.indexOf('K') >= 0) castle |= CASTLE_WK;
    if (cStr.indexOf('Q') >= 0) castle |= CASTLE_WQ;
    if (cStr.indexOf('k') >= 0) castle |= CASTLE_BK;
    if (cStr.indexOf('q') >= 0) castle |= CASTLE_BQ;
    this.castle = castle;
    this.hashHi ^= ZOB_CASTLE_HI[castle];
    this.hashLo ^= ZOB_CASTLE_LO[castle];

    const epStr = parts[3] || '-';
    if (epStr.length === 2 && epStr !== '-') {
      const c = epStr.charCodeAt(0) - 97;
      const r = 8 - (epStr.charCodeAt(1) - 48);
      if (c >= 0 && c < 8 && r >= 0 && r < 8) {
        this.epSq = (r << 4) | c;
      }
    }
    this.epHashed = this.epFileIfCapturable();
    if (this.epHashed >= 0) {
      this.hashHi ^= ZOB_EP_HI[this.epHashed];
      this.hashLo ^= ZOB_EP_LO[this.epHashed];
    }

    this.halfmove = parts[4] ? (parseInt(parts[4], 10) || 0) : 0;
  }

  loadPosition(pos) {
    if (!pos) this.loadFen(INIT_FEN);
    else if (typeof pos === 'string') this.loadFen(pos);
    else if (typeof pos.fen === 'string') this.loadFen(pos.fen);
    else this.loadFen(INIT_FEN);
  }

  matchesFenBoard(fen) {
    const target = new ChessEngine();
    target.loadFen(fen);
    if (target.side !== this.side || target.castle !== this.castle) return false;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = (r << 4) | c;
        if (this.board[sq] !== target.board[sq]) return false;
      }
    }
    return true;
  }

  loadState(state) {
    const moveHistory = state.moveHistory || [];
    this.histLen = 0;
    this.extRepLen = 0;
    let replayed = false;

    if (moveHistory.length > 0 && moveHistory.length + 1 < MAX_HIST) {
      this.loadFen(INIT_FEN);
      this.histHi[0] = this.hashHi;
      this.histLo[0] = this.hashLo;
      let idx = 1;
      let ok = true;

      for (let i = 0; i < moveHistory.length; i++) {
        const hm = moveHistory[i];
        const fromSq = (hm.from.row << 4) | hm.from.col;
        const toSq = (hm.to.row << 4) | hm.to.col;
        const promoType = hm.promotion ? (FEN_TYPE[hm.promotion.toLowerCase()] || 0) : 0;

        const count = this.genMoves(this.moveBuf, 0, false);
        let matched = 0;
        for (let j = 0; j < count; j++) {
          const m = this.moveBuf[j];
          if ((m & 0x7F) === fromSq && ((m >> 7) & 0x7F) === toSq && ((m >> 14) & 7) === promoType) {
            matched = m;
            break;
          }
        }
        if (!matched || !this.makeMove(matched)) {
          ok = false;
          break;
        }
        this.sp = 0;
        this.histHi[idx] = this.hashHi;
        this.histLo[idx] = this.hashLo;
        idx++;
      }

      if (ok && this.matchesFenBoard(state.fen)) {
        // Sync halfmove/ep from authoritative FEN
        const fenParts = state.fen.trim().split(/\s+/);
        this.halfmove = fenParts[4] ? (parseInt(fenParts[4], 10) || 0) : this.halfmove;
        this.histLen = idx;
        replayed = true;
      }
    }

    if (!replayed) {
      this.loadFen(state.fen);
      this.histLen = 1;
      this.histHi[0] = this.hashHi;
      this.histLo[0] = this.hashLo;

      if (state._positions) {
        const helper = new ChessEngine();
        const keys = Object.keys(state._positions);
        for (let i = 0; i < keys.length && this.extRepLen < 256; i++) {
          const cnt = state._positions[keys[i]];
          if (cnt >= 1) {
            helper.loadFen(keys[i]);
            this.extRepHi[this.extRepLen] = helper.hashHi;
            this.extRepLo[this.extRepLen] = helper.hashLo;
            this.extRepCount[this.extRepLen] = cnt;
            this.extRepLen++;
          }
        }
      }
    }

    this.sp = 0;
  }

  isSquareAttacked(sq, attackerSide) {
    const b = this.board;
    const base = attackerSide << 3;
    const eP = base | P;
    const eN = base | N;
    const eB = base | B;
    const eR = base | R;
    const eQ = base | Q;
    const eK = base | K;

    // Pawns
    if (attackerSide === WHITE) {
      const s1 = sq + 15, s2 = sq + 17;
      if ((s1 & 0x88) === 0 && b[s1] === eP) return true;
      if ((s2 & 0x88) === 0 && b[s2] === eP) return true;
    } else {
      const s1 = sq - 15, s2 = sq - 17;
      if ((s1 & 0x88) === 0 && b[s1] === eP) return true;
      if ((s2 & 0x88) === 0 && b[s2] === eP) return true;
    }

    // Knights
    for (let i = 0; i < 8; i++) {
      const s = sq + KNIGHT_D[i];
      if ((s & 0x88) === 0 && b[s] === eN) return true;
    }

    // Kings
    for (let i = 0; i < 8; i++) {
      const s = sq + KING_D[i];
      if ((s & 0x88) === 0 && b[s] === eK) return true;
    }

    // Orthogonal (Rook / Queen)
    for (let d = 0; d < 4; d++) {
      const dir = ROOK_D[d];
      let s = sq + dir;
      while ((s & 0x88) === 0) {
        const p = b[s];
        if (p !== EMPTY) {
          if (p === eR || p === eQ) return true;
          break;
        }
        s += dir;
      }
    }

    // Diagonal (Bishop / Queen)
    for (let d = 0; d < 4; d++) {
      const dir = BISHOP_D[d];
      let s = sq + dir;
      while ((s & 0x88) === 0) {
        const p = b[s];
        if (p !== EMPTY) {
          if (p === eB || p === eQ) return true;
          break;
        }
        s += dir;
      }
    }

    return false;
  }

  isInCheck(s) {
    const ksq = this.kingSq[s];
    return ksq < 0 ? true : this.isSquareAttacked(ksq, 1 - s);
  }

  makeMove(m) {
    const from = m & 0x7F;
    const to = (m >> 7) & 0x7F;
    const promo = (m >> 14) & 7;
    const flag = (m >> 21) & 3;
    const moverSide = this.side;
    const enemy = 1 - moverSide;
    const mover = this.board[from];
    const moverType = mover & 7;
    const moverSlot = this.boardSlot[from];

    const sp = this.sp++;
    this.undoCastle[sp] = this.castle;
    this.undoEpSq[sp] = this.epSq;
    this.undoEpHashed[sp] = this.epHashed;
    this.undoHalfmove[sp] = this.halfmove;
    this.undoHashHi[sp] = this.hashHi;
    this.undoHashLo[sp] = this.hashLo;
    this.undoMg[sp] = this.mgScore;
    this.undoEg[sp] = this.egScore;
    this.undoPhase[sp] = this.phase;
    this.undoNP0[sp] = this.nonPawnMat[0];
    this.undoNP1[sp] = this.nonPawnMat[1];
    this.undoMove[sp] = m;

    // Remove old EP hash if active
    if (this.epHashed >= 0) {
      this.hashHi ^= ZOB_EP_HI[this.epHashed];
      this.hashLo ^= ZOB_EP_LO[this.epHashed];
    }

    // Determine captured piece & square
    let capSq = to;
    if (flag === FLAG_EP) {
      capSq = moverSide === WHITE ? to + 16 : to - 16;
    }
    const cap = this.board[capSq];
    const capSlot = this.boardSlot[capSq];
    this.undoCapPiece[sp] = cap;
    this.undoCapSlot[sp] = capSlot;
    this.undoCapSq[sp] = capSq;

    if (cap > 0) {
      const capType = cap & 7;
      this.board[capSq] = EMPTY;
      this.boardSlot[capSq] = -1;
      this.pieceSq[capSlot] = -1;
      this.hashHi ^= ZOB_HI[(cap << 7) | capSq];
      this.hashLo ^= ZOB_LO[(cap << 7) | capSq];
      this.mgScore -= PSQT_MG[(cap << 7) | capSq];
      this.egScore -= PSQT_EG[(cap << 7) | capSq];
      this.phase -= PHASE_W[capType];
      this.nonPawnMat[enemy] -= NON_PAWN_VAL[capType];
    }

    // Move piece (or promote)
    const placed = promo > 0 ? ((moverSide << 3) | promo) : mover;
    this.board[from] = EMPTY;
    this.board[to] = placed;
    this.boardSlot[from] = -1;
    this.boardSlot[to] = moverSlot;
    this.pieceSq[moverSlot] = to;
    if (moverType === K) this.kingSq[moverSide] = to;

    this.hashHi ^= ZOB_HI[(mover << 7) | from] ^ ZOB_HI[(placed << 7) | to] ^ ZOB_TURN_HI;
    this.hashLo ^= ZOB_LO[(mover << 7) | from] ^ ZOB_LO[(placed << 7) | to] ^ ZOB_TURN_LO;
    this.mgScore += PSQT_MG[(placed << 7) | to] - PSQT_MG[(mover << 7) | from];
    this.egScore += PSQT_EG[(placed << 7) | to] - PSQT_EG[(mover << 7) | from];
    if (promo > 0) {
      this.phase += PHASE_W[promo];
      this.nonPawnMat[moverSide] += NON_PAWN_VAL[promo];
    }

    // Castling rook move
    if (flag === FLAG_CASTLE) {
      let rFrom, rTo;
      if (to > from) {
        rFrom = from + 3;
        rTo = from + 1;
      } else {
        rFrom = from - 4;
        rTo = from - 1;
      }
      const rook = this.board[rFrom];
      const rSlot = this.boardSlot[rFrom];
      this.board[rFrom] = EMPTY;
      this.board[rTo] = rook;
      this.boardSlot[rFrom] = -1;
      this.boardSlot[rTo] = rSlot;
      this.pieceSq[rSlot] = rTo;
      this.hashHi ^= ZOB_HI[(rook << 7) | rFrom] ^ ZOB_HI[(rook << 7) | rTo];
      this.hashLo ^= ZOB_LO[(rook << 7) | rFrom] ^ ZOB_LO[(rook << 7) | rTo];
      this.mgScore += PSQT_MG[(rook << 7) | rTo] - PSQT_MG[(rook << 7) | rFrom];
      this.egScore += PSQT_EG[(rook << 7) | rTo] - PSQT_EG[(rook << 7) | rFrom];
    }

    // Update castling rights
    const newCastle = this.castle & CASTLE_MASK[from] & CASTLE_MASK[to];
    if (newCastle !== this.castle) {
      this.hashHi ^= ZOB_CASTLE_HI[this.castle] ^ ZOB_CASTLE_HI[newCastle];
      this.hashLo ^= ZOB_CASTLE_LO[this.castle] ^ ZOB_CASTLE_LO[newCastle];
      this.castle = newCastle;
    }

    // Update halfmove clock & side
    this.halfmove = (moverType === P || cap > 0) ? 0 : this.halfmove + 1;
    this.side = enemy;

    // Update EP square
    this.epSq = flag === FLAG_DPUSH ? ((from + to) >> 1) : -1;
    this.epHashed = this.epFileIfCapturable();
    if (this.epHashed >= 0) {
      this.hashHi ^= ZOB_EP_HI[this.epHashed];
      this.hashLo ^= ZOB_EP_LO[this.epHashed];
    }

    // Verify own king is not left in check
    if (this.isSquareAttacked(this.kingSq[moverSide], enemy)) {
      this.unmakeMove();
      return false;
    }
    return true;
  }

  unmakeMove() {
    const sp = --this.sp;
    const m = this.undoMove[sp];
    const from = m & 0x7F;
    const to = (m >> 7) & 0x7F;
    const promo = (m >> 14) & 7;
    const flag = (m >> 21) & 3;
    const moverSide = 1 - this.side;

    const placed = this.board[to];
    const origPiece = promo > 0 ? ((moverSide << 3) | P) : placed;
    const moverSlot = this.boardSlot[to];

    // Undo castling rook first
    if (flag === FLAG_CASTLE) {
      let rFrom, rTo;
      if (to > from) {
        rFrom = from + 3;
        rTo = from + 1;
      } else {
        rFrom = from - 4;
        rTo = from - 1;
      }
      const rook = this.board[rTo];
      const rSlot = this.boardSlot[rTo];
      this.board[rTo] = EMPTY;
      this.board[rFrom] = rook;
      this.boardSlot[rTo] = -1;
      this.boardSlot[rFrom] = rSlot;
      this.pieceSq[rSlot] = rFrom;
    }

    this.board[to] = EMPTY;
    this.board[from] = origPiece;
    this.boardSlot[to] = -1;
    this.boardSlot[from] = moverSlot;
    this.pieceSq[moverSlot] = from;
    if ((origPiece & 7) === K) this.kingSq[moverSide] = from;

    const cap = this.undoCapPiece[sp];
    const capSlot = this.undoCapSlot[sp];
    const capSq = this.undoCapSq[sp];
    if (cap > 0) {
      this.board[capSq] = cap;
      this.boardSlot[capSq] = capSlot;
      this.pieceSq[capSlot] = capSq;
    }

    this.side = moverSide;
    this.castle = this.undoCastle[sp];
    this.epSq = this.undoEpSq[sp];
    this.epHashed = this.undoEpHashed[sp];
    this.halfmove = this.undoHalfmove[sp];
    this.hashHi = this.undoHashHi[sp];
    this.hashLo = this.undoHashLo[sp];
    this.mgScore = this.undoMg[sp];
    this.egScore = this.undoEg[sp];
    this.phase = this.undoPhase[sp];
    this.nonPawnMat[0] = this.undoNP0[sp];
    this.nonPawnMat[1] = this.undoNP1[sp];
  }

  makeNullMove() {
    const sp = this.sp++;
    this.undoEpSq[sp] = this.epSq;
    this.undoEpHashed[sp] = this.epHashed;
    this.undoHalfmove[sp] = this.halfmove;
    this.undoHashHi[sp] = this.hashHi;
    this.undoHashLo[sp] = this.hashLo;

    if (this.epHashed >= 0) {
      this.hashHi ^= ZOB_EP_HI[this.epHashed];
      this.hashLo ^= ZOB_EP_LO[this.epHashed];
    }
    this.epSq = -1;
    this.epHashed = -1;
    this.hashHi ^= ZOB_TURN_HI;
    this.hashLo ^= ZOB_TURN_LO;
    this.halfmove = 0;
    this.side = 1 - this.side;
  }

  unmakeNullMove() {
    const sp = --this.sp;
    this.side = 1 - this.side;
    this.epSq = this.undoEpSq[sp];
    this.epHashed = this.undoEpHashed[sp];
    this.halfmove = this.undoHalfmove[sp];
    this.hashHi = this.undoHashHi[sp];
    this.hashLo = this.undoHashLo[sp];
  }

  genMoves(buf, offset, capturesOnly) {
    const s = this.side;
    const enemy = 1 - s;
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
        case P: {
          const fwd = s === WHITE ? -16 : 16;
          const startRow = s === WHITE ? 6 : 1;
          const promoRow = s === WHITE ? 0 : 7;
          const row = sq >> 4;
          const one = sq + fwd;

          // Forward pushes
          if ((one & 0x88) === 0 && b[one] === EMPTY) {
            const toRow = one >> 4;
            if (toRow === promoRow) {
              for (let k = 0; k < 4; k++) {
                buf[count++] = packMove(sq, one, PROMO_TYPES[k], 0, FLAG_NONE);
              }
            } else if (!capturesOnly) {
              buf[count++] = packMove(sq, one, 0, 0, FLAG_NONE);
              if (row === startRow) {
                const two = one + fwd;
                if (b[two] === EMPTY) {
                  buf[count++] = packMove(sq, two, 0, 0, FLAG_DPUSH);
                }
              }
            }
          }

          // Diagonal captures + en passant
          const capOffsets = s === WHITE ? [-17, -15] : [15, 17];
          for (let d = 0; d < 2; d++) {
            const to = sq + capOffsets[d];
            if ((to & 0x88) !== 0) continue;
            const t = b[to];
            if (t > 0 && (t >> 3) === enemy) {
              if ((to >> 4) === promoRow) {
                for (let k = 0; k < 4; k++) {
                  buf[count++] = packMove(sq, to, PROMO_TYPES[k], t, FLAG_NONE);
                }
              } else {
                buf[count++] = packMove(sq, to, 0, t, FLAG_NONE);
              }
            } else if (to === this.epSq) {
              const epCap = (enemy << 3) | P;
              buf[count++] = packMove(sq, to, 0, epCap, FLAG_EP);
            }
          }
          break;
        }
        case N: {
          for (let d = 0; d < 8; d++) {
            const to = sq + KNIGHT_D[d];
            if ((to & 0x88) !== 0) continue;
            const t = b[to];
            if (t === EMPTY) {
              if (!capturesOnly) buf[count++] = packMove(sq, to, 0, 0, FLAG_NONE);
            } else if ((t >> 3) === enemy) {
              buf[count++] = packMove(sq, to, 0, t, FLAG_NONE);
            }
          }
          break;
        }
        case B: {
          for (let d = 0; d < 4; d++) {
            const dir = BISHOP_D[d];
            let to = sq + dir;
            while ((to & 0x88) === 0) {
              const t = b[to];
              if (t === EMPTY) {
                if (!capturesOnly) buf[count++] = packMove(sq, to, 0, 0, FLAG_NONE);
              } else {
                if ((t >> 3) === enemy) buf[count++] = packMove(sq, to, 0, t, FLAG_NONE);
                break;
              }
              to += dir;
            }
          }
          break;
        }
        case R: {
          for (let d = 0; d < 4; d++) {
            const dir = ROOK_D[d];
            let to = sq + dir;
            while ((to & 0x88) === 0) {
              const t = b[to];
              if (t === EMPTY) {
                if (!capturesOnly) buf[count++] = packMove(sq, to, 0, 0, FLAG_NONE);
              } else {
                if ((t >> 3) === enemy) buf[count++] = packMove(sq, to, 0, t, FLAG_NONE);
                break;
              }
              to += dir;
            }
          }
          break;
        }
        case Q: {
          for (let d = 0; d < 8; d++) {
            const dir = KING_D[d];
            let to = sq + dir;
            while ((to & 0x88) === 0) {
              const t = b[to];
              if (t === EMPTY) {
                if (!capturesOnly) buf[count++] = packMove(sq, to, 0, 0, FLAG_NONE);
              } else {
                if ((t >> 3) === enemy) buf[count++] = packMove(sq, to, 0, t, FLAG_NONE);
                break;
              }
              to += dir;
            }
          }
          break;
        }
        case K: {
          for (let d = 0; d < 8; d++) {
            const to = sq + KING_D[d];
            if ((to & 0x88) !== 0) continue;
            const t = b[to];
            if (t === EMPTY) {
              if (!capturesOnly) buf[count++] = packMove(sq, to, 0, 0, FLAG_NONE);
            } else if ((t >> 3) === enemy) {
              buf[count++] = packMove(sq, to, 0, t, FLAG_NONE);
            }
          }
          if (!capturesOnly) {
            if (s === WHITE && sq === 0x74) {
              if ((this.castle & CASTLE_WK) && b[0x77] === WR && b[0x75] === EMPTY && b[0x76] === EMPTY &&
                  !this.isSquareAttacked(0x74, BLACK) && !this.isSquareAttacked(0x75, BLACK) &&
                  !this.isSquareAttacked(0x76, BLACK)) {
                buf[count++] = packMove(0x74, 0x76, 0, 0, FLAG_CASTLE);
              }
              if ((this.castle & CASTLE_WQ) && b[0x70] === WR && b[0x73] === EMPTY && b[0x72] === EMPTY && b[0x71] === EMPTY &&
                  !this.isSquareAttacked(0x74, BLACK) && !this.isSquareAttacked(0x73, BLACK) &&
                  !this.isSquareAttacked(0x72, BLACK)) {
                buf[count++] = packMove(0x74, 0x72, 0, 0, FLAG_CASTLE);
              }
            } else if (s === BLACK && sq === 0x04) {
              if ((this.castle & CASTLE_BK) && b[0x07] === BR && b[0x05] === EMPTY && b[0x06] === EMPTY &&
                  !this.isSquareAttacked(0x04, WHITE) && !this.isSquareAttacked(0x05, WHITE) &&
                  !this.isSquareAttacked(0x06, WHITE)) {
                buf[count++] = packMove(0x04, 0x06, 0, 0, FLAG_CASTLE);
              }
              if ((this.castle & CASTLE_BQ) && b[0x00] === BR && b[0x03] === EMPTY && b[0x02] === EMPTY && b[0x01] === EMPTY &&
                  !this.isSquareAttacked(0x04, WHITE) && !this.isSquareAttacked(0x03, WHITE) &&
                  !this.isSquareAttacked(0x02, WHITE)) {
                buf[count++] = packMove(0x04, 0x02, 0, 0, FLAG_CASTLE);
              }
            }
          }
          break;
        }
      }
    }
    return count - offset;
  }

  isInsufficientMaterial() {
    if (this.nonPawnMat[0] > 330 || this.nonPawnMat[1] > 330) return false;
    const b = this.board;
    let wMinors = 0, bMinors = 0;
    let wBishColor = -1, bBishColor = -1;
    for (let s = 0; s < 2; s++) {
      const start = s << 5;
      const end = start + this.pieceLen[s];
      for (let idx = start; idx < end; idx++) {
        const sq = this.pieceSq[idx];
        if (sq < 0) continue;
        const type = b[sq] & 7;
        if (type === P || type === R || type === Q) return false;
        if (type === N || type === B) {
          if (s === WHITE) {
            wMinors++;
            if (type === B) wBishColor = ((sq >> 4) + (sq & 7)) & 1;
          } else {
            bMinors++;
            if (type === B) bBishColor = ((sq >> 4) + (sq & 7)) & 1;
          }
        }
      }
    }
    if (wMinors + bMinors <= 1) return true;
    if (wMinors === 1 && bMinors === 1 && wBishColor >= 0 && wBishColor === bBishColor) return true;
    return false;
  }

  evaluate() {
    if (this.isInsufficientMaterial()) return 0;

    const p = this.phase > 24 ? 24 : this.phase;
    let score = ((this.mgScore * p + this.egScore * (24 - p)) / 24) | 0;

    const b = this.board;
    const pSq = this.pieceSq;

    // Collect pawn structure per file (rows 0..7)
    this.pawnCount.fill(0);
    for (let i = 0; i < 8; i++) {
      this.pawnMinRow[i] = 8;      // White: smallest row = most advanced
      this.pawnMaxRow[i] = -1;
      this.pawnMinRow[8 + i] = 8;
      this.pawnMaxRow[8 + i] = -1; // Black: largest row = most advanced
    }

    for (let s = 0; s < 2; s++) {
      const start = s << 5;
      const end = start + this.pieceLen[s];
      const base = s << 3;
      for (let idx = start; idx < end; idx++) {
        const sq = pSq[idx];
        if (sq < 0) continue;
        if ((b[sq] & 7) === P) {
          const row = sq >> 4;
          const col = sq & 7;
          this.pawnCount[base + col]++;
          if (row < this.pawnMinRow[base + col]) this.pawnMinRow[base + col] = row;
          if (row > this.pawnMaxRow[base + col]) this.pawnMaxRow[base + col] = row;
        }
      }
    }

    for (let s = 0; s < 2; s++) {
      const sign = s === WHITE ? 1 : -1;
      const enemy = 1 - s;
      const ownBase = s << 3;
      const enemyBase = enemy << 3;
      const start = s << 5;
      const end = start + this.pieceLen[s];

      let dynMg = 0;
      let dynEg = 0;
      let bishops = 0;

      for (let idx = start; idx < end; idx++) {
        const sq = pSq[idx];
        if (sq < 0) continue;
        const type = b[sq] & 7;
        const row = sq >> 4;
        const col = sq & 7;

        if (type === P) {
          // Doubled pawn
          if (this.pawnCount[ownBase + col] > 1) {
            dynMg -= 10;
            dynEg -= 16;
          }
          // Isolated pawn
          const hasLeft = col > 0 && this.pawnCount[ownBase + col - 1] > 0;
          const hasRight = col < 7 && this.pawnCount[ownBase + col + 1] > 0;
          if (!hasLeft && !hasRight) {
            dynMg -= 14;
            dynEg -= 14;
          }
          // Passed pawn
          let passed = true;
          const cMin = col > 0 ? col - 1 : 0;
          const cMax = col < 7 ? col + 1 : 7;
          if (s === WHITE) {
            for (let c = cMin; c <= cMax; c++) {
              if (this.pawnMinRow[enemyBase + c] < row) { passed = false; break; }
            }
          } else {
            for (let c = cMin; c <= cMax; c++) {
              if (this.pawnMaxRow[enemyBase + c] > row) { passed = false; break; }
            }
          }
          if (passed) {
            const adv = s === WHITE ? (7 - row) : row;
            dynMg += PASSED_MG[adv];
            dynEg += PASSED_EG[adv];
          }
        } else if (type === N) {
          let mob = 0;
          for (let d = 0; d < 8; d++) {
            const to = sq + KNIGHT_D[d];
            if ((to & 0x88) === 0) {
              const t = b[to];
              if (t === EMPTY || (t >> 3) === enemy) mob++;
            }
          }
          dynMg += (mob - 4) * 4;
          dynEg += (mob - 4) * 4;
        } else if (type === B) {
          bishops++;
          let mob = 0;
          for (let d = 0; d < 4; d++) {
            const dir = BISHOP_D[d];
            let to = sq + dir;
            while ((to & 0x88) === 0) {
              const t = b[to];
              if (t === EMPTY) { mob++; }
              else { if ((t >> 3) === enemy) mob++; break; }
              to += dir;
            }
          }
          dynMg += (mob - 5) * 3;
          dynEg += (mob - 5) * 3;
        } else if (type === R) {
          let mob = 0;
          for (let d = 0; d < 4; d++) {
            const dir = ROOK_D[d];
            let to = sq + dir;
            while ((to & 0x88) === 0) {
              const t = b[to];
              if (t === EMPTY) { mob++; }
              else { if ((t >> 3) === enemy) mob++; break; }
              to += dir;
            }
          }
          dynMg += (mob - 7) * 2;
          dynEg += (mob - 7) * 3;

          if (this.pawnCount[ownBase + col] === 0) {
            if (this.pawnCount[enemyBase + col] === 0) {
              dynMg += 22;
              dynEg += 14;
            } else {
              dynMg += 12;
              dynEg += 8;
            }
          }
          if ((s === WHITE && row === 1) || (s === BLACK && row === 6)) {
            dynMg += 16;
            dynEg += 20;
          }
        } else if (type === Q) {
          let mob = 0;
          for (let d = 0; d < 8; d++) {
            const dir = KING_D[d];
            let to = sq + dir;
            while ((to & 0x88) === 0) {
              const t = b[to];
              if (t === EMPTY) { mob++; }
              else { if ((t >> 3) === enemy) mob++; break; }
              to += dir;
            }
          }
          dynMg += (mob - 10);
          dynEg += (mob - 10) * 2;
        }
      }

      if (bishops >= 2) {
        dynMg += 30;
        dynEg += 45;
      }

      // Simple king shelter in middlegame
      const ksq = this.kingSq[s];
      if (ksq >= 0 && this.nonPawnMat[enemy] >= 900) {
        const kRow = ksq >> 4;
        const kCol = ksq & 7;
        const backRow = s === WHITE ? 7 : 0;
        if (kRow === backRow && (kCol <= 2 || kCol >= 5)) {
          const ownP = (s << 3) | P;
          const fwd = s === WHITE ? -16 : 16;
          const cMin = kCol > 0 ? kCol - 1 : 0;
          const cMax = kCol < 7 ? kCol + 1 : 7;
          for (let c = cMin; c <= cMax; c++) {
            const f1 = ((kRow << 4) | c) + fwd;
            const f2 = f1 + fwd;
            if (b[f1] === ownP) dynMg += 12;
            else if (b[f2] === ownP) dynMg += 6;
            else dynMg -= 10;
          }
        }
      }

      const dyn = ((dynMg * p + dynEg * (24 - p)) / 24) | 0;
      score += sign * dyn;
    }

    const tempo = 10;
    return (this.side === WHITE ? score : -score) + tempo;
  }

  checkRepetition(ply) {
    const curIdx = this.histLen - 1 + ply;
    const hHi = this.hashHi;
    const hLo = this.hashLo;
    const minIdx = Math.max(0, curIdx - this.halfmove);
    let matches = 0;

    for (let i = curIdx - 2; i >= minIdx; i -= 2) {
      if (this.histHi[i] === hHi && this.histLo[i] === hLo) {
        matches++;
        if (i >= this.histLen - 1 || matches >= 2) return 0;
      }
    }

    if (this.extRepLen > 0) {
      for (let i = 0; i < this.extRepLen; i++) {
        if (this.extRepHi[i] === hHi && this.extRepLo[i] === hLo) {
          if (this.extRepCount[i] + matches >= 2) return 0;
        }
      }
    }
    return INF;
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
        const cap = (m >> 17) & 0xF;
        const promo = (m >> 14) & 7;
        if (cap > 0 || promo > 0) {
          const capVal = cap > 0 ? MVV_VAL[cap & 7] : 0;
          const promoVal = promo > 0 ? MVV_VAL[promo] : 0;
          const att = b[m & 0x7F] & 7;
          scores[i] = 1000000 + promoVal * 16 + capVal * 16 - MVV_VAL[att];
        } else if (m === k1) {
          scores[i] = 900000;
        } else if (m === k2) {
          scores[i] = 800000;
        } else {
          const mover = b[m & 0x7F];
          const to = (m >> 7) & 0x7F;
          scores[i] = hist[(mover << 7) | to];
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
      const cap = (m >> 17) & 0xF;
      const promo = (m >> 14) & 7;
      const att = b[m & 0x7F] & 7;
      scores[i] = (promo > 0 ? MVV_VAL[promo] * 16 : 0) + (cap > 0 ? MVV_VAL[cap & 7] * 16 : 0) - MVV_VAL[att];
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
        if (!this.makeMove(m)) continue;
        legal++;
        this.histHi[hIdx] = this.hashHi;
        this.histLo[hIdx] = this.hashLo;
        const givesCheck = this.isInCheck(this.side);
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
      const promo = (m >> 14) & 7;
      const cap = (m >> 17) & 0xF;
      if (promo === 0 && standPat + DELTA_VAL[cap & 7] + 180 <= alpha) continue;

      if (!this.makeMove(m)) continue;
      this.histHi[hIdx] = this.hashHi;
      this.histLo[hIdx] = this.hashLo;
      const givesCheck = this.isInCheck(this.side);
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

    if (alpha < -MATE + ply) alpha = -MATE + ply;
    if (beta > MATE - ply - 1) beta = MATE - ply - 1;
    if (alpha >= beta) return alpha;

    if (ply > 0) {
      if (this.halfmove >= 100 && !inCheck) return 0;
      if (this.isInsufficientMaterial()) return 0;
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
    const ttBound = this.ttBoundAge[ttIdx] & 3;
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

    // Null-move pruning (not in check, not in low-material endgames)
    if (!isPV && !inCheck && allowNull && depth >= 3 && this.nonPawnMat[this.side] > 330) {
      const r = depth >= 6 ? 3 : 2;
      this.makeNullMove();
      const hIdx = this.histLen + ply;
      this.histHi[hIdx] = this.hashHi;
      this.histLo[hIdx] = this.hashLo;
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
      const isCaptureOrPromo = (((m >> 17) & 0xF) !== 0) || (((m >> 14) & 7) !== 0);
      const moverPiece = this.board[m & 0x7F];

      if (!this.makeMove(m)) continue;
      legal++;

      this.histHi[hIdx] = this.hashHi;
      this.histLo[hIdx] = this.hashLo;
      const givesCheck = this.isInCheck(this.side);

      let score;
      if (legal === 1) {
        score = -this.search(depth - 1, -beta, -alpha, ply + 1, true, givesCheck);
      } else {
        let red = 0;
        if (depth >= 3 && legal >= 4 && !inCheck && !isCaptureOrPromo && !givesCheck && m !== k1 && m !== k2) {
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
            if (!isCaptureOrPromo) {
              if (k1 !== m) {
                this.killer2[ply] = k1;
                this.killer1[ply] = m;
              }
              const hKey = (moverPiece << 7) | ((m >> 7) & 0x7F);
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
      return inCheck ? (-MATE + ply) : 0;
    }

    if (this.halfmove >= 100) return 0;

    const bound = bestScore > origAlpha ? TT_EXACT : TT_UPPER;
    this.storeTT(depth, bestScore, bound, bestMove, ply);
    return bestScore;
  }

  chooseMove(state) {
    this.loadState(state);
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
          this.makeMove(m);
          this.histHi[hIdx] = this.hashHi;
          this.histLo[hIdx] = this.hashLo;
          const givesCheck = this.isInCheck(this.side);

          let score;
          if (i === 0) {
            score = -this.search(depth - 1, -beta, -curAlpha, 1, true, givesCheck);
          } else if (inOpening) {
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
    const from = m & 0x7F;
    const to = (m >> 7) & 0x7F;
    const promo = (m >> 14) & 7;
    return {
      from: { row: from >> 4, col: from & 7 },
      to: { row: to >> 4, col: to & 7 },
      promote: promo > 0 ? PROMO_CHARS[promo].toUpperCase() : undefined,
    };
  }
}

const sharedEngine = new ChessEngine();
const perftEngine = new ChessEngine();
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

function chooseMove(state) {
  return sharedEngine.chooseMove(state);
}

module.exports = { ChessEngine, chooseMove, perft };
