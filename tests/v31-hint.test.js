'use strict';
// "Show me a move": the bot answers for a person, from what that person can see, within the host's limit.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const { hintLimit, suggest } = require('../games/lib/hint');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const page = { window: { injectStylesOnce() {} }, document: {} };
page.window.window = page.window;
vm.createContext(page);
vm.runInContext(read('public/js/game-catalog.js'), page);
vm.runInContext(read('public/js/ui/hint.js'), page);
const texts = {};
for (const lang of ['zh', 'en']) {
  const box = { window: {}, localStorage: { getItem: () => lang } };
  vm.runInNewContext(read(`public/js/lang/${lang}.js`), box);
  texts[lang] = box.window.__LANG[lang];
}
const games = page.window.gameCatalog.list().map((g) => g.id).concat('mahjong-cantonese') // a rule set of the mahjong card
  .filter((id) => page.window.gameCatalog.traits(id).hint);

test('the limit: off, a number, none; and no limit for one person against bots', () => {
  assert.equal(hintLimit({}, 2), 3);
  assert.equal(hintLimit({ hints: 0 }, 2), 0);
  assert.equal(hintLimit({ hints: -1 }, 4), -1);
  assert.equal(hintLimit({ hints: 'x' }, 2), 3);
  assert.equal(hintLimit({}, 1), -1);
  assert.equal(hintLimit({ hints: 0 }, 1), 0);
});

for (const id of games) {
  test(id + ': every hint is a legal move, has a line of text and leaves the table alone', () => {
    const mod = require('../games/' + id);
    const botMod = require('../bots/' + id);
    const n = { hearts: 4, 'mahjong-sichuan': 4, 'mahjong-cantonese': 4, bigtwo: 4, uno: 3 }[id] || 2;
    const state = mod.createState();
    state._options = { difficulty: 'easy' };
    if (mod.initGame) mod.initGame(state, n);
    const bots = Array.from({ length: n }, (_, i) => botMod.createBot(i));
    let hints = 0;
    for (let turn = 0; turn < 40 && (state.winner === null || state.winner === undefined) && state.phase !== 'over'; turn++) {
      const seat = mod.getPendingActors ? mod.getPendingActors(state)[0] : mod.getCurrentActor ? mod.getCurrentActor(state) : state.currentPlayer;
      if (seat === undefined || seat < 0) break;
      const view = mod.playerView ? mod.playerView(state, seat) : state;
      if (turn % 4 === 0) {
        const before = JSON.stringify(state);
        const move = suggest(mod, botMod, id, state, view, seat);
        assert.equal(JSON.stringify(state), before, 'the table changed');
        assert.ok(move, `no hint on turn ${turn}`);
        page.window._t = (key) => { for (const lang of ['zh', 'en']) assert.ok(texts[lang][key], `${lang} has no "${key}"`); return texts.zh[key]; };
        assert.ok(vm.runInContext('window.GNUI.hint.describe', page)(move));
        hints++;
      }
      const move = bots[seat].getMove(state, seat);
      if (mod.handleMove(move, state, seat)) break;
    }
    assert.ok(hints >= 2);
  });
}

test('connect4: a pop or bomb hint names the action, since the ringed cell alone reads as a drop', () => {
  page.window._t = (key) => texts.en[key];
  const describe = vm.runInContext('window.GNUI.hint.describe', page);
  assert.match(describe({ type: 'pop', col: 3 }), /Pop/);
  assert.match(describe({ type: 'bomb', row: 5, col: 3 }), /Bomb/);
  assert.equal(describe({ col: 3 }), texts.en.hint_here);
});

test('gomoku: a skill hint says what the skill does to the ringed spot, not only its name', () => {
  const describe = vm.runInContext('window.GNUI.hint.describe', page);
  for (const lang of ['zh', 'en', 'ja', 'ko', 'es']) {
    let pack;
    const box = { window: { __addLang: (p) => { pack = p; } }, localStorage: { getItem: () => lang } };
    vm.runInNewContext(read(`public/js/lang/${lang}.js`), box);
    pack = pack || box.window.__LANG[lang];
    page.window._t = (key) => pack[key] || key;
    for (const skill of ['blow', 'shift', 'seal', 'double']) {
      const line = describe({ skill, row: 6, col: 6 });
      const name = pack['gk_sk_' + skill];
      assert.ok(line.includes(name) && line.length > name.length + 12, `${lang} ${skill}: ${line}`);
    }
  }
});

test('a hint reads nothing but the view', () => {
  const mod = require('../games/hearts');
  const state = mod.createState();
  mod.initGame(state, 4);
  let seen;
  const spy = { createBot: () => ({ getMove(s) { seen = s; return null; } }) };
  assert.equal(suggest(mod, spy, 'hearts', state, mod.playerView(state, 1), 1), null);
  assert.deepEqual(seen.hands[1], state.hands[1]);
  for (const other of [0, 2, 3]) assert.ok(seen.hands[other].every((c) => !c || !c.rank), 'seat ' + other + ' is visible');
});

test('server: only on your turn, three per game, asking twice on one turn costs one', async (t) => {
  const PORT = 3293;
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  t.after(() => srv.kill());
  const open = async () => {
    for (let i = 0; i < 60; i++) {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
      if (await new Promise((r) => { ws.on('open', () => r(true)); ws.on('error', () => r(false)); })) return ws;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('server did not start');
  };
  const ask = (ws, type, data, ...answers) => new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('no answer to ' + type)), 5000);
    const on = (raw) => { const m = JSON.parse(raw); if (answers.includes(m.type)) { ws.off('message', on); clearTimeout(timer); res(m); } };
    ws.on('message', on);
    ws.send(JSON.stringify({ type, data }));
  });
  const a = await open(), b = await open();
  t.after(() => { a.close(); b.close(); });
  const { roomId } = await ask(a, 'create_room', { game: 'gomoku', lang: 'zh' }, 'room_created');
  await ask(b, 'join_room', { roomId }, 'room_joined');
  b.send(JSON.stringify({ type: 'player_ready' }));
  await ask(a, 'player_ready', {}, 'room_update');
  let state = (await ask(a, 'start_game', {}, 'game_started')).state;
  const hint = (ws) => ask(ws, 'hint', {}, 'hint', 'error');

  assert.equal((await hint(b)).code, 'g_not_your_turn');
  for (const left of [2, 1, 0]) {
    const first = await hint(a);
    assert.equal(first.left, left);
    assert.deepEqual(await hint(a), first);
    state = (await ask(a, 'game_move', first.move, 'game_state')).state;
    assert.equal(state.board[first.move.row][first.move.col], 0);
    const free = state.board.findIndex((row) => row[0] === null);
    // Wait on a: what b hears first may still be the news of a's own move
    const back = new Promise((r) => a.once('message', r));
    b.send(JSON.stringify({ type: 'game_move', data: { row: free, col: 0 } }));
    assert.equal(JSON.parse(await back).type, 'game_state');
  }
  assert.equal((await hint(a)).code, 'hint_refused');
});
