const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { createRequire } = require('module');
const { compactState } = require('../mcp/compact');

const ROOT = path.resolve(__dirname, '..');
const hasSdk = fs.existsSync(path.join(ROOT, 'mcp', 'node_modules', '@modelcontextprotocol', 'client'));
const mcpRequire = createRequire(path.join(ROOT, 'mcp', 'package.json'));

test('whisper task drawings are not dumped into the state', () => {
  const out = compactState('drawguess', { myTask: { type: 'guess', prevContent: [{ pts: [] }, { pts: [] }] } });
  assert.deepStrictEqual(out.myTask.prevContent, { strokeCount: 2 });
});

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  s.on('error', reject);
});

async function setup(t) {
  const { Client } = mcpRequire('@modelcontextprotocol/client');
  const { StdioClientTransport } = mcpRequire('@modelcontextprotocol/client/stdio');
  const port = await freePort();
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: Object.assign({}, process.env, { PORT: String(port) }), stdio: 'ignore' });
  const clients = [];
  t.after(async () => { for (const c of clients) await c.close().catch(() => {}); srv.kill(); });
  for (let i = 0; i < 50; i++) {
    try { await fetch('http://127.0.0.1:' + port + '/'); break; } catch (e) { await new Promise((r) => setTimeout(r, 200)); }
  }
  return async () => {
    const client = new Client({ name: 'test', version: '1.0.0' });
    clients.push(client);
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [path.join(ROOT, 'mcp', 'server.js')],
      env: Object.assign({}, process.env, { GAMENEST_URL: 'ws://127.0.0.1:' + port }),
    }));
    return async (name, args) => {
      const r = await client.callTool({ name, arguments: args || {} });
      const txt = r.content.find((c) => c.type === 'text').text;
      const image = r.content.some((c) => c.type === 'image');
      if (r.isError) return { isError: true, text: txt };
      return Object.assign(JSON.parse(txt), { image });
    };
  };
}

async function start(seat, mode) {
  const a = await seat();
  const b = await seat();
  const room = await a('create_room', { game: 'drawguess', name: 'Ann' });
  assert.strictEqual(room.players[0].name, 'Ann');
  await b('join_room', { roomId: room.roomId, name: 'Bo' });
  if (mode) await a('set_option', { key: 'mode', value: mode });
  await a('ready');
  await b('ready');
  await a('start_game');
  assert.match((await a('draw', { svg: '<circle cx="9" cy="9" r="5"/>' })).text, /choose_word/);
  await a('make_move', { move: { type: 'choose_word', index: 0 } });
  return [a, b];
}

const opts = { timeout: 90000, skip: !hasSdk && 'run npm install in mcp/ first' };

test('MCP agents can draw and guess in whisper mode', opts, async (t) => {
  const [a, b] = await start(await setup(t), 'whisper');
  const drawn = await a('draw', { svg: '<circle cx="140" cy="140" r="60"/>' });
  assert.ok(drawn.submitted && drawn.image);
  const task = await b('wait_for_turn', { timeoutSec: 10 });
  assert.strictEqual(task.image, true);
  assert.deepStrictEqual(task.state.myTask.prevContent, { strokeCount: 1 });
  assert.strictEqual(task.state.word, null);
  await b('make_move', { move: { type: 'submit', content: 'ball' } });
  const reveal = await a('wait_for_turn', { timeoutSec: 10 });
  assert.match(reveal.hint, /vote_match/);
  assert.strictEqual((await b('get_canvas', { step: 0 })).image, true);
});

test('wait_for_turn blocks instead of repeating itself in stage mode', opts, async (t) => {
  const [a, b] = await start(await setup(t));
  await a('draw', { svg: '<circle cx="140" cy="140" r="60"/>' });
  // drawer with a picture up: nothing to do until somebody guesses
  assert.strictEqual((await a('wait_for_turn', { timeoutSec: 1 })).reason, 'timeout');
  const word = (await a('get_state')).state.myTask.word;
  assert.ok(!JSON.stringify(await b('get_state', { full: true })).includes(JSON.stringify(word)), 'word leaked to the guesser');
  await b('make_move', { move: { type: 'stage_guess', text: word } });
  assert.strictEqual((await a('wait_for_turn', { timeoutSec: 5 })).reason, 'round_end');
  const next = await a('wait_for_turn', { timeoutSec: 1 });
  assert.notStrictEqual(next.reason, 'round_end');
});
