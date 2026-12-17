// Shell-level quick emotes & phrases: server whitelist, 1.5 s per-connection rate limit,
// waiting-room and playing broadcasts, spectator emotes, no bot emotes, and client assets.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const WebSocket = require('ws');

const PORT = 3196;
const ROOT = path.join(__dirname, '..');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUntil(pred, label, timeoutMs = 2500) {
  const end = Date.now() + timeoutMs;
  while (!pred()) {
    if (Date.now() > end) throw new Error('timed out waiting for ' + label);
    await delay(25);
  }
}

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const c = { ws, msgs: [], last: {} };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    c.msgs.push(m);
    c.last[m.type] = m;
  });
  c.send = (o) => ws.send(JSON.stringify(o));
  c.open = new Promise((r) => ws.on('open', r));
  c.emotes = () => c.msgs.filter((m) => m.type === 'emote');
  return c;
}

async function startServer() {
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  srv.stderr.on('data', (d) => { err += d; });
  await new Promise((res, rej) => {
    const t = setInterval(() => {
      const w = new WebSocket(`ws://127.0.0.1:${PORT}`);
      w.on('open', () => { w.close(); clearInterval(t); res(); });
      w.on('error', () => {});
    }, 150);
    setTimeout(() => {
      clearInterval(t);
      rej(new Error('server not listening: ' + err.slice(-200)));
    }, 8000);
  });
  return srv;
}

test('emote protocol: whitelist, waiting room, playing, spectator, and rate limit', async (t) => {
  const srv = await startServer();
  const sockets = [];
  t.after(() => {
    for (const s of sockets) {
      try { s.close(); } catch (e) {}
    }
    srv.kill();
  });

  const openClient = async () => {
    const c = client();
    sockets.push(c.ws);
    await c.open;
    return c;
  };

  // Create room and join in waiting room
  const host = await openClient();
  host.send({ type: 'create_room', data: { game: 'uno', lang: 'en' } });
  await waitUntil(() => host.last.room_created, 'room_created');
  const roomId = host.last.room_created.roomId;
  host.send({ type: 'set_name', data: { name: 'Alice' } });

  const guest = await openClient();
  guest.send({ type: 'join_room', data: { roomId, lang: 'en' } });
  await waitUntil(() => guest.last.room_joined, 'guest room_joined');
  guest.send({ type: 'set_name', data: { name: 'Bob' } });
  await delay(100);

  // 1. Waiting room broadcast & invalid-id filtering
  host.send({ type: 'emote', id: 'not_allowed' });
  host.send({ type: 'emote', id: '' });
  host.send({ type: 'emote', id: 123 });
  host.send({ type: 'emote', data: { id: '__proto__' } });
  host.send({ type: 'emote' });
  await delay(120);
  assert.equal(host.emotes().length, 0, 'invalid ids ignored');
  assert.equal(guest.emotes().length, 0, 'invalid ids not broadcast');
  assert.equal(host.msgs.some((m) => m.type === 'error'), false, 'invalid ids ignored silently');

  // Valid emote in waiting room (top-level id)
  host.send({ type: 'emote', id: 'e_laugh' });
  await waitUntil(() => guest.emotes().length === 1, 'guest receives waiting-room emote');
  assert.deepEqual(guest.emotes()[0], {
    type: 'emote',
    seat: 0,
    name: 'Alice',
    id: 'e_laugh',
  });
  assert.deepEqual(host.emotes()[0], guest.emotes()[0]);

  // 2. Per-connection 1.5 s rate limit; other connections unaffected
  host.send({ type: 'emote', id: 'e_clap' });
  host.send({ type: 'emote', id: 'p_nice' });
  guest.send({ type: 'emote', data: { id: 'p_nice' } }); // wrapped shape also accepted
  await waitUntil(() => host.emotes().length === 2, 'guest emote arrives immediately');
  await delay(120);
  assert.equal(guest.emotes().length, 2, 'extra emotes within 1.5 s dropped silently');
  assert.deepEqual(host.emotes()[1], {
    type: 'emote',
    seat: 1,
    name: 'Bob',
    id: 'p_nice',
  });
  assert.equal(host.msgs.some((m) => m.type === 'error'), false, 'rate-limited emotes do not send error');

  // After 1.5 s cooldown expires, host can send again
  await delay(1550);
  host.send({ type: 'emote', id: 'p_thanks' });
  await waitUntil(() => guest.emotes().length === 3, 'host emote after cooldown');
  assert.equal(guest.emotes()[2].id, 'p_thanks');

  // 3. Start game with a bot; bots never send emotes, players & spectators can
  host.send({ type: 'add_bot' });
  await delay(100);
  host.send({ type: 'player_ready' });
  guest.send({ type: 'player_ready' });
  await delay(100);
  host.send({ type: 'start_game' });
  await waitUntil(() => host.last.game_started, 'game_started');

  const countBeforeBotWait = guest.emotes().length;
  await delay(450);
  assert.equal(guest.emotes().length, countBeforeBotWait, 'bots never send emotes');

  const watcher = await openClient();
  watcher.send({ type: 'join_room', data: { roomId, lang: 'en' } });
  await waitUntil(() => watcher.last.room_joined, 'spectator joined');
  assert.equal(watcher.last.room_joined.spectator, true);
  watcher.send({ type: 'set_name', data: { name: 'Watcher' } });
  await delay(100);

  watcher.send({ type: 'emote', id: 'e_clap' });
  await waitUntil(() => host.emotes().length === 4, 'spectator emote reaches players');
  assert.deepEqual(host.emotes()[3], {
    type: 'emote',
    seat: -1,
    name: 'Watcher',
    id: 'e_clap',
  });

  await delay(1550);
  guest.send({ type: 'emote', id: 'p_good_hand' });
  await waitUntil(() => watcher.emotes().length === 2, 'player emote reaches spectator during playing');
  assert.deepEqual(watcher.emotes()[1], {
    type: 'emote',
    seat: 1,
    name: 'Bob',
    id: 'p_good_hand',
  });
});

