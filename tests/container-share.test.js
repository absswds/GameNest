'use strict';
// Sharing a room from GameNest in Docker: a container does not know the address of the machine around it.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const IN_CONTAINER = ['--require', path.join(__dirname, 'fixtures', 'in-container.js')];

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
function get(port, url, host) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: url, headers: { Host: host } }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d)).on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(parts) }));
    }).on('error', reject);
  });
}

// A server with a temporary folder of its own; tell() is what `gamenest` does with docker exec
async function start(t, args, env = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gn-share-'));
  const port = await freePort();
  const all = { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp, PORT: String(port), GAMENEST_URL: '', GAMENEST_LANG: 'en', NO_COLOR: '1', ...env };
  const server = spawn(process.execPath, [...args, 'server.js'], { cwd: ROOT, windowsHide: true, env: all, stdio: 'ignore' });
  t.after(async () => {
    const gone = new Promise((r) => server.once('exit', r));
    server.kill();
    await gone;
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  for (let i = 0; i < 100; i++) {
    try { await get(port, '/', 'localhost'); break; } catch (e) { await new Promise((r) => setTimeout(r, 200)); }
  }
  return {
    port,
    url: async (host = `localhost:${port}`) => JSON.parse((await get(port, '/api/share-url?room=AB12', host)).body).url,
    qr: (host = `localhost:${port}`) => get(port, '/qr?room=AB12', host),
    tell: (GAMENEST_URL) => new Promise((resolve) => {
      spawn(process.execPath, [...args, 'startup-port.js'], { cwd: ROOT, windowsHide: true, env: { ...all, GAMENEST_URL }, stdio: 'ignore' }).on('exit', resolve);
    }),
  };
}

describe('sharing from a container', { concurrency: 4 }, () => {
  test('nobody told the address: no QR code, and never the address inside the container', async (t) => {
    const s = await start(t, IN_CONTAINER);
    assert.equal(await s.url(), null);
    assert.equal(await s.url('127.0.0.1:3000'), null);
    assert.equal((await s.qr()).status, 404);
    // Opened with a real address, it is that one, as always
    assert.equal(await s.url('192.168.1.50:8080'), 'http://192.168.1.50:8080/?room=AB12');
    assert.equal((await s.qr('192.168.1.50:8080')).type, 'image/png');
  });

  test('the installed command tells the address each time, with the port outside the container', async (t) => {
    const s = await start(t, IN_CONTAINER);
    assert.equal(await s.tell('http://192.168.1.50:8080'), 0);
    assert.equal(await s.url(), 'http://192.168.1.50:8080/?room=AB12');
    assert.equal((await s.qr()).type, 'image/png');
    await s.tell('http://10.0.0.7:8080');
    assert.equal(await s.url(), 'http://10.0.0.7:8080/?room=AB12', 'another Wi-Fi, another address');
    await s.tell('');
    assert.equal(await s.url(), null, 'no Wi-Fi: the old address is not kept');
  });

  test('GAMENEST_URL of docker run -e', async (t) => {
    const s = await start(t, IN_CONTAINER, { GAMENEST_URL: 'http://192.168.1.60:3005' });
    assert.equal(await s.url(), 'http://192.168.1.60:3005/?room=AB12');
  });

  test('without Docker nothing changed, and GAMENEST_URL plays no part', async (t) => {
    const s = await start(t, [], { GAMENEST_URL: 'http://192.168.1.60:3005' });
    const url = new URL(await s.url());
    assert.equal(url.port, String(s.port));
    assert.notEqual(url.hostname, '192.168.1.60');
    assert.equal((await s.qr()).type, 'image/png');
  });

  test('the room page: a hint instead of the QR code and the button', async () => {
    const source = fs.readFileSync(path.join(ROOT, 'public/js/room-client.js'), 'utf8').replace(/\r\n/g, '\n');
    const code = /  function prefetchShareUrl\(\) \{\n[^]*?\n  \}\n/.exec(source)[0];
    const page = async (answer) => {
      const box = () => ({ style: {}, textContent: 'scan', classList: { list: [], add(c) { this.list.push(c); } } });
      const hint = box(); const area = box(); const toggle = box();
      const el = { qrImage: box(), shareLinkBtn: box() };
      const all = { el, roomId: 'AB12', roomHost: '', shareUrl: '', _t: (k) => k, encodeURIComponent,
        document: { querySelector: () => hint, getElementById: (id) => (id === 'qrArea' ? area : toggle) }, fetch: async () => ({ ok: true, json: async () => answer }) };
      vm.runInNewContext(code + 'prefetchShareUrl();', all);
      await new Promise((r) => setTimeout(r, 20));
      return { hint: hint.textContent, qr: el.qrImage.style.display, button: el.shareLinkBtn.style.display, toggle: toggle.style.display, url: all.shareUrl, open: area.classList.list };
    };
    assert.deepEqual(await page({ url: null }), { hint: 'share_no_address', qr: 'none', button: 'none', toggle: 'none', url: '', open: ['qr-open'] });
    assert.deepEqual(await page({ url: 'http://x/?room=AB12' }), { hint: 'scan', qr: undefined, button: undefined, toggle: undefined, url: 'http://x/?room=AB12', open: [] });
  });
});
