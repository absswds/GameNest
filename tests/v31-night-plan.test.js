// A games night: the host's list of games is played one after the other, and the evening has a champion.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const night = require('../games/lib/night');
const planLib = require('../games/lib/night-plan');

const PORT = 3401;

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

async function playTicTacToe(host, guest, hostWins) {
  let p = host.next('room_update', (m) => m.players[1].ready);
  guest.send('player_ready');
  await p;
  p = guest.next('game_started');
  host.send('start_game');
  const first = (await p).state.currentPlayer;
  const [a, b] = first === 0 ? [host, guest] : [guest, host];
  const winner = hostWins ? host : guest;
  const cells = winner === a ? [0, 3, 1, 4, 2] : [0, 3, 1, 4, 8, 5];
  const done = host.next('night_update');
  for (let i = 0; i < cells.length; i++) {
    const q = host.next('game_state');
    (i % 2 ? b : a).send('game_move', { cell: cells[i] });
    await q;
  }
  return done;
}

test('a night is played in order and ends with a champion', async () => {
  const { host, others: [guest] } = await room('uno', 1);
  let p = guest.next('game_changed');
  host.send('plan_night', { games: ['tictactoe', 'chess', 'tictactoe'] });
  let m = await p;
  assert.equal(m.game, 'tictactoe');
  assert.deepEqual(m.plan.steps.map((s) => s.game), ['tictactoe', 'chess', 'tictactoe']);

  m = await playTicTacToe(host, guest, true);
  assert.equal(m.plan.at, 0);
  assert.equal(m.plan.steps[0].winners.length, 1);
  assert.equal(m.plan.over, false);

  // a double tap moves on once
  p = guest.next('game_changed');
  host.send('plan_next', { at: 0 });
  host.send('plan_next', { at: 0 });
  m = await p;
  assert.equal(m.game, 'chess');
  assert.equal(m.plan.at, 1);

  // skipping an unfinished game leaves it without winners
  p = guest.next('game_changed');
  host.send('plan_next', { at: 1 });
  m = await p;
  assert.equal(m.plan.at, 2);
  assert.equal(m.plan.steps[1].winners, null);

  m = await playTicTacToe(host, guest, true);
  assert.equal(m.plan.over, true);
  assert.equal(m.plan.champions.length, 1);
  assert.equal(m.plan.champions[0].wins, 2);

  // calling it off keeps the scores
  p = guest.next('night_update', (x) => x.plan === null);
  host.send('plan_stop');
  m = await p;
  assert.equal(m.plan, null);
  assert.equal(m.night.games, 2);
  host.ws.close(); guest.ws.close();
});

test('only the host plans, with real games everybody fits in', async () => {
  const { host, others } = await room('uno', 2);
  let p = others[0].next('error');
  others[0].send('plan_night', { games: ['uno'] });
  assert.match((await p).message, /房主/);
  for (const games of [[], 'uno', ['__proto__'], [['uno']], Array(11).fill('uno'), ['uno', 'chess']]) {
    p = host.next('error');
    host.send('plan_night', { games });
    await p;
  }
  // picking the planned game by hand counts as moving on; someone who joins late sees the plan
  p = others[0].next('game_changed');
  host.send('plan_night', { games: ['uno', 'monopoly', 'oldmaid'] });
  await p;
  p = others[0].next('game_changed');
  host.send('change_game', { game: 'monopoly' });
  assert.equal((await p).plan.at, 1);
  const late = client();
  await late.open();
  p = late.next('room_joined');
  late.send('join_room', { roomId: host.log.find((m) => m.roomId).roomId });
  assert.equal((await p).plan.at, 1);
  host.ws.close(); late.ws.close(); others.forEach((o) => o.ws.close());
});

test('games that got too small are skipped, and only people can be champion', () => {
  const n = night.createNight();
  const plan = planLib.createPlan(['uno', 'chess', 'oldmaid', 'chess']);
  const sam = { name: 'Sam' }, bo = { name: 'Bo' }, bot = { name: 'Bot' };
  const seats = [{ seat: 0, who: sam }, { seat: 1, who: bo }, { seat: 2, who: bot, bot: true }];
  const play = (game, winners) => { night.record(n, game, winners, seats); planLib.finishStep(plan, game, n.log[0].winners, n); };
  play('gomoku', [2]); // on the side
  assert.equal(plan.steps[0].winners, null);
  play('uno', [2]);
  assert.deepEqual(plan.steps[0].winners, ['Bot']);
  const fits = (g) => g !== 'chess';
  assert.equal(planLib.advance(plan, fits, n), 'oldmaid');
  assert.equal(plan.steps[1].skipped, true);
  play('oldmaid', [0, 1]);
  assert.equal(plan.over, false);
  assert.equal(planLib.advance(plan, fits, n), null);
  assert.equal(plan.over, true);
  assert.deepEqual(plan.champions.map((c) => [c.name, c.wins]), [['Sam', 1], ['Bo', 1]]);

  const nobody = planLib.createPlan(['uno']);
  planLib.advance(nobody, fits, null);
  assert.deepEqual(nobody.champions, []);
});

test('the suggested list fits the people and the time', () => {
  const w = { window: {} };
  w.window.escapeHtml = String;
  vm.createContext(w);
  for (const f of ['game-catalog.js', 'ui/night-plan.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js', f), 'utf8'), w);
  const all = w.window.gameCatalog.list(), P = w.window.NightPlan;
  for (const g of all) {
    const mod = require('../games/' + g.id);
    // the card may ask for more people than the module (a solo mode), never for fewer
    assert.ok(P.minPeople(g) >= (mod.minPlayers || 1), g.id + ' says it needs ' + P.minPeople(g));
    assert.ok(P.minutesOf(g) > 0, g.id);
  }
  assert.equal(new Set(P.SETS.map((s) => s.id)).size, P.SETS.length);
  for (const set of P.SETS) {
    assert.ok(set.games.every((id) => all.some((g) => g.id === id)), set.id + ' names a game that is not there');
    const some = [...Array(11).keys()].some((n) => P.sets(all, n + 2, 60).some((x) => x.id === set.id));
    assert.ok(some, set.id + ' fits nobody');
  }
  for (let people = 2; people <= 12; people++) {
    const fit = P.sets(all, people, 60);
    assert.ok(fit.length > 0, 'no ready-made evening for ' + people);
    for (const set of fit) {
      assert.ok(set.games.length <= P.MAX && set.low < set.total && set.high >= set.total, set.id);
      assert.ok(set.games.every((g) => P.minPeople(g) <= people && g.maxPlayers >= people));
      const alts = P.alternatives(all, people, set.games, 0);
      assert.ok(alts.length <= 5 && alts.every((a) => !set.games.includes(a.game) && a.game.maxPlayers >= people && P.minPeople(a.game) <= people));
      assert.equal(new Set(alts.map((a) => a.game.id)).size, alts.length);
    }
    for (const minutes of [30, 60, 90, 120]) {
      for (let k = 0; k < 20; k++) {
        const list = P.suggest(all, people, minutes);
        assert.ok(list.length > 0 && list.length <= P.MAX, people + ' people, ' + minutes + ' min');
        assert.equal(new Set(list.map((g) => g.id)).size, list.length);
        assert.ok(list.every((g) => P.minPeople(g) <= people && g.maxPlayers >= people));
        const sum = list.reduce((t, g) => t + P.minutesOf(g), 0);
        assert.ok(sum <= minutes);
        if (people <= 6) assert.ok(sum >= minutes * 0.6, people + ' people, ' + minutes + ' min: only ' + sum);
      }
    }
  }
});
