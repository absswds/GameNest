// The host changes the game without anybody leaving, everyone can vote, and the evening's score sheet goes on.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const night = require('../games/lib/night');

const PORT = 3291;

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const log = [];
  const waiting = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    log.push(m);
    for (const w of waiting.slice()) if (w.test(m)) { waiting.splice(waiting.indexOf(w), 1); w.res(m); }
  });
  return {
    ws, log,
    open: () => new Promise((r) => ws.on('open', r)),
    send: (type, data) => ws.send(JSON.stringify({ type, data })),
    // next message that matches (only ones arriving from now on)
    next: (type, pred) => new Promise((res, rej) => {
      const w = { test: (m) => m.type === type && (!pred || pred(m)), res };
      waiting.push(w);
      setTimeout(() => rej(new Error('no ' + type)), 5000).unref();
    }),
  };
}

let srv;
test.before(async () => {
  srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    const ok = await new Promise((r) => {
      const w = new WebSocket(`ws://127.0.0.1:${PORT}`);
      w.on('open', () => { w.close(); r(true); });
      w.on('error', () => r(false));
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('server did not start');
});
test.after(() => srv.kill());

async function room(game, guests) {
  const host = client();
  await host.open();
  let p = host.next('room_created');
  host.send('create_room', { game, lang: 'zh' });
  const { roomId } = await p;
  const others = [];
  for (let i = 0; i < guests; i++) {
    const g = client();
    await g.open();
    p = g.next('room_joined');
    g.send('join_room', { roomId });
    await p;
    others.push(g);
  }
  return { host, others, roomId };
}

test('changing the game keeps everybody, resets options and swaps the bots', async () => {
  const { host, others: [guest], roomId } = await room('uno', 1);
  host.send('add_bot');
  host.send('set_option', { key: 'difficulty', value: 'easy' });
  await guest.next('room_update', (m) => m.options && m.options.difficulty === 'easy');

  let p = Promise.all([host.next('game_changed'), guest.next('game_changed')]);
  host.send('change_game', { game: 'doudizhu' });
  let [h, g] = await p;
  assert.equal(h.roomId, roomId);
  assert.equal(h.game, 'doudizhu');
  assert.equal(h.maxPlayers, 3);
  assert.deepEqual(g.options, {});
  assert.equal(g.playerIndex, 1);
  assert.deepEqual(g.players.map((x) => x.isBot), [false, false, true]);

  // a two-player game has no room for the bot
  p = guest.next('game_changed');
  host.send('change_game', { game: 'gomoku' });
  g = await p;
  assert.deepEqual(g.players.map((x) => x.isBot), [false, false]);

  // the new game really starts
  p = guest.next('room_update', (m) => m.players[1].ready);
  guest.send('player_ready');
  await p;
  p = guest.next('game_started');
  host.send('start_game');
  assert.equal((await p).state.board.length, 15);

  // and the host may change again in the middle of it
  p = guest.next('game_changed');
  host.send('change_game', { game: 'uno' });
  assert.equal((await p).phase, 'lobby');
  host.ws.close(); guest.ws.close();
});

// Its physics run in each player's browser, so a server bot would sit there, never overflow and always win
test('changing to suikabattle, which has no bots, drops them and takes no new ones', async () => {
  const { host, others: [guest] } = await room('uno', 1);
  host.send('add_bot');
  await guest.next('room_update', (m) => m.players.length === 3);
  let p = guest.next('game_changed');
  host.send('change_game', { game: 'suikabattle' });
  assert.deepEqual((await p).players.map((x) => x.isBot), [false, false]);
  p = host.next('error');
  host.send('add_bot');
  assert.ok((await p).message);
  host.ws.close(); guest.ws.close();
});

test('only the host changes the game, and never to one that is too small', async () => {
  const { host, others } = await room('uno', 2);
  let p = others[0].next('error');
  others[0].send('change_game', { game: 'chess' });
  assert.match((await p).message, /房主/);
  p = host.next('error');
  host.send('change_game', { game: 'chess' });
  const e = await p;
  assert.equal(e.code, 'too_many_for_game');
  assert.match(e.message, /2/);
  p = host.next('error');
  host.send('change_game', { game: '__proto__' });
  await p;
  host.ws.close(); others.forEach((o) => o.ws.close());
});

test('votes: one each, tapping again takes it back, a new game clears them', async () => {
  const { host, others: [guest] } = await room('uno', 1);
  let p = host.next('votes');
  guest.send('vote_game', { game: 'chess' });
  assert.equal((await p).votes.chess.length, 1);
  p = host.next('votes', (m) => !m.votes.chess);
  guest.send('vote_game', { game: 'gomoku' });
  assert.equal((await p).votes.gomoku.length, 1);
  p = host.next('votes', (m) => Object.keys(m.votes).length === 0);
  guest.send('vote_game', { game: 'gomoku' });
  await p;
  host.ws.close(); guest.ws.close();
});

test('the score sheet counts wins across games and survives a reconnect', async () => {
  const { host, others: [guest], roomId } = await room('tictactoe', 1);
  const token = guest.log.find((m) => m.resumeToken).resumeToken;
  let p = guest.next('room_update', (m) => m.players[1].ready);
  guest.send('player_ready');
  await p;
  p = guest.next('game_started');
  host.send('start_game');
  await p;
  const play = async (who, index) => {
    const q = host.next('game_state');
    who.send('game_move', { cell: index });
    await q;
  };
  const first = guest.log.find((m) => m.type === 'game_started').state.currentPlayer;
  const [a, b] = first === 0 ? [host, guest] : [guest, host];
  await play(a, 0); await play(b, 3); await play(a, 1); await play(b, 4);
  p = host.next('night_update');
  a.send('game_move', { cell: 2 });
  const sheet = (await p).night;
  assert.equal(sheet.games, 1);
  assert.deepEqual(sheet.rows.map((r) => [r.wins, r.played]), [[1, 1], [0, 1]]);
  assert.equal(sheet.log[0].game, 'tictactoe');

  p = guest.next('game_changed');
  host.send('change_game', { game: 'chess' });
  assert.equal((await p).night.games, 1);

  guest.ws.close();
  const back = client();
  await back.open();
  p = back.next('room_joined');
  back.send('join_room', { roomId, resumeToken: token });
  const joined = await p;
  assert.equal(joined.night.rows.filter((r) => r.index >= 0).length, 2);

  p = back.next('night_update');
  host.send('night_reset');
  assert.equal((await p).night, null);
  host.ws.close(); back.ws.close();
});

test('winnerSeats reads every way a game reports its result', () => {
  const w = night.winnerSeats;
  assert.equal(w('chess', { winner: null }, 2), null);
  assert.deepEqual(w('chess', { winner: 1 }, 2), [1]);
  assert.deepEqual(w('chess', { winner: -1 }, 2), []);
  assert.deepEqual(w('oldmaid', { winner: -1, loser: 1 }, 3), [0, 2]);
  assert.deepEqual(w('doudizhu', { winner: -2, landlord: 2 }, 3), [2]);
  assert.deepEqual(w('doudizhu', { winner: -3, landlord: 2 }, 3), [0, 1]);
  assert.deepEqual(w('doudizhu', { winner: 1, winners: [1] }, 3), [1]);
  assert.deepEqual(w('werewolf', { winner: -2, roles: ['wolf', 'seer', 'wolf'] }, 3), [0, 2]);
  assert.deepEqual(w('werewolf', { winner: -3, roles: ['wolf', 'seer', 'wolf'] }, 3), [1]);
  assert.deepEqual(w('undercover', { winner: -3, roles: ['civilian', 'blank', 'undercover'] }, 3), [1, 2]);
  assert.deepEqual(w('sanguo', { winner: -4, winners: [3] }, 5), [3]);
  assert.deepEqual(w('guandan', { winner: -3 }, 4), [1, 3]);
  assert.equal(w('texas', { winner: 0 }, 3), null);
  assert.deepEqual(w('texas', { winner: 0, sessionOver: true }, 3), [0]);
  assert.deepEqual(w('mahjong-sichuan', { winner: null, winners: [2, 0], phase: 'over' }, 4), [2, 0]);
  assert.equal(w('mahjong-sichuan', { winner: null, winners: [2], phase: 'playing' }, 4), null);
  assert.deepEqual(w('reflexparty', { winner: 0, winners: [0, 1] }, 2), []);
});

test('someone who left for good and came back under the same name keeps their row', () => {
  const n = night.createNight();
  const sam = { name: 'Sam' }, bo = { name: 'Bo' };
  night.record(n, 'uno', [0], [{ seat: 0, who: sam }, { seat: 1, who: bo }]);
  const samAgain = { name: 'Sam' };
  night.record(n, 'uno', [0], [{ seat: 0, who: samAgain }, { seat: 1, who: bo }]);
  const v = night.nightView(n, [{ seat: 0, who: samAgain }]);
  assert.deepEqual(v.rows.map((r) => [r.name, r.wins, r.index]), [['Sam', 2, 0], ['Bo', 0, -1]]);
});
