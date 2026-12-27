'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { createRequire } = require('module');
const ROOT = path.resolve(__dirname, '..');
// The MCP server is its own package (mcp/package.json) so the SDK never ships in the APK/exe.
const CLIENT = path.join(ROOT, 'mcp', 'node_modules', '@modelcontextprotocol', 'client');
const hasSdk = require('fs').existsSync(CLIENT);
const mcpRequire = createRequire(path.join(ROOT, 'mcp', 'package.json'));
const { Client, StreamableHTTPClientTransport } = hasSdk ? mcpRequire('@modelcontextprotocol/client') : {};
const { StdioClientTransport } = hasSdk ? mcpRequire('@modelcontextprotocol/client/stdio') : {};

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}
async function waitUp(port) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch('http://127.0.0.1:' + port + '/'); if (r.status) return; } catch (e) { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
}

test('MCP agent plays tictactoe against a bot', { timeout: 90000, skip: !hasSdk && 'run npm install in mcp/ first' }, async (t) => {
  const port = await freePort();
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: Object.assign({}, process.env, { PORT: String(port) }), stdio: 'ignore' });
  const client = new Client({ name: 'test', version: '1.0.0' });
  t.after(async () => { try { await client.close(); } catch (e) { /* ignore */ } srv.kill(); });
  await waitUp(port);

  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [path.join(ROOT, 'mcp', 'server.js')],
    env: Object.assign({}, process.env, { GAMENEST_URL: 'ws://127.0.0.1:' + port }),
  }));
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args || {} });
    const txt = r.content[0].text;
    if (r.isError) throw new Error(name + ': ' + txt);
    try { return JSON.parse(txt); } catch (e) { return txt; }
  };

  const tools = (await client.listTools()).tools.map((x) => x.name);
  for (const n of ['list_games', 'get_rules', 'create_room', 'join_room', 'add_bot', 'remove_bot', 'set_option', 'ready', 'start_game',
    'get_state', 'wait_for_turn', 'make_move', 'suggest_move', 'restart', 'next_round', 'return_to_room', 'send_message', 'leave_room']) assert.ok(tools.includes(n), 'missing tool ' + n);

  const games = await call('list_games');
  assert.ok(games.find((g) => g.id === 'tictactoe'));
  // games/ also holds question banks and word lists: none of those is a game
  for (const g of games) assert.equal(typeof require('../games/' + g.id).handleMove, 'function', g.id);
  assert.match((await call('get_rules', { game: 'tictactoe' })).moveGuide, /cell/);

  const room = await call('create_room', { game: 'tictactoe', name: 'Claude' });
  assert.strictEqual(room.mySeat, 0);
  await call('add_bot');
  await call('ready');
  const started = await call('start_game');
  assert.strictEqual(started.phase, 'playing');

  let snap = started;
  for (let i = 0; i < 20 && !snap.gameOver; i++) {
    snap = await call('wait_for_turn', { timeoutSec: 15 });
    if (snap.gameOver) break;
    assert.strictEqual(snap.reason, 'my_turn');
    const { move } = await call('suggest_move');
    assert.ok(move, 'bot suggested a move');
    const r = await call('make_move', { move, expectSeq: snap.seq });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
  }
  snap = await call('get_state');
  assert.strictEqual(snap.gameOver, true);
  assert.ok([-1, 0, 1].includes(snap.winner));

  const bad = await call('make_move', { move: { cell: 99 } });
  assert.strictEqual(bad.ok, false);
  await call('leave_room');
});

test('MCP server also speaks Streamable HTTP (non-stdio clients)', { timeout: 30000, skip: !hasSdk && 'run npm install in mcp/ first' }, async (t) => {
  const port = await freePort();
  const proc = spawn(process.execPath, [path.join(ROOT, 'mcp', 'server.js'), '--http=' + port], { stdio: 'ignore' });
  const client = new Client({ name: 'test-http', version: '1.0.0' });
  t.after(async () => { try { await client.close(); } catch (e) { /* ignore */ } proc.kill(); });
  await waitUp(port).catch(() => {});
  await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:' + port + '/mcp')));
  const names = (await client.listTools()).tools.map((x) => x.name);
  assert.ok(names.includes('make_move') && names.includes('list_games'));
  const r = await client.callTool({ name: 'list_games', arguments: {} });
  assert.ok(JSON.parse(r.content[0].text).find((g) => g.id === 'doudizhu').minPlayers === 3);
  const post = (origin) => fetch('http://127.0.0.1:' + port + '/mcp', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, origin ? { origin } : {}), body: '{}' });
  assert.equal((await post('http://evil.example')).status, 403, 'foreign Origin must be rejected (DNS rebinding)');
  assert.notEqual((await post('http://localhost:5173')).status, 403);
});

test('a seat the host lent to a bot comes back on the next MCP call', { timeout: 60000, skip: !hasSdk && 'run npm install in mcp/ first' }, async (t) => {
  const port = await freePort();
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: Object.assign({}, process.env, { PORT: String(port), GAMENEST_GRACE_SCALE: '0.02' }), stdio: 'ignore' });
  const client = new Client({ name: 'test', version: '1.0.0' });
  const WebSocket = require('ws');
  let host;
  t.after(async () => { try { await client.close(); } catch (e) { /* ignore */ } if (host) host.terminate(); srv.kill(); });
  await waitUp(port);
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [path.join(ROOT, 'mcp', 'server.js')],
    env: Object.assign({}, process.env, { GAMENEST_URL: 'ws://127.0.0.1:' + port }),
  }));
  const call = async (name, args) => JSON.parse((await client.callTool({ name, arguments: args || {} })).content[0].text);

  const seen = [];
  host = new WebSocket('ws://127.0.0.1:' + port);
  await new Promise((r) => host.once('open', r));
  host.on('message', (raw) => seen.push(JSON.parse(raw)));
  const send = (type, data) => host.send(JSON.stringify({ type, data }));
  const until = async (pred) => {
    for (let i = 0; i < 400; i++) { const m = seen.find(pred); if (m) return m; await new Promise((r) => setTimeout(r, 25)); }
    throw new Error('timed out: ' + pred);
  };
  const isBot = () => [...seen].reverse().find((m) => m.players).players.find((p) => p.index === 1).isBot;

  send('create_room', { game: 'numberbomb', lang: 'en' });
  const { roomId } = await until((m) => m.type === 'room_created');
  assert.equal((await call('join_room', { roomId, name: 'Claude' })).mySeat, 1);
  await call('ready');
  send('start_game', { force: true });
  const start = await until((m) => m.state);
  // 1 time in 100 the guess is the bomb: a new round starts and it is the host's turn again
  for (let last = start; last.state.currentPlayer === 0;) {
    const at = seen.length;
    send('game_move', { guess: last.state.low });
    last = await until((m) => m.state && seen.indexOf(m) >= at);
  }
  const ask = await until((m) => m.type === 'seat_waiting');
  assert.equal(ask.index, 1);
  send('seat_decision', { index: 1, action: 'bot' });
  await until((m) => m.players && m.players.some((p) => p.index === 1 && p.isBot));

  const snap = await call('get_state');
  assert.equal(snap.mySeat, 1);
  assert.ok(!isBot(), 'the seat is Claude again');
});
