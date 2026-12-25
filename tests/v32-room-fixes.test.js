'use strict';
// Room bugs found while auditing v3.1/v3.2: the night's score sheet when people leave, changing to a game
// without bots, whose turn it is after a reconnect, a spectator left as host, votes of people who are gone.
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const fs = require('node:fs');
const vm = require('node:vm');
const nightLib = require('../games/lib/night');
const { toBotState } = require('../bots/lib/bot-state');

const ROOT = path.join(__dirname, '..');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

let port = 0;
let srv;
const socks = new Set();

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.once('error', reject);
    ws.once('open', () => {
      socks.add(ws);
      const c = { ws, msgs: [], players: [], state: null, seat: null };
      ws.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        c.msgs.push(m);
        if (m.players) c.players = m.players;
        if (m.state) c.state = m.state;
        if (m.roomId) c.roomId = m.roomId;
        if (m.resumeToken) c.token = m.resumeToken;
        if (typeof m.playerIndex === 'number') c.seat = m.playerIndex;
      });
      c.send = (type, data) => ws.send(JSON.stringify({ type, data }));
      c.saw = (type) => c.msgs.filter((m) => m.type === type);
      c.last = (type) => {
        const hits = c.saw(type);
        return hits.length ? hits[hits.length - 1] : null;
      };
      c.drop = () => new Promise((r) => { ws.once('close', r); ws.terminate(); });
      c.until = async (pred, what, ms = 5000) => {
        for (const end = Date.now() + ms; Date.now() < end; await delay(15)) {
          const hit = typeof pred === 'string' ? c.saw(pred)[0] : pred(c);
          if (hit) return hit;
        }
        throw new Error('timed out: ' + (what || pred));
      };
      resolve(c);
    });
  });
}

async function room(game, humans) {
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
  return all;
}

async function start(all) {
  const host = all[0];
  for (let i = 1; i < all.length; i++) all[i].send('player_ready');
  await host.until((c) => c.players.filter((p) => p.ready).length === all.length - 1, 'guests ready');
  host.send('start_game');
  for (const c of all) await c.until('game_started');
  return all;
}

test.before(async () => {
  port = await freePort();
  srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, PORT: String(port), GAMENEST_GRACE_SCALE: '0.02' },
  });
  for (let i = 0; i < 60; i++) {
    try {
      const probe = await connect();
      probe.ws.close();
      return;
    } catch (e) {
      await delay(100);
    }
  }
  throw new Error('server did not start');
});

test.after(() => {
  for (const s of socks) s.terminate();
  if (srv) srv.kill();
});

test('night: a stand-in in the first game of the evening is written down under the name of its player', () => {
  const night = nightLib.createNight();
  const standInBot = {
    name: 'Sam(电脑)',
    avatar: 'a01',
    standIn: { name: 'Sam', resumeToken: 'tok-sam' },
    nightId: undefined, // nobody has a row before the first game is over (or after night_reset)
  };
  const bo = { name: 'Bo', avatar: 'a02', nightId: null };
  nightLib.record(night, 'tictactoe', [0], [
    { seat: 0, who: standInBot, bot: true },
    { seat: 1, who: bo, bot: false },
  ]);
  assert.deepEqual(night.log[0].winners, ['Sam']);

  const samBack = { name: 'Sam', avatar: 'a01', nightId: null };
  nightLib.record(night, 'tictactoe', [0], [
    { seat: 0, who: samBack, bot: false },
    { seat: 1, who: bo, bot: false },
  ]);
  const view = nightLib.nightView(night, [{ seat: 0, who: samBack }, { seat: 1, who: bo }]);
  assert.deepEqual(view.rows.map((r) => [r.name, r.bot, r.wins, r.played]), [
    ['Sam', false, 2, 2],
    ['Bo', false, 0, 2],
  ]);
});

