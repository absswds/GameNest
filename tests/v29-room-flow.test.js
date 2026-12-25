// Room flow: leaving and coming back mid-game, stand-in bots, host hand-over, seat swaps with bots.
// Runs against a real server whose grace periods are cut to 1 % (GAMENEST_GRACE_SCALE).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const PORT = 3298;
const SCALE = 0.01; // leave 0.1 s, host role 0.3 s, dropped mid-game 1.2 s, waiting room 3 s
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

let srv;
const socks = new Set();
test.before(async () => {
  srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), GAMENEST_GRACE_SCALE: String(SCALE) },
  });
  for (let i = 0; i < 60; i++) {
    try { await connect(); return; } catch (e) { await delay(150); }
  }
  throw new Error('server did not start');
});
test.after(() => { for (const s of socks) s.terminate(); srv.kill(); });

function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    ws.once('error', reject);
    ws.once('open', () => {
      socks.add(ws);
      const c = { ws, msgs: [], players: [], state: null, seat: null };
      ws.on('message', (raw) => {
        const m = JSON.parse(raw);
        c.msgs.push(m);
        if (m.players) c.players = m.players;
        if (m.state) c.state = m.state;
        if (m.roomId) c.roomId = m.roomId;
        if (m.resumeToken) c.token = m.resumeToken;
        if (typeof m.playerIndex === 'number') c.seat = m.playerIndex;
      });
      c.send = (type, data) => ws.send(JSON.stringify({ type, data }));
      c.drop = () => new Promise((r) => { ws.once('close', r); ws.terminate(); });
      c.me = () => c.players.find((p) => p.index === c.seat && !p.isBot);
      c.until = async (pred, what, ms = 5000) => {
        for (const end = Date.now() + ms; Date.now() < end; await delay(15)) {
          const hit = typeof pred === 'string' ? c.msgs.find((m) => m.type === pred) : pred(c);
          if (hit) return hit;
        }
        throw new Error('timed out: ' + (what || pred));
      };
      resolve(c);
    });
  });
}

// A room with `humans` people and `bots` bots, everybody ready. Returns the clients, host first.
async function room(game, humans, bots = 0) {
  const host = await connect();
  host.send('create_room', { game, lang: 'en' });
  await host.until('room_created');
  const all = [host];
  for (let i = 1; i < humans; i++) {
    const c = await connect();
    c.send('join_room', { roomId: host.roomId });
    await c.until('room_joined');
    all.push(c);
  }
  for (let i = 0; i < bots; i++) host.send('add_bot');
  await host.until((c) => c.players.length === humans + bots, 'bots added');
  for (const c of all) c.send('player_ready');
  await host.until((c) => c.players.every((p) => p.ready), 'all ready');
  return all;
}
async function play(game, humans, bots) {
  const all = await room(game, humans, bots);
  all[0].send('start_game');
  for (const c of all) await c.until('game_started');
  return all;
}
async function back(roomId, resumeToken) {
  const c = await connect();
  c.send('join_room', { roomId, resumeToken });
  await c.until((x) => x.msgs.length, 'answer to join_room');
  return c;
}
function openingBoard() {
  const reversi = require('../games/reversi');
  const s = reversi.createState();
  if (reversi.initGame) reversi.initGame(s, 2);
  return s.board;
}
const marks = (c) => c.state.board.flat().filter((v) => v !== null).length;

test('someone who leaves mid-game is replaced by a bot that plays on from their position', async () => {
  const [host, guest] = await play('tictactoe', 2);
  host.send('set_name', { name: 'Ann' });
  guest.send('set_name', { name: 'Bob' });
  await host.until((c) => c.players.some((p) => p.name === 'Bob'), 'name set');
  host.send('game_move', { cell: 0 });
  await host.until((c) => marks(c) === 1, 'first move');
  guest.send('leave_room');
  const note = await host.until('seat_taken_over', null, 2000);
  assert.equal(note.index, guest.seat);
  assert.equal(note.name, 'Bob');
  const seat = host.players.find((p) => p.index === guest.seat);
  assert.equal(seat.isBot, true);
  assert.match(seat.name, /^Bob.*AI/);
  await host.until((c) => marks(c) === 2, 'the bot moves for Bob');
});

