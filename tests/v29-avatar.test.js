// Illustrated avatars: ids, escaping, old emoji avatars, and a different default for every new seat.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public/js/ui/avatar.js'), 'utf8');

function load(extra) {
  const window = Object.assign({}, extra);
  vm.runInNewContext(require('./util-source'), { window, console });
  vm.runInNewContext(SRC, { window, console });
  return window.AvatarUI;
}

test('ids: a01-a20 and b01-b04 only, and they fit the 1-4 character wire format', () => {
  const A = load();
  const list = Array.from(A.list());
  assert.equal(list.length, 20);
  assert.equal(new Set(list).size, 20);
  for (const id of list) { assert.ok(A.isId(id)); assert.equal(id.length, 3); }
  for (const id of ['b01', 'b04']) assert.ok(A.isId(id));
  for (const bad of ['a00', 'a21', 'b00', 'b05', 'A01', 'a1', 'a011', '', null, undefined, 1, {}, '😊']) {
    assert.equal(A.isId(bad), false, String(bad));
  }
  for (let i = 0; i < 50; i++) assert.ok(list.includes(A.random()));
});

test('html: the corner cells of the 6 x 4 atlas', () => {
  const A = load();
  assert.match(A.html('a01'), /--av-x:0%;--av-y:0\.000%/);
  assert.match(A.html('a06'), /--av-x:100%;--av-y:0\.000%/);
  assert.match(A.html('a07'), /--av-x:0%;--av-y:33\.333%/);
  assert.match(A.html('b04'), /--av-x:100%;--av-y:100\.000%/);
  assert.match(A.html('a03', 'fill'), /class="gn-av fill"/);
});

test('html: old emoji avatars stay as they were and markup is escaped', () => {
  const A = load();
  assert.equal(A.html('🦊', 'fill'), '🦊');
  assert.equal(A.html('<b>'), '&lt;b&gt;');
  assert.equal(A.html(null), '');
  const h = A.html('a02', '"><i>', { index: 0, name: '"<x' });
  assert.ok(!/<i>|<x/.test(h), h);
  assert.match(h, /data-l="&quot;"/);
});

test('html: there is always a letter or face under the picture', () => {
  const A = load();
  assert.match(A.html('a02', '', { index: 0, name: 'bob' }), /data-l="B"/);
  assert.match(A.html('a02', '', { index: 0, name: '小明' }), /data-l="小"/);
  assert.match(A.html('a02'), /data-l="[^"]+"/);
});

test('the robot emoji becomes a robot picture, the same one for the same seat', () => {
  const A = load();
  const pic = (who) => /data-av="(b0[1-4])"/.exec(A.html('🤖', '', who))[1];
  assert.equal(new Set([0, 1, 2, 3].map(pic)).size, 4, 'four neighbouring robots look different');
  assert.equal(pic({ index: 2, name: 'x' }), pic(2));
  assert.equal(pic('Bot A'), pic('Bot A'));
  assert.ok(pic(undefined));
});

test('set: leaves the DOM alone when the avatar has not changed', () => {
  const A = load();
  let writes = 0;
  const el = { set innerHTML(v) { writes++; } };
  A.set(el, 'a01'); A.set(el, 'a01'); A.set(el, 'a02');
  assert.equal(writes, 2);
  A.set(null, 'a01');
});

test('draw: false until the atlas has loaded, then the right cell', () => {
  const imgs = [];
  const A = load({ Image: function() { imgs.push(this); } });
  const calls = [];
  const ctx = { save() {}, restore() {}, beginPath() {}, arc() {}, clip() {}, drawImage: (...a) => calls.push(a.slice(1)) };
  let redraws = 0;
  const again = () => { redraws++; };
  assert.equal(A.draw(ctx, '🦊', 50, 50, 20, 0, again), false);
  assert.equal(imgs.length, 0, 'an emoji does not need the atlas');
  assert.equal(A.draw(ctx, 'a08', 50, 50, 20, 0, again), false);
  assert.equal(A.draw(ctx, 'a08', 50, 50, 20, 0, again), false);
  assert.equal(imgs.length, 1);
  imgs[0].onload();
  assert.equal(redraws, 1);
  assert.equal(A.draw(ctx, 'a08', 50, 50, 20, 0, again), true);
  assert.deepEqual(calls, [[192, 192, 192, 192, 30, 30, 40, 40]]);
});

test('session store accepts ids and old emoji', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/js/session-store.js'), 'utf8'), { window });
  for (const v of ['a01', 'a20', '😊', '❤️']) assert.equal(window.GNSession.validAvatar(v), v);
});

test('game.html loads avatar.js before everything that uses it', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/game.html'), 'utf8');
  const at = html.indexOf('/js/ui/avatar.js');
  assert.ok(at > 0);
  for (const f of ['/js/ui/card-table.js', '/js/renderers/', '/js/room-client.js']) assert.ok(at < html.indexOf(f), f);
});

test('server: every new seat gets its own picture; emoji and ids can still be set', async (t) => {
  const PORT = 3297;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  const socks = [];
  t.after(() => { socks.forEach((s) => s.terminate()); srv.kill(); });

  const connect = () => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
  async function client() {
    for (let i = 0; ; i++) {
      try {
        const ws = await connect();
        socks.push(ws);
        const c = { ws, msgs: [], send: (type, data) => ws.send(JSON.stringify({ type, data })) };
        ws.on('message', (raw) => c.msgs.push(JSON.parse(raw)));
        return c;
      } catch (e) {
        if (i > 60) throw e;
        await new Promise((r) => setTimeout(r, 150));
      }
    }
  }
  async function until(c, pred, what) {
    for (let i = 0; i < 100; i++) {
      const m = c.msgs.find(pred);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw new Error('timed out: ' + what);
  }

  const host = await client();
  host.send('create_room', { game: 'uno', lang: 'en' });
  const { roomId } = await until(host, (m) => m.type === 'room_created', 'room_created');
  const guests = [];
  for (let i = 0; i < 3; i++) {
    const g = await client();
    g.send('join_room', { roomId });
    await until(g, (m) => m.type === 'room_joined', 'room_joined');
    guests.push(g);
  }
  const full = await until(host, (m) => m.players && m.players.length === 4, 'four players');
  const avatars = full.players.map((p) => p.avatar);
  for (const a of avatars) assert.match(a, /^a(0[1-9]|1\d|20)$/);
  assert.equal(new Set(avatars).size, 4, avatars.join());

  for (const av of ['🦊', 'a05']) {
    guests[0].send('set_avatar', { avatar: av });
    await until(host, (m) => m.type === 'room_update' && m.players.some((p) => p.index === 1 && p.avatar === av), av);
  }
});