test('tallyNight: winner with seat >= remaining players is kept after someone leaves a no-bot game', async () => {
  const all = await start(await room('suikabattle', 3));
  const [a, b, c] = all;
  const cSeat = c.seat;
  const cName = c.players.find((p) => p.index === cSeat).name;

  a.send('leave_room');
  await a.until('left_room');
  a.send('release_seat', { roomId: a.roomId, resumeToken: a.token });
  await c.until((x) => x.players.length === 2, 'seat 0 removed');

  b.send('game_move', { type: 'gameover' });
  const upd = await c.until('night_update');
  assert.equal(upd.night.games, 1);
  assert.deepEqual(upd.night.log[0].winners, [cName]);
  const row = upd.night.rows.find((r) => r.index === cSeat);
  assert.ok(row && row.wins === 1, 'remaining winner seat must be credited');
});

test('changing to a game whose bot is for simulations only drops the bots', async () => {
  const [host] = await room('uno', 1);
  host.send('add_bot');
  await host.until((c) => c.players.length === 2, 'bot added');

  for (const target of ['charades', 'turtlesoup', 'suikabattle']) {
    const before = host.saw('game_changed').length;
    host.send('change_game', { game: target });
    await host.until((c) => c.saw('game_changed').length > before && c.last('game_changed').game === target, target);
    assert.equal(host.players.length, 1, target + ' must drop bots');
    assert.equal(host.players.some((p) => p.isBot), false, target + ' must have no bot');

    if (target !== 'suikabattle') {
      const back = host.saw('game_changed').length;
      host.send('change_game', { game: 'uno' });
      await host.until((c) => c.saw('game_changed').length > back && c.last('game_changed').game === 'uno', 'back to uno');
      host.send('add_bot');
      await host.until((c) => c.players.length === 2, 'bot re-added');
    }
  }
});

test('join_room reports yourTurn accurately on reconnect', async () => {
  const [host, guest] = await start(await room('gomoku', 2));
  const cur = host.state.currentPlayer;
  const active = cur === host.seat ? host : guest;
  const waiting = cur === host.seat ? guest : host;
  const roomId = host.roomId;
  const activeTok = active.token;
  const waitingTok = waiting.token;

  await active.drop();
  const activeBack = await connect();
  activeBack.send('join_room', { roomId, resumeToken: activeTok });
  const jActive = await activeBack.until('room_joined');
  assert.equal(jActive.yourTurn, true);

  await waiting.drop();
  const waitingBack = await connect();
  waitingBack.send('join_room', { roomId, resumeToken: waitingTok });
  const jWaiting = await waitingBack.until('room_joined');
  assert.equal(jWaiting.yourTurn, false);
});

test('spectator temporary host hands host role back when a seated player reconnects', async () => {
  const [host, guest] = await start(await room('uno', 2));
  const spec = await connect();
  spec.send('join_room', { roomId: host.roomId });
  const specJoined = await spec.until('room_joined');
  assert.equal(specJoined.spectator, true);

  await guest.drop();
  await spec.until('player_left');

  host.send('leave_room');
  await host.until('left_room');
  host.send('release_seat', { roomId: host.roomId, resumeToken: host.token });
  const tempHost = await spec.until('host_changed');
  assert.notEqual(tempHost.hostIndex, guest.seat);

  const hcBefore = spec.saw('host_changed').length;
  const back = await connect();
  back.send('join_room', { roomId: host.roomId, resumeToken: guest.token });
  const joined = await back.until('room_joined');
  assert.equal(joined.players.find((p) => p.index === guest.seat).isHost, true);
  await spec.until((c) => c.saw('host_changed').length > hcBefore && c.last('host_changed').hostIndex === guest.seat, 'host returned to seated player');
});

