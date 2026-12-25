'use strict';
// Every phone with the app runs its own server: the lobby must list and join rooms on the others.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');
const WebSocket = require('ws');
const { neighbours, cleanRooms, createFinder } = require('../lan-peers');

const ROOT = path.join(__dirname, '..');
const MINE = 3441, FRIEND = 3442, DEAD = 3443;

function get(port, url, headers) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: url, headers, agent: false }, (res) => {
      let t = '';
      res.on('data', (d) => { t += d; });
      res.on('end', () => resolve(JSON.parse(t)));
    }).on('error', reject);
  });
}

async function start(port, scan) {
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), GAMENEST_LAN_SCAN: scan }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await get(port, '/api/rooms'); return srv; } catch (e) { await new Promise((r) => setTimeout(r, 100)); }
  }
  srv.kill();
  throw new Error('server did not start');
}

async function client(port) {
  const ws = new WebSocket('ws://127.0.0.1:' + port);
  const msgs = [], waiting = [];
  ws.on('message', (raw) => { msgs.push(JSON.parse(raw)); waiting.forEach((f) => f()); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const wait = (type) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('no ' + type)), 4000);
    const look = () => { const m = msgs.find((x) => x.type === type); if (m) { clearTimeout(t); resolve(m); } };
    waiting.push(look);
    look();
  });
  return { ws, wait, send: (type, data) => ws.send(JSON.stringify({ type, data })) };
}

test('the addresses to ask: this subnet only, 254 at most, never our own', () => {
  const home = neighbours([{ ip: '192.168.1.157', netmask: '255.255.255.0' }, { ip: '192.168.1.159', netmask: '255.255.255.0' }]);
  assert.equal(home.length, 252);
  assert.ok(home.includes('192.168.1.1') && home.includes('192.168.1.254'));
  assert.ok(!home.includes('192.168.1.157') && !home.includes('192.168.1.255') && !home.includes('192.168.1.0'));
  assert.deepEqual(neighbours([{ ip: '172.20.10.2', netmask: '255.255.255.240' }]).length, 13); // iPhone hotspot
  const school = neighbours([{ ip: '10.3.7.9', netmask: '255.255.0.0' }]);
  assert.equal(school.length, 253);
  assert.ok(school.every((ip) => ip.startsWith('10.3.7.')));
  assert.deepEqual(neighbours([]), []);
});

test('what another device sends is cut down to what the lobby shows', () => {
  assert.equal(cleanRooms({ hello: 1 }, 'h'), null);
  assert.equal(cleanRooms(null, 'h'), null);
  const [r, ...rest] = cleanRooms({ rooms: [
    { roomId: 'AB12', game: 'uno', hostName: 'x'.repeat(500), playerCount: 1, maxPlayers: 1e9, host: 'evil', extra: 1 },
    { roomId: '"><b>', game: 'uno' }, { roomId: 'AB13', game: '../x' }, null,
  ] }, '192.168.1.5:3000');
  assert.deepEqual(rest, []);
  assert.deepEqual(r, { roomId: 'AB12', game: 'uno', host: '192.168.1.5:3000', gameName: 'uno', hostName: 'x'.repeat(12), playerCount: 1, maxPlayers: 0 });
});

test('a device that never finishes its answer does not hold up the list', async () => {
  const slow = http.createServer((req, res) => { res.writeHead(200); res.write('{'); });
  await new Promise((r) => slow.listen(0, '127.0.0.1', r));
  const finder = createFinder({ own: () => [], fixed: ['127.0.0.1:' + slow.address().port] });
  const t = Date.now();
  assert.deepEqual(await finder.rooms(true), []);
  assert.ok(Date.now() - t < 2500);
  slow.closeAllConnections ? slow.closeAllConnections() : null;
  slow.close();
});

test('a phone with two Wi-Fi addresses shows its room once', async (t) => {
  const answer = JSON.stringify({ rooms: [{ roomId: '9V7R', game: 'airhockey', hostName: 'A', playerCount: 1, maxPlayers: 2 }] });
  const bands = [0, 1].map(() => http.createServer((req, res) => res.end(answer)));
  await Promise.all(bands.map((b) => new Promise((r) => b.listen(0, '127.0.0.1', r))));
  t.after(() => bands.forEach((b) => b.close()));
  const finder = createFinder({ own: () => [], fixed: bands.map((b) => '127.0.0.1:' + b.address().port) });
  assert.equal((await finder.rooms(true)).length, 1);
});

test('two devices: the friend\'s room is listed, found by its code, and joined', async (t) => {
  const servers = await Promise.all([start(MINE, `127.0.0.1:${FRIEND},127.0.0.1:${DEAD}`), start(FRIEND, '0')]);
  t.after(() => servers.forEach((s) => s.kill()));
  const host = await client(FRIEND);
  host.send('create_room', { game: 'gomoku' });
  const { roomId } = await host.wait('room_created');

  const { rooms } = await get(MINE, '/api/nearby-rooms?now=1');
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].roomId, roomId);
  assert.equal(rooms[0].host, '127.0.0.1:' + FRIEND);
  assert.deepEqual((await get(MINE, '/api/rooms')).rooms, [], 'other devices get only our own rooms, or they would go round in circles');

  // Somebody who opened our address in a browser, or a web host behind a proxy: no probing for them
  assert.deepEqual((await get(MINE, '/api/nearby-rooms?now=1', { Host: 'games.example.com' })).rooms, []);
  assert.equal((await get(MINE, '/api/find-room/' + roomId, { Host: '192.168.1.5:3000' })).host, '');

  host.send('set_private', { private: true, isPrivate: true });
  assert.equal((await get(MINE, '/api/find-room/' + roomId)).host, '127.0.0.1:' + FRIEND);
  assert.equal((await get(MINE, '/api/find-room/ZZZZZZZ')).host, '');

  const guest = await client(FRIEND);
  guest.send('join_room', { roomId });
  assert.equal((await guest.wait('room_joined')).playerIndex, 1);
  host.ws.close();
  guest.ws.close();
});
