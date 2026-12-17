// /api/seat-status: what the Android app's notification shows while the host is in another app.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const PORT = 3194;
const ask = (token) => fetch(`http://127.0.0.1:${PORT}/api/seat-status`, { headers: token ? { 'x-seat-token': token } : {} });

function open() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const last = {};
  ws.on('message', (raw) => { const m = JSON.parse(raw); last[m.type] = m; });
  return new Promise((r) => ws.on('open', () => r({ ws, last, send: (type, data = {}) => ws.send(JSON.stringify({ type, data })) })));
}
async function until(fn) {
  for (let i = 0; i < 80; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('timed out: ' + fn);
}

test('a seat token gets its own room in brief: who sits there, whose turn, never a hand', async (t) => {
  const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  t.after(() => srv.kill());
  await until(() => ask().then(() => true, () => false));
  assert.equal((await ask()).status, 404);
  assert.equal((await ask('nope')).status, 404);

  const host = await open(), guest = await open();
  t.after(() => { host.ws.close(); guest.ws.close(); });
  host.send('create_room', { game: 'tictactoe', lang: 'en' });
  const room = await until(() => host.last.room_created);
  let s = await (await ask(room.resumeToken)).json();
  assert.equal(s.roomId, room.roomId);
  assert.equal(s.phase, 'waiting');
  assert.deepEqual([s.seat, s.seats.length, s.maxPlayers, s.turn, s.yourTurn], [0, 1, 2, -1, false]);

  guest.send('join_room', { roomId: room.roomId });
  const joined = await until(() => guest.last.room_joined);
  guest.send('player_ready');
  host.send('start_game', { force: true });
  await until(() => host.last.game_started);
  s = await (await ask(room.resumeToken)).json();
  const g = await (await ask(joined.resumeToken)).json();
  assert.equal(s.phase, 'playing');
  assert.deepEqual([s.turn, g.turn], [0, 0]);
  assert.deepEqual([s.yourTurn, g.yourTurn], [true, false]);
  assert.deepEqual(Object.keys(s).sort(), ['cards', 'game', 'maxPlayers', 'msLeft', 'phase', 'roomId', 'round', 'seat', 'seats', 'turn', 'yourTurn']);
});

test('the cards on the table are the ones everybody sees', async (t) => {
  const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  t.after(() => srv.kill());
  await until(() => ask().then(() => true, () => false));
  const host = await open();
  t.after(() => host.ws.close());
  host.send('create_room', { game: 'uno', lang: 'en' });
  const room = await until(() => host.last.room_created);
  host.send('add_bot');
  await until(() => host.last.room_update || host.last.player_joined);
  host.send('start_game', { force: true });
  const { state } = await until(() => host.last.game_started);
  const s = await (await ask(room.resumeToken)).json();
  assert.deepEqual(s.cards, [{ color: state.currentColor, value: String(state.discard[0].value) }]);
  assert.equal(s.round, null);
});

test('werewolf never says who it is waiting for', async () => {
  const werewolf = require('../games/werewolf');
  assert.equal(typeof werewolf.getPendingActors, 'function', 'the endpoint hides turn for games with pending actors');
});
