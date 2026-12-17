// Someone who joins a room while a game is running watches it (seat -1: no hidden info, no moves)
// and is seated when the host restarts or returns to the room. Protocol-level, real server.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const PORT = 3195;
const delay = ms => new Promise(r => setTimeout(r, ms));

async function waitUntil(pred, label, timeoutMs = 2000) {
  const end = Date.now() + timeoutMs;
  while (!pred()) {
    if (Date.now() > end) throw new Error('timed out waiting for ' + label);
    await delay(25);
  }
}

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const c = { ws, msgs: [], last: {} };
  ws.on('message', raw => {
    const m = JSON.parse(raw.toString());
    c.msgs.push(m);
    c.last[m.type] = m;
  });
  c.send = o => ws.send(JSON.stringify(o));
  c.open = new Promise(r => ws.on('open', r));
  c.count = type => c.msgs.filter(m => m.type === type).length;
  return c;
}

async function startServer() {
  const srv = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  srv.stderr.on('data', d => { err += d; });
  await new Promise((res, rej) => {
    const t = setInterval(() => {
      const w = new WebSocket(`ws://127.0.0.1:${PORT}`);
      w.on('open', () => { w.close(); clearInterval(t); res(); });
      w.on('error', () => {});
    }, 150);
    setTimeout(() => rej(new Error('server not listening: ' + err.slice(-200))), 8000);
  });
  return srv;
}

// Two humans start a UNO game; returns the clients and room id.
async function startedUno() {
  const host = client();
  await host.open;
  host.send({ type: 'create_room', data: { game: 'uno', lang: 'en' } });
  await delay(150);
  const roomId = (host.last.room_created || {}).roomId;
  assert.ok(roomId, 'room id');
  const guest = client();
  await guest.open;
  guest.send({ type: 'join_room', data: { roomId } });
  await delay(150);
  host.send({ type: 'player_ready' });
  guest.send({ type: 'player_ready' });
  await delay(100);
  host.send({ type: 'start_game' });
  await delay(200);
  assert.ok(host.last.game_started, 'game should start');
  return { host, guest, roomId };
}

test('a mid-game joiner watches: seat -1, no hidden hands, moves refused, nudge reaches players', async () => {
  const srv = await startServer();
  try {
    const { host, guest, roomId } = await startedUno();
    const late = client();
    await late.open;
    late.send({ type: 'join_room', data: { roomId } });
    await delay(200);

    const joined = late.last.room_joined;
    assert.ok(joined, 'late joiner gets room_joined');
    assert.equal(joined.spectator, true);
    assert.equal(joined.playerIndex, -1);
    assert.equal(joined.phase, 'playing');
    assert.equal(joined.players.length, 2, 'spectator is not in the seated players list');
    assert.equal(joined.spectators.length, 1);
    const hands = joined.state && joined.state.hands;
    assert.ok(Array.isArray(hands) && hands.length === 2, 'the game has two seats');
    for (const h of hands) {
      assert.ok(!Array.isArray(h) || h.every(c => !c || c.hidden || c.color === undefined),
        'spectator must not see real cards: ' + JSON.stringify(h).slice(0, 80));
    }

    // players hear about the spectator but their seat list does not change
    const pj = host.last.player_joined;
    assert.ok(pj && pj.spectators.length === 1 && pj.players.length === 2);

    late.send({ type: 'game_move', data: { draw: true } });
    await delay(150);
    assert.ok(late.msgs.some(m => m.type === 'error' && m.code === 'spectator_wait'), 'spectator move refused');

    late.send({ type: 'spectator_nudge' });
    late.send({ type: 'spectator_nudge' }); // inside the 30 s cooldown: dropped
    await delay(150);
    assert.equal(host.count('spectator_nudge'), 1);
    assert.equal(guest.count('spectator_nudge'), 1);
    assert.equal(late.count('spectator_nudge'), 0);

    // game_state broadcasts keep the spectator at seat -1 with no turn cue
    const gs = late.msgs.filter(m => m.type === 'game_state' || m.type === 'game_started');
    for (const m of gs) { assert.equal(m.spectator, true); assert.equal(m.yourTurn, false); }

    // host restarts: the spectator is seated as the third player
    host.send({ type: 'game_restart' });
    await delay(250);
    const piu = late.msgs.filter(m => m.type === 'player_index_updated').pop();
    assert.ok(piu && piu.spectator === false && piu.playerIndex === 2, 'seated at index 2: ' + JSON.stringify(piu));
    const next = late.last.game_state;
    assert.equal(next.spectator, false);
    assert.equal(next.players.length, 3);
    assert.equal(next.spectators.length, 0);
    assert.equal(next.state.hands.length, 3, 'new game has three seats');
    assert.ok(Array.isArray(next.state.hands[2]) && next.state.hands[2].length > 0 && next.state.hands[2][0].color !== undefined,
      'the new player sees their own hand');
  } finally {
    srv.kill();
  }
});