test('client emote module, lang packs, and server whitelist stay in sync', () => {
  const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const emotesSrc = fs.readFileSync(path.join(ROOT, 'public/js/ui/emotes.js'), 'utf8');
  const roomClientSrc = fs.readFileSync(path.join(ROOT, 'public/js/room-client.js'), 'utf8');
  const gameHtml = fs.readFileSync(path.join(ROOT, 'public/game.html'), 'utf8');

  new vm.Script(emotesSrc, { filename: 'public/js/ui/emotes.js' });
  new vm.Script(roomClientSrc, { filename: 'public/js/room-client.js' });

  const idxEmotes = gameHtml.indexOf('/js/ui/emotes.js');
  const idxRoomClient = gameHtml.indexOf('/js/room-client.js');
  assert.ok(idxEmotes > 0 && idxRoomClient > idxEmotes, 'game.html loads emotes.js before room-client.js');

  const srvMatch = srvSrc.match(/const EMOTE_IDS = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(srvMatch, 'server.js defines EMOTE_IDS');
  const serverIds = srvMatch[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  assert.equal(serverIds.length, 16, 'server whitelist has 8 emojis + 8 phrases');

  const win = { GNUI: {} };
  new vm.Script(emotesSrc).runInNewContext({
    window: win,
    document: {},
    localStorage: { getItem: () => null, setItem() {} },
  });
  assert.deepEqual(Array.from(win.GNUI.EMOTES.ALL_IDS), serverIds, 'client emote ids match server whitelist');
  assert.equal(win.GNUI.EMOTES.EMOJIS.length, 8);
  assert.equal(win.GNUI.EMOTES.PHRASES.length, 8);

  const loadLang = (code) => {
    const w = {};
    const src = fs.readFileSync(path.join(ROOT, 'public/js/lang/' + code + '.js'), 'utf8');
    new vm.Script(src, { filename: 'public/js/lang/' + code + '.js' });
    new Function('window', 'localStorage', src)(w, { getItem: () => null, setItem() {} });
    return w.__LANG[code];
  };
  const zh = loadLang('zh');
  const en = loadLang('en');

  const keys = [
    'emote_btn_label',
    'emote_sheet_title',
    'emote_section_emoji',
    'emote_section_phrase',
    'emote_mute_label',
    'emote_cooldown_hint',
    ...win.GNUI.EMOTES.PHRASES.map((p) => p.key),
  ];
  for (const k of keys) {
    assert.equal(typeof zh[k], 'string', 'zh missing ' + k);
    assert.ok(zh[k].length > 0, 'zh empty ' + k);
    assert.equal(typeof en[k], 'string', 'en missing ' + k);
    assert.ok(en[k].length > 0, 'en empty ' + k);
    assert.equal(en[k].includes("'"), false, 'en ' + k + ' must not contain apostrophes');
  }
});