test('with three players the game goes on too, and the hand stays as it was', async () => {
  const [host, guest] = await play('uno', 2, 1); // the host is first and does not move
  const before = host.state.hands.map((h) => h.length);
  guest.send('leave_room');
  await host.until('seat_taken_over', null, 2000);
  assert.equal(host.players.length, 3);
  assert.equal(host.players.filter((p) => p.isBot).length, 2);
  assert.deepEqual(host.state.hands.map((h) => h.length), before);
});

test('back with the old token: the seat is theirs again', async () => {
  const [host, guest] = await play('tictactoe', 2);
  guest.send('leave_room');
  await host.until('seat_taken_over', null, 2000);
  const again = await back(guest.roomId, guest.token);
  assert.equal(again.msgs[0].type, 'room_joined');
  assert.equal(again.seat, guest.seat);
  assert.equal(again.token, guest.token);
  await host.until('seat_returned');
  assert.equal(host.players.find((p) => p.index === guest.seat).isBot, false);
  host.send('game_move', { cell: 0 });
  await again.until((c) => marks(c) === 1, 'move seen');
  await delay(1500); // a bot would have moved by now
  assert.equal(marks(again), 1);
});

test('a mis-tap on leave is undone by coming back at once', async () => {
  const [host, guest] = await play('tictactoe', 2);
  guest.send('leave_room');
  const again = await back(guest.roomId, guest.token);
  assert.equal(again.seat, guest.seat);
  await delay(300);
  assert.equal(host.msgs.some((m) => m.type === 'seat_taken_over'), false);
});

test('bots never play alone: the room goes when the last person is gone for good', async () => {
  const [host, guest] = await play('tictactoe', 2);
  guest.send('leave_room');
  await host.until('seat_taken_over', null, 2000);
  await host.drop();
  await delay(1600);
  const late = await back(host.roomId, host.token);
  assert.equal(late.msgs[0].type, 'error');
});

test('a game without bots ends or goes on when someone leaves', async () => {
  const [host, guest] = await play('suikabattle', 2);
  guest.send('leave_room');
  await host.until((c) => c.state.winner === host.seat, 'the one who stayed wins', 2000);
});

test('drawguess: nobody waits for a player who left', () => {
  const dg = require('../games/drawguess');
  const start = (mode, n) => {
    const s = dg.createState();
    s._options = { mode };
    dg.initGame(s, n);
    s.mode = mode;
    return s;
  };
  // Relay: three votes were needed for the reveal to end
  const w = start('whisper', 3);
  Object.assign(w, { phase: 'reveal', votes: { 0: 'match', 1: 'match' } });
  dg.onPlayerLeft(w, 2);
  assert.equal(w.phase, 'round_result');
  // Draw & guess: the only one still guessing left
  const g = start('stage', 3);
  Object.assign(g, { phase: 'playing', correct: {} });
  const [a, b] = [0, 1, 2].filter((i) => i !== g.drawerIndex);
  g.correct[a] = true;
  dg.onPlayerLeft(g, b);
  assert.notEqual(g.phase, 'playing');
  // Two players, one leaves: over
  const two = start('stage', 2);
  dg.onPlayerLeft(two, 1);
  assert.equal(two.phase, 'gameover');
});

test('minesweeper: the last one still playing wins', () => {
  const ms = require('../games/minesweeper');
  const s = ms.createState();
  ms.initGame(s, 3);
  ms.onPlayerLeft(s, 1);
  assert.equal(s.winner, null);
  ms.onPlayerLeft(s, 0);
  assert.equal(s.winner, 2);
});

test('swapping seats with a bot: the bot plays its new seat', async () => {
  const [host] = await room('reversi', 1, 1);
  const bot = host.players.find((p) => p.isBot);
  host.send('set_bot_difficulty', { playerIndex: bot.index, difficulty: 'easy' });
  await host.until((c) => c.players.find((p) => p.isBot).botDifficulty === 'easy', 'difficulty set');
  host.send('swap_seat', { fromIndex: 0, toIndex: 1 });
  await host.until((c) => c.players.find((p) => p.isBot).index === 0, 'swapped');
  const moved = host.players.find((p) => p.isBot);
  assert.equal(moved.name, bot.name);
  assert.equal(moved.avatar, bot.avatar);
  assert.equal(moved.botDifficulty, 'easy');
  const opening = JSON.stringify(openingBoard());
  if (!host.me().ready) host.send('player_ready');
  host.send('start_game');
  await host.until((c) => c.state && JSON.stringify(c.state.board) !== opening, 'the bot opens');
});