test('return_to_room seats spectators in the waiting room', async () => {
  const srv = await startServer();
  try {
    const { host, roomId } = await startedUno();
    const late = client();
    await late.open;
    late.send({ type: 'join_room', data: { roomId } });
    await delay(200);
    assert.equal(late.last.room_joined.spectator, true);

    host.send({ type: 'return_to_room' });
    await delay(200);
    const piu = late.last.player_index_updated;
    assert.ok(piu && piu.spectator === false && piu.playerIndex === 2);
    const ru = host.last.room_update;
    assert.equal(ru.phase, 'lobby');
    assert.equal(ru.players.length, 3, 'the former spectator is listed as a player');
  } finally {
    srv.kill();
  }
});

test('host Start: no need to tap Ready yourself; nudge reaches only players who are not ready', async () => {
  const srv = await startServer();
  try {
    const host = client();
    await host.open;
    host.send({ type: 'create_room', data: { game: 'uno', lang: 'en' } });
    await delay(150);
    const roomId = host.last.room_created.roomId;
    const a = client(); await a.open;
    const b = client(); await b.open;
    a.send({ type: 'join_room', data: { roomId } });
    b.send({ type: 'join_room', data: { roomId } });
    await delay(150);
    a.send({ type: 'player_ready' });
    await delay(100);

    host.send({ type: 'start_game' });
    await delay(150);
    assert.ok(!host.last.game_started, 'b is not ready: no start');
    assert.ok(host.msgs.some(m => m.type === 'error'), 'host told why');

    host.send({ type: 'ready_nudge' });
    host.send({ type: 'ready_nudge' }); // cooldown
    a.send({ type: 'ready_nudge' });    // not the host: ignored
    await delay(150);
    assert.equal(b.count('ready_nudge'), 1);
    assert.equal(a.count('ready_nudge'), 0, 'already ready');
    assert.equal(host.count('ready_nudge'), 0);

    b.send({ type: 'player_ready' });
    await delay(100);
    host.send({ type: 'start_game' }); // host never tapped Ready
    await delay(200);
    assert.ok(host.last.game_started, 'starts once everyone else is ready');
  } finally {
    srv.kill();
  }
});

test('spectator socket closing sends spectators_update, not player_left', async () => {
  const srv = await startServer();
  try {
    const { host, guest, roomId } = await startedUno();
    const late = client();
    await late.open;
    late.send({ type: 'join_room', data: { roomId } });
    await delay(200);
    assert.equal(late.last.room_joined.spectator, true);

    const hostLeftBefore = host.count('player_left');
    const guestLeftBefore = guest.count('player_left');
    const hostSpecBefore = host.count('spectators_update');
    const guestSpecBefore = guest.count('spectators_update');

    late.ws.close();
    await delay(200);

    assert.equal(host.count('player_left'), hostLeftBefore, 'host must not receive player_left');
    assert.equal(guest.count('player_left'), guestLeftBefore, 'guest must not receive player_left');
    assert.ok(host.count('spectators_update') > hostSpecBefore, 'host receives spectators_update');
    assert.ok(guest.count('spectators_update') > guestSpecBefore, 'guest receives spectators_update');
  } finally {
    srv.kill();
  }
});

test('when host leaves while a seated player and spectator remain, the seated player becomes host', async () => {
  const srv = await startServer();
  try {
    const { host, guest, roomId } = await startedUno();
    const hostToken = host.last.room_created.resumeToken;
    const guestToken = guest.last.room_joined.resumeToken;
    assert.ok(hostToken && guestToken);

    const late = client();
    await late.open;
    late.send({ type: 'join_room', data: { roomId } });
    await delay(200);
    assert.equal(late.last.room_joined.spectator, true);

    // Reconnect guest so guest moves after the spectator in room.players insertion order.
    guest.ws.close();
    await delay(100);
    const guest2 = client();
    await guest2.open;
    guest2.send({ type: 'join_room', data: { roomId, resumeToken: guestToken } });
    await delay(200);
    assert.equal(guest2.last.room_joined.playerIndex, 1);

    host.send({ type: 'leave_room' });
    await delay(100);
    host.send({ type: 'release_seat', data: { roomId, resumeToken: hostToken } });
    await delay(200);

    assert.ok(guest2.last.host_changed, 'host_changed broadcast sent');
    assert.equal(guest2.last.host_changed.hostIndex, 1, 'seated player becomes host, not spectator');
    const leftMsg = guest2.last.seat_taken_over; // a bot plays the host's seat on
    assert.ok(leftMsg && leftMsg.players.find(p => p.index === 1 && p.isHost), 'players list marks seat 1 as host');
  } finally {
    srv.kill();
  }
});

