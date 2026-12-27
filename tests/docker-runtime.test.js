'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });
}

function request(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('SIGTERM exits cleanly even with active WebSocket client', { timeout: 15000 }, async () => {
  const port = await freePort();
  // Run a wrapper that loads server.js, connects a WS client, then emits SIGTERM
  // so the real SIGTERM handler is exercised cross-platform (Windows kill() bypasses JS handlers).
  const code = `
    const { server } = require('./server');
    const WebSocket = require('ws');
    server.on('listening', () => {
      const ws = new WebSocket('ws://127.0.0.1:${port}');
      ws.on('open', () => {
        if (process.listenerCount('SIGTERM') < 1) process.exit(2);
        process.emit('SIGTERM');
      });
    });
  `;
  const t0 = Date.now();
  const child = spawn(process.execPath, ['-e', code], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const exitCode = await new Promise((resolve, reject) => {
    child.on('exit', (c) => resolve(c));
    child.on('error', reject);
  });
  const elapsed = Date.now() - t0;
  assert.equal(exitCode, 0, 'expected clean exit code 0, stderr: ' + err);
  assert.ok(elapsed < 5000, 'expected fast exit, took ' + elapsed + 'ms');
});

test('fake NAS Host header, SEO endpoints, and index metadata', { timeout: 15000 }, async (t) => {
  const port = await freePort();
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  srv.stderr.on('data', (d) => { err += d; });
  t.after(() => { srv.kill(); });

  for (let i = 0; i < 40; i++) {
    try {
      const r = await request(port, '/');
      if (r.status === 200) break;
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 150));
  }

  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  await new Promise((r) => ws.once('open', r));
  ws.send(JSON.stringify({ type: 'create_room', data: { game: 'tictactoe', lang: 'zh' } }));
  const created = await new Promise((resolve) => {
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'room_created') resolve(m);
    });
  });

  const share = await request(port, '/api/share-url?room=' + encodeURIComponent(created.roomId), {
    Host: '192.168.1.20:3080',
  });
  assert.equal(share.status, 200, err);
  assert.equal(JSON.parse(share.body.toString()).url, `http://192.168.1.20:3080/?room=${created.roomId}`);

  const shareHttps = await request(port, '/api/share-url?room=' + encodeURIComponent(created.roomId), {
    Host: 'nas.example.com',
    'x-forwarded-proto': 'https',
  });
  assert.equal(shareHttps.status, 200);
  assert.equal(JSON.parse(shareHttps.body.toString()).url, `https://nas.example.com/?room=${created.roomId}`);

  const qr = await request(port, '/qr?room=' + encodeURIComponent(created.roomId), {
    Host: '192.168.1.20:3080',
  });
  assert.equal(qr.status, 200);
  assert.equal(qr.headers['content-type'], 'image/png');
  assert.ok(qr.body.length > 100);

  ws.close();

  const home = await request(port, '/');
  assert.equal(home.status, 200);
  const html = home.body.toString();
  assert.match(html, /<meta name="description" content="/);
  assert.match(html, /<meta property="og:image" content="https:\/\/play\.jntmkun\.cv\/assets\/game-covers\/monopoly-golden-city\.webp">/);

  const robots = await request(port, '/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.body.toString(), /Sitemap: https:\/\/play\.jntmkun\.cv\/sitemap\.xml/);

  const sitemap = await request(port, '/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.body.toString(), /<loc>https:\/\/play\.jntmkun\.cv\/<\/loc>/);
});
