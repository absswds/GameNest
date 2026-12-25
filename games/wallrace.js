// games/wallrace.js — Wall Race (2-4 players): be the first across, or build walls in the others' way.
// Geometry lives in public/js/wallrace-core.js.
const core = require('../public/js/wallrace-core');

exports.name = 'wallrace';
exports.minPlayers = 2;
exports.maxPlayers = 4;
exports.slow = true;  // a long think is normal here: ask the host later about someone who does not move

const MOVE_LIMIT = 400; // the closest pawn wins a game nobody wants to finish

exports.createState = () => ({
  currentPlayer: 0,
  winner: null,
  pawns: [],       // cell of each seat, 0..80
  goals: [],       // 0 top row, 1 bottom row, 2 right column, 3 left column
  left: [],        // walls each seat still has
  walls: [],       // { r, c, d: 'h' | 'v', by }
  lastMove: null,  // { type: 'move', player, from, to } | { type: 'wall', player, r, c, d }
  moves: 0,
});

exports.initGame = (state, playerCount) => {
  const n = Math.max(2, Math.min(4, playerCount || 2));
  state.goals = core.LAYOUT[n].slice();
  state.pawns = state.goals.map((g) => core.HOME[g]);
  state.left = new Array(n).fill(core.WALLS[n]);
  state.walls = [];
  state.currentPlayer = 0;
  state.winner = null;
  state.lastMove = null;
  state.moves = 0;
};

// null when the wall may go there, else the error key
function wallError(state, seat, w) {
  if (!core.validWall(w)) return 'g_invalid_action';
  if (state.left[seat] <= 0) return 'wr_no_walls';
  if (!core.wallFits(state.walls, w)) return 'wr_wall_blocked';
  const open = core.openOf(state.walls);
  core.setWall(open, w);
  for (let i = 0; i < state.pawns.length; i++) if (core.distance(open, state.pawns[i], state.goals[i]) < 0) return 'wr_must_leave_path';
  return null;
}
exports.wallError = wallError;

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null) return 'g_game_over';
  if (!state.pawns.length) return 'g_invalid_action';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';
  const type = data && data.type;
  if (type === 'move') {
    const from = state.pawns[playerIndex];
    if (!core.pawnMoves(core.openOf(state.walls), state.pawns, playerIndex).includes(data.to)) return 'wr_illegal_step';
    state.pawns[playerIndex] = data.to;
    state.lastMove = { type, player: playerIndex, from, to: data.to };
    if (core.GOALS[state.goals[playerIndex]](data.to)) { state.winner = playerIndex; return null; }
  } else if (type === 'wall') {
    const w = { r: data.r, c: data.c, d: data.d };
    const err = wallError(state, playerIndex, w);
    if (err) return err;
    state.walls.push({ ...w, by: playerIndex });
    state.left[playerIndex]--;
    state.lastMove = { type, player: playerIndex, ...w };
  } else if (data && data.pass === true) {
    // Only for a pawn that is boxed in by the others with no wall left
    if (state.left[playerIndex] > 0 || core.pawnMoves(core.openOf(state.walls), state.pawns, playerIndex).length) return 'g_invalid_action';
    state.lastMove = { type: 'pass', player: playerIndex };
  } else return 'g_unknown_action';
  state.moves++;
  if (state.moves >= MOVE_LIMIT) {
    const open = core.openOf(state.walls);
    const d = state.pawns.map((p, i) => core.distance(open, p, state.goals[i]));
    const best = Math.min(...d);
    state.winner = d.filter((x) => x === best).length > 1 ? -1 : d.indexOf(best);
    return null;
  }
  state.currentPlayer = (playerIndex + 1) % state.pawns.length;
  return null;
};

// Nothing is hidden; the player to move also gets their legal steps, everybody the length of each way.
exports.playerView = (state, playerIndex) => {
  const view = { ...state, legalSteps: [], canPass: false, dist: [] };
  if (!state.pawns || !state.pawns.length) return view;
  const open = core.openOf(state.walls);
  view.dist = state.pawns.map((p, i) => core.distance(open, p, state.goals[i]));
  if (state.winner === null && state.currentPlayer === playerIndex) {
    view.legalSteps = core.pawnMoves(open, state.pawns, playerIndex);
    view.canPass = !view.legalSteps.length && state.left[playerIndex] <= 0;
  }
  return view;
};