test('a spectator joining battleship mid-game gets a non-null state with no ship positions', async () => {
  const srv = await startServer();
  try {
    const host = client();
    await host.open;
    host.send({ type: 'create_room', data: { game: 'battleship', lang: 'en' } });
    await waitUntil(() => host.last.room_created, 'battleship room_created');
    const roomId = host.last.room_created.roomId;

    const guest = client();
    await guest.open;
    guest.send({ type: 'join_room', data: { roomId } });
    await waitUntil(() => guest.last.room_joined, 'battleship guest room_joined');
    const guestToken = guest.last.room_joined.resumeToken;

    guest.send({ type: 'player_ready' });
    await waitUntil(() => host.last.room_update && host.last.room_update.players.some(p => p.index === 1 && p.ready), 'guest ready');
    host.send({ type: 'start_game' });
    await waitUntil(() => host.last.game_started, 'battleship started');

    const sizes = [5, 4, 3, 3, 2];
    for (let i = 0; i < sizes.length; i++) {
      host.send({ type: 'game_move', data: { r: i, c: 0, orientation: 'h', size: sizes[i] } });
      guest.send({ type: 'game_move', data: { r: i, c: 0, orientation: 'h', size: sizes[i] } });
    }
    await waitUntil(() => host.last.game_state && host.last.game_state.state && host.last.game_state.state.phase === 'shooting',
      'battleship shooting phase');

    host.send({ type: 'game_move', data: { r: 0, c: 0 } });
    await waitUntil(() => guest.last.game_state && guest.last.game_state.state && guest.last.game_state.state.currentPlayer === 1,
      'battleship seat 1 turn');
    guest.send({ type: 'game_move', data: { r: 9, c: 9 } });
    await waitUntil(() => host.last.game_state && host.last.game_state.state && host.last.game_state.state.currentPlayer === 0,
      'battleship seat 0 turn');

    guest.send({ type: 'leave_room' });
    await waitUntil(() => guest.last.left_room, 'guest left_room');
    guest.send({ type: 'release_seat', data: { roomId, resumeToken: guestToken } });
    await waitUntil(() => host.last.seat_taken_over, 'a bot takes the seat over');

    const spec = client();
    await spec.open;
    spec.send({ type: 'join_room', data: { roomId } });
    await waitUntil(() => spec.last.room_joined, 'spectator room_joined');

    const joined = spec.last.room_joined;
    assert.ok(joined, 'spectator joined');
    assert.equal(joined.spectator, true);
    assert.equal(joined.playerIndex, -1);
    assert.ok(joined.state, 'battleship spectator receives non-null state');
    assert.equal(joined.state.phase, 'shooting');
    assert.deepEqual(joined.state.myShips, []);
    assert.equal(joined.state.enemyShips, null);
    for (const board of [joined.state.myBoard, joined.state.enemyBoard]) {
      assert.equal(board.length, 10);
      for (const row of board) {
        for (const cell of row) {
          assert.ok(!cell.hasShip, 'unsunk ship position must not be exposed');
          assert.equal(cell.shipType, null, 'unsunk shipType must not be exposed');
        }
      }
    }
    assert.equal(joined.state.enemyBoard[0][0].shot, 'hit');
    assert.equal(joined.state.myBoard[9][9].shot, 'miss');
  } finally {
    srv.kill();
  }
});

