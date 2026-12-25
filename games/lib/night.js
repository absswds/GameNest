// games/lib/night.js
// The room's score sheet for the whole evening: who won how many games, whatever was played.
// It belongs to the room, so it survives changing the game, reconnects and people leaving.

const LOG_LENGTH = 12;

const list = (v) => (Array.isArray(v) ? v : []);
const seatsWhere = (n, test) => Array.from({ length: n }, (_, i) => i).filter(test);

// Seats that won a finished game: [] for a draw, null while it is still running (or when the
// result does not count yet, such as a single Texas hand).
function winnerSeats(game, state, n) {
  if (!state) return null;
  const mahjong = game === 'mahjong-sichuan' || game === 'mahjong-cantonese';
  const w = state.winner;
  if (w === null || w === undefined) {
    if (!mahjong || state.phase !== 'over') return null;
  }
  if (game === 'texas' && !state.sessionOver) return null;
  const inSeats = (seats) => Array.from(new Set(seats)).filter(i => Number.isInteger(i) && i >= 0 && i < n);
  let won;
  if (game === 'oldmaid' && Number.isInteger(state.loser) && state.loser >= 0) {
    won = seatsWhere(n, i => i !== state.loser);
  } else if (list(state.winners).length) {
    won = state.winners;
  } else if (game === 'doudizhu' && w < -1) {
    won = seatsWhere(n, i => (i === state.landlord) === (w === -2));
  } else if (game === 'werewolf' && w < -1) {
    won = seatsWhere(n, i => (list(state.roles)[i] === 'wolf') === (w === -2));
  } else if (game === 'undercover' && w < -1) {
    won = seatsWhere(n, i => (['undercover', 'blank'].includes(list(state.roles)[i])) === (w === -3));
  } else if (game === 'guandan' && w < -1) {
    won = seatsWhere(n, i => (i % 2 === 0) === (w === -2));
  } else {
    won = [w];
  }
  won = inSeats(won);
  return won.length >= n ? [] : won; // everybody "won": a tie
}

function createNight() {
  return { nextId: 1, rows: new Map(), log: [], games: 0 };
}

// The row of whoever sits on a seat (an entry of room.players / room.bots). Someone who left for
// good and came back under the same name gets their old row again.
function rowOf(night, who, isBot, liveIds) {
  if (who.nightId && night.rows.has(who.nightId)) return night.rows.get(who.nightId);
  const name = who.standIn ? who.standIn.name : who.name;
  if (!isBot) {
    for (const [id, row] of night.rows) {
      if (!row.bot && row.name === name && !liveIds.has(id)) { who.nightId = id; return row; }
    }
  }
  const id = night.nextId++;
  const row = { name, avatar: who.avatar, bot: isBot, wins: 0, played: 0 };
  night.rows.set(id, row);
  who.nightId = id;
  return row;
}

// seats: [{ seat, who, bot }]. A stand-in bot (who.standIn) plays for the person whose nightId it carries.
function record(night, game, winners, seats) {
  const live = new Set(seats.map(s => s.who.nightId).filter(Boolean));
  const names = [];
  for (const s of seats) {
    const row = rowOf(night, s.who, s.bot && !s.who.standIn, live);
    live.add(s.who.nightId);
    if (!s.who.standIn) { row.name = s.who.name; row.avatar = s.who.avatar; }
    row.played++;
    if (winners.includes(s.seat)) { row.wins++; names.push(row.name); }
  }
  night.games++;
  night.log.unshift({ game, winners: names });
  night.log.length = Math.min(night.log.length, LOG_LENGTH);
}

// What the clients get: rows best first, `index` is the seat of someone who is here now (else -1).
function nightView(night, seats) {
  if (!night || !night.games) return null;
  const seatOf = new Map();
  for (const s of seats) {
    if (!s.who.nightId) continue;
    seatOf.set(s.who.nightId, s.seat);
    const row = night.rows.get(s.who.nightId);
    if (row && !s.who.standIn) { row.name = s.who.name; row.avatar = s.who.avatar; }
  }
  const rows = Array.from(night.rows, ([id, r]) => ({
    name: r.name, avatar: r.avatar, bot: r.bot, wins: r.wins, played: r.played, index: seatOf.has(id) ? seatOf.get(id) : -1,
  }));
  rows.sort((a, b) => b.wins - a.wins || a.played - b.played);
  return { games: night.games, rows, log: night.log };
}

module.exports = { winnerSeats, createNight, record, nightView };
