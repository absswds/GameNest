// The table waits for someone: the host decides (a bot plays on / remove / wait), and a host who is
// gone hands the role to somebody who is there. Grace periods cut to 2 %: away 0.16 s, idle 0.4 s.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const PORT = 3289;
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
let srv;
const socks = new Set();
test.before(async () => {
  srv = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, PORT: String(PORT), GAMENEST_GRACE_SCALE: '0.02' },
  });
  for (let i = 0; i < 60; i++) { try { await connect(); return; } catch (e) { await delay(150); } }
  throw new Error('server did not start');
});
test.after(() => { for (const s of socks) s.terminate(); srv.kill(); });

function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    ws.once('error', reject);
    ws.once('open', () => {
      socks.add(ws);
      const c = { ws, msgs: [], players: [] };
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
      c.saw = (type) => c.msgs.filter((m) => m.type === type);
      c.until = async (pred, ms = 4000) => {
        for (const end = Date.now() + ms; Date.now() < end; await delay(10)) {
          const hit = typeof pred === 'string' ? c.saw(pred)[0] : pred(c);
          if (hit) return hit;
        }
        throw new Error('timed out: ' + pred);
      };
      resolve(c);
    });
  });
}

// `n` people in a running game, host first
async function table(game, n, opts = {}) {
  const host = await connect();
  host.send('create_room', { game, lang: 'en' });
  await host.until('room_created');
  const all = [host];
  for (let i = 1; i < n; i++) {
    const c = await connect();
    c.send('join_room', { roomId: host.roomId, agent: opts.agent === i });
    await c.until('room_joined');
    c.send('player_ready');
    all.push(c);
  }
  await host.until(() => host.players.filter((p) => p.ready).length === n - 1);
  host.send('start_game');
  for (const c of all) await c.until('game_started');
  return all;
}

// Number bomb: seat 0 starts; a guess passes the turn on, unless it happens to be the bomb
async function turnTo(all, seat) {
  for (let k = 0; k < 30 && all[0].state.currentPlayer !== seat; k++) {
    const seen = all[0].saw('game_state').length;
    all[all[0].state.currentPlayer].send('game_move', { guess: all[0].state.low });
    await all[0].until(() => all[0].saw('game_state').length > seen);
  }
  assert.equal(all[0].state.currentPlayer, seat);
}

test('20 s without a move: the host is asked, lets a bot play, and the player takes the seat back', async () => {
  const all = await table('numberbomb', 3);
  const [host, guest, third] = all;
  await turnTo(all, 1);
  const ask = await host.until('seat_waiting');
  assert.equal(ask.index, 1);
  assert.equal(ask.reason, 'idle');
  assert.equal(ask.canBot, true);
  await guest.until('seat_nudge');
  assert.equal(third.saw('seat_waiting').length, 0, 'only the host is asked');
  third.send('seat_decision', { index: 1, action: 'remove' });
  await delay(80);
  assert.equal(guest.saw('kicked').length, 0, 'only the host decides');

  host.send('seat_decision', { index: 1, action: 'bot' });
  await guest.until('seat_lent');
  await host.until(() => host.players.some((p) => p.index === 1 && p.isBot));
  guest.send('join_room', { roomId: guest.roomId, resumeToken: guest.token });
  await host.until(() => host.players.some((p) => p.index === 1 && !p.isBot));
  assert.equal(guest.saw('room_joined').length, 2);
  assert.equal(guest.seat, 1);
});

test('looking at another app is asked about sooner, and coming back takes the question away', async () => {
  const all = await table('numberbomb', 2);
  const [host, guest] = all;
  guest.send('page_hidden', { hidden: true });
  await turnTo(all, 1);
  const ask = await host.until('seat_waiting');
  assert.equal(ask.reason, 'away');
  guest.send('page_hidden', { hidden: false });
  await host.until('seat_waiting_over');
});

test('removed: a bot plays on and the old token does not bring the player back', async () => {
  const all = await table('numberbomb', 3);
  const [host, guest] = all;
  await turnTo(all, 1);
  await host.until('seat_waiting');
  host.send('seat_decision', { index: 1, action: 'remove' });
  await guest.until('kicked');
  await host.until(() => host.players.some((p) => p.index === 1 && p.isBot));
  const again = await connect();
  again.send('join_room', { roomId: host.roomId, resumeToken: guest.token });
  await again.until('kicked');
  assert.ok(host.players.some((p) => p.index === 1 && p.isBot));
});

test('"wait" keeps the host in peace for longer', async () => {
  const all = await table('numberbomb', 2);
  const [host] = all;
  await turnTo(all, 1);
  await host.until('seat_waiting');
  host.send('seat_decision', { index: 1, action: 'wait' });
  await host.until('seat_waiting_over');
  await delay(600);
  assert.equal(host.saw('seat_waiting').length, 1);
  await host.until(() => host.saw('seat_waiting').length === 2);
});

test('a host who dropped hands the role to someone who is there, who is then asked', async () => {
  const all = await table('numberbomb', 3);
  const [host, b, c] = all;
  await turnTo(all, 0);
  host.ws.terminate();
  const moved = await b.until('host_changed');
  assert.ok([1, 2].includes(moved.hostIndex));
  const boss = moved.hostIndex === 1 ? b : c;
  assert.equal((await boss.until('seat_waiting')).index, 0);
  boss.send('seat_decision', { index: 0, action: 'bot' });
  await boss.until(() => boss.players.some((p) => p.index === 0 && p.isBot));
});

test('in the waiting room a dropped host is replaced too', async () => {
  const host = await connect();
  host.send('create_room', { game: 'numberbomb', lang: 'en' });
  await host.until('room_created');
  const guest = await connect();
  guest.send('join_room', { roomId: host.roomId });
  await guest.until('room_joined');
  host.ws.terminate();
  assert.equal((await guest.until('host_changed')).hostIndex, guest.seat);
  await guest.until(() => guest.players.some((p) => p.index === guest.seat && p.isHost));
});

test('chess gives a minute, an AI client three times as long, and it never becomes the judge', async () => {
  const slow = await table('gomoku', 2);
  slow[0].send('game_move', { row: 7, col: 7 });
  await delay(900);
  assert.equal(slow[0].saw('seat_waiting').length, 0);
  await slow[0].until('seat_waiting');

  const all = await table('numberbomb', 2, { agent: 1 });
  await turnTo(all, 1);
  await delay(800);
  assert.equal(all[0].saw('seat_waiting').length, 0, 'an AI may think for a while');
  await all[0].until('seat_waiting');
  all[0].ws.terminate();
  await delay(900);
  assert.equal(all[1].saw('seat_waiting').length, 0);
});

test('Code Contact knows at once which seats are bots, when one takes over and when the person is back', async () => {
  const all = await table('codewords', 4), host = all[0];
  all.forEach((c, i) => c.send('game_move', { type: 'role', chief: i < 2 }));
  await host.until(() => host.state.phase === 'clue');
  assert.equal(host.state.botClues, undefined);
  // The view that comes with the news, not the one after the next move
  const viewAfter = (type) => host.until(() => { const at = host.msgs.findIndex((m) => m.type === type); return at >= 0 && host.msgs.slice(at).find((m) => m.type === 'game_state'); });
  all[2].send('leave_room');
  assert.ok((await viewAfter('seat_taken_over')).state.botClues, 'a team of bots: the contact gets the clues they understand');
  const back = await connect();
  back.send('join_room', { roomId: host.roomId, resumeToken: all[2].token });
  assert.equal((await viewAfter('seat_returned')).state.botClues, undefined, 'a person guesses again');
});