test('twentyfour next_round refuses spectators; texas/mahjong game_restart seats spectators with hands', async () => {
  const srv = await startServer();
  try {
    // twentyfour: spectator cannot trigger next_round
    const h24 = client(); await h24.open;
    h24.send({ type: 'create_room', data: { game: 'twentyfour', lang: 'en' } });
    await waitUntil(() => h24.last.room_created, 'twentyfour room_created');
    const r24 = h24.last.room_created.roomId;
    const g24 = client(); await g24.open;
    g24.send({ type: 'join_room', data: { roomId: r24 } });
    await waitUntil(() => g24.last.room_joined, 'twentyfour guest room_joined');
    g24.send({ type: 'player_ready' });
    await waitUntil(() => h24.last.room_update && h24.last.room_update.players.some(p => p.index === 1 && p.ready), 'twentyfour guest ready');
    h24.send({ type: 'start_game' });
    await waitUntil(() => h24.last.game_started, 'twentyfour started');
    const s24 = client(); await s24.open;
    s24.send({ type: 'join_room', data: { roomId: r24 } });
    await waitUntil(() => s24.last.room_joined, 'twentyfour spectator joined');
    s24.send({ type: 'next_round' });
    await waitUntil(() => s24.msgs.some(m => m.type === 'error' && m.code === 'spectator_wait'),
      'twentyfour next_round refused for spectator');

    // texas: seated spectator gets a valid seat and 2-card hand on continue/restart
    const htx = client(); await htx.open;
    htx.send({ type: 'create_room', data: { game: 'texas', lang: 'en' } });
    await waitUntil(() => htx.last.room_created, 'texas room_created');
    const rtx = htx.last.room_created.roomId;
    const gtx = client(); await gtx.open;
    gtx.send({ type: 'join_room', data: { roomId: rtx } });
    await waitUntil(() => gtx.last.room_joined, 'texas guest room_joined');
    gtx.send({ type: 'player_ready' });
    await waitUntil(() => htx.last.room_update && htx.last.room_update.players.some(p => p.index === 1 && p.ready), 'texas guest ready');
    htx.send({ type: 'start_game' });
    await waitUntil(() => htx.last.game_started, 'texas started');
    const firstActor = htx.last.game_started.state.currentPlayer;
    [htx, gtx][firstActor].send({ type: 'game_move', data: { action: 'fold' } });
    await waitUntil(() => htx.last.game_state && htx.last.game_state.state && htx.last.game_state.state.winner != null,
      'texas hand ended');
    const stx = client(); await stx.open;
    stx.send({ type: 'join_room', data: { roomId: rtx } });
    await waitUntil(() => stx.last.room_joined, 'texas spectator joined');
    htx.send({ type: 'game_restart' });
    await waitUntil(() => stx.last.game_state && stx.last.game_state.spectator === false, 'texas spectator seated');
    const txNext = stx.last.game_state;
    assert.equal(txNext.spectator, false);
    assert.equal(txNext.players.length, 3);
    assert.equal(txNext.state.opponentHoleCounts.length, 3);
    assert.equal(txNext.state.out[2], false);
    assert.equal(txNext.state.chips[2] + txNext.state.bets[2], 1000, 'fresh 1000-chip stack (blind already posted)');
    assert.equal(txNext.state.holeCards.length, 2, 'newly seated texas spectator gets 2 hole cards');

    // mahjong-sichuan: seated spectator gets a valid seat, hand, and aligned cumulativeScore
    const hmj = client(); await hmj.open;
    hmj.send({ type: 'create_room', data: { game: 'mahjong-sichuan', lang: 'en' } });
    await waitUntil(() => hmj.last.room_created, 'mahjong room_created');
    const rmj = hmj.last.room_created.roomId;
    const gmj = client(); await gmj.open;
    gmj.send({ type: 'join_room', data: { roomId: rmj } });
    await waitUntil(() => gmj.last.room_joined, 'mahjong guest room_joined');
    gmj.send({ type: 'player_ready' });
    await waitUntil(() => hmj.last.room_update && hmj.last.room_update.players.some(p => p.index === 1 && p.ready), 'mahjong guest ready');
    hmj.send({ type: 'start_game' });
    await waitUntil(() => hmj.last.game_started, 'mahjong started');
    const smj = client(); await smj.open;
    smj.send({ type: 'join_room', data: { roomId: rmj } });
    await waitUntil(() => smj.last.room_joined, 'mahjong spectator joined');
    hmj.send({ type: 'game_restart' });
    await waitUntil(() => smj.last.game_state && smj.last.game_state.spectator === false, 'mahjong spectator seated');
    const mjNext = smj.last.game_state;
    assert.equal(mjNext.spectator, false);
    assert.equal(mjNext.players.length, 3);
    assert.equal(mjNext.state.hands.length, 3);
    assert.ok(mjNext.state.hands[2].length >= 13 && mjNext.state.hands[2][0].k, 'newly seated mahjong spectator gets tiles');
    assert.equal(mjNext.state.cumulativeScore.length, 3);
  } finally {
    srv.kill();
  }
});