test('nobody in the waiting room is thrown into a game the bots started', async () => {
  const [host, guest] = await room('doudizhu', 2, 1);
  const { roomId, token } = guest;
  await guest.drop();
  const other = await connect();
  other.send('release_seat', { roomId, resumeToken: token });
  await host.until((c) => c.players.length === 2, 'seat freed');
  await delay(2500);
  assert.equal(host.msgs.some((m) => m.type === 'game_state' || m.type === 'game_started'), false);
});

test('a host who leaves the waiting room hands over at once', async () => {
  const [host, guest] = await room('tictactoe', 2);
  host.send('leave_room');
  const m = await guest.until('host_changed', null, 1000);
  assert.equal(m.hostIndex, guest.seat);
  await guest.until((c) => c.me().isHost, 'host flag', 1000);
});

test('starting while a ready player is offline: their seat gets the in-game grace, not five minutes', async () => {
  const [host, guest] = await room('tictactoe', 2);
  await guest.drop();
  await host.until('player_left');
  host.send('start_game');
  await host.until('game_started');
  await host.until('seat_taken_over', null, 1900); // 1.2 s in a game, 3 s in the waiting room
});

test('a room whose host is gone gets a new one when somebody returns', async () => {
  const [host, guest] = await room('tictactoe', 2);
  await host.drop();
  await guest.drop();
  const other = await connect();
  other.send('release_seat', { roomId: host.roomId, resumeToken: host.token });
  await delay(100);
  const again = await back(guest.roomId, guest.token);
  assert.equal(again.msgs[0].type, 'room_joined');
  assert.equal(again.me().isHost, true);
});

test('a host who drops for a moment stays host when someone joins; a longer absence moves the role', async () => {
  const host = await connect();
  host.send('create_room', { game: 'uno', lang: 'en' });
  await host.until('room_created');
  const second = await connect();
  second.send('join_room', { roomId: host.roomId });
  await second.until('room_joined');
  await host.drop();
  const third = await connect();
  third.send('join_room', { roomId: host.roomId });
  await third.until('room_joined');
  assert.equal(third.players.find((p) => p.isHost).index, host.seat);
  await delay(400);
  const fourth = await connect();
  fourth.send('join_room', { roomId: host.roomId });
  await fourth.until('room_joined');
  assert.ok([second.seat, third.seat].includes(fourth.players.find((p) => p.isHost).index), 'someone who is there');
});

test('leaving and joining again on one socket keeps the seat', async () => {
  const [, guest] = await room('tictactoe', 2);
  const before = guest.token;
  guest.send('leave_room');
  await guest.until('left_room');
  guest.msgs.length = 0;
  guest.send('join_room', { roomId: guest.roomId });
  const joined = await guest.until('room_joined');
  assert.equal(joined.resumeToken, before);
  await delay(3300); // past the waiting-room grace
  guest.msgs.length = 0;
  guest.send('player_ready');
  await guest.until((c) => c.msgs.some((m) => m.players), 'still seated', 1000);
});

test('client: the host flag and the resume token follow what the server says', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public/js/room-client.js'), 'utf8');
  const body = (head) => {
    const at = js.indexOf(head);
    assert.ok(at > 0, head);
    return js.slice(at, js.indexOf('\n    }', at));
  };
  assert.match(body('host_changed(msg) {'), /syncHost\(\)/);
  assert.match(body('game_started(msg) {'), /syncHost\(\)/);
  assert.match(body('function handlePlayerChange('), /syncHost\(\)/);
  const joined = body('function handleRoomJoined(');
  assert.match(joined, /resumeToken = msg\.resumeToken/);
  assert.match(joined, /GNSession\.sendProfile\(ws\)/);
  assert.match(js, /setInterval\([^]{0,120}GNSession\.touch\(\)/);
  for (const lang of ['zh', 'en']) {
    const text = fs.readFileSync(path.join(ROOT, `public/js/lang/${lang}.js`), 'utf8');
    for (const key of ['seat_taken_over', 'seat_returned']) assert.match(text, new RegExp(`'${key}': '[^']*%s`));
  }
});

test('client: someone closing the page after the last move leaves the result up for the others', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/js/room-client.js'), 'utf8');
  const change = src.slice(src.indexOf('function handlePlayerChange('), src.indexOf('// Server message type -> handler'));
  const kept = change.indexOf('if (isGameFinished()) return;');
  assert.ok(kept > 0 && kept < change.indexOf('hideResultOverlay()'));
});