test('votes are rebroadcast when a voter renames, is kicked, or leaves', async () => {
  const [host, b, c] = await room('uno', 3);
  const votesOf = (cl) => (cl.last('votes') || {}).votes || {};

  b.send('set_name', { name: 'Bob' });
  await host.until((x) => x.players.some((p) => p.name === 'Bob'), 'Bob renamed');
  b.send('vote_game', { game: 'chess' });
  await host.until((x) => (votesOf(x).chess || [])[0] === 'Bob', 'Bob voted');

  let vCount = host.saw('votes').length;
  b.send('set_name', { name: 'Bob2' });
  await host.until((x) => x.saw('votes').length > vCount && (votesOf(x).chess || [])[0] === 'Bob2', 'vote updated on rename');

  vCount = host.saw('votes').length;
  host.send('kick_player', { playerIndex: b.seat });
  await host.until((x) => x.saw('votes').length > vCount && !votesOf(x).chess, 'vote cleared on kick');

  c.send('set_name', { name: 'Cam' });
  await host.until((x) => x.players.some((p) => p.name === 'Cam'), 'Cam renamed');
  c.send('vote_game', { game: 'gomoku' });
  await host.until((x) => (votesOf(x).gomoku || [])[0] === 'Cam', 'Cam voted');

  vCount = host.saw('votes').length;
  c.send('leave_room');
  await c.until('left_room');
  c.send('release_seat', { roomId: host.roomId, resumeToken: c.token });
  await host.until((x) => x.saw('votes').length > vCount && !votesOf(x).gomoku, 'vote cleared on leave');
});

test('someone kicked while their page was asleep is told so when it wakes up', async () => {
  const [host, guest] = await room('uno', 2);
  await guest.drop();
  await host.until((c) => c.players.some((p) => p.connected === false), 'guest offline');
  host.send('kick_player', { playerIndex: guest.seat });
  await host.until((c) => c.players.length === 1, 'guest gone');
  const back = await connect();
  back.send('join_room', { roomId: host.roomId, resumeToken: guest.token });
  await back.until('kicked');
  assert.equal(back.saw('room_joined').length, 0);
  // with the room code they are welcome
  back.send('join_room', { roomId: host.roomId });
  await back.until('room_joined');
});

test('a finished mahjong hand is nobody\'s turn, although it has no single winner', async (t) => {
  const p = await freePort();
  const fast = spawn(process.execPath, ['-r', './scripts/sim-full-games.js', 'server.js'], {
    cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: String(p), SIM_FULL_CHILD: '1', SIM_SPEED: '40', SIM_SEED: '3' },
  });
  const old = port;
  port = p;
  t.after(() => { port = old; fast.kill(); });
  let up = null;
  for (let i = 0; i < 60 && !up; i++) up = await connect().catch(() => delay(100));
  const all = await room('mahjong-sichuan', 4);
  const { createBot } = require('../bots/mahjong-sichuan');
  let over = null;
  for (const c of all) {
    const bot = createBot(c.seat);
    c.ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (!m.state) return;
      if (m.state.phase === 'over') { over = over || m.state; return; }
      if (m.yourTurn) c.send('game_move', bot.getMove(toBotState('mahjong-sichuan', m.state, c.seat)));
    });
  }
  await start(all);
  await all[0].until(() => over, 'the hand is over', 40000);
  for (const c of all) await c.until((x) => x.last('game_state').state.phase === 'over', 'everybody saw it');
  assert.equal(over.winner, null, 'the case this test is about');
  assert.deepEqual(all.map((c) => c.last('game_state').yourTurn), [false, false, false, false]);
  const res = await fetch(`http://127.0.0.1:${p}/api/seat-status`, { headers: { 'x-seat-token': all[0].token } });
  assert.equal((await res.json()).phase, 'over');
});

test('games night: the button names the game the server will really go to', () => {
  const w = { window: { escapeHtml: String } };
  vm.createContext(w);
  for (const f of ['game-catalog.js', 'ui/night-plan.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js', f), 'utf8'), w);
  const { next } = w.window.NightPlan;
  const plan = { steps: ['uno', 'chess', 'oldmaid'].map((game) => ({ game, winners: null, skipped: false })), at: 0, over: false };
  assert.equal(next(plan, 2).id, 'chess');
  assert.equal(next(plan, 3).id, 'oldmaid', 'a third person came: chess is skipped');
  assert.equal(next({ ...plan, steps: plan.steps.slice(0, 2) }, 3), null);
  assert.equal(next({ ...plan, at: 2 }, 2), null);
});
