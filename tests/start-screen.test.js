'use strict';
// The start screen of startup-port.js and `gamenest doctor` of npx and Windows
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const screen = require('../startup-port.js');
const { version } = require('../package.json');
const { privateLog, checkReport } = require('./fixtures/private-log.js');

const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh', 'zh-Hant', 'en', 'ja', 'ko', 'es'];
const plain = (s) => s.replace(/\x1b\[[0-9;]*[mG]/g, '');
// The last column a line reaches; the cards jump to theirs with \x1b[nG
const reach = (line) => line.replace(/\x1b\[[0-9;]*m/g, '').split('\x1b[').reduce((max, part, i) => {
  const at = i ? /^(\d+)G/.exec(part) : null;
  return Math.max(max, (at ? at[1] - 1 : 0) + screen.widthOf(part.replace(/^\d+G/, '')));
}, 0);

function node(args, env, cwd = ROOT) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, windowsHide: true, env: { ...process.env, NO_COLOR: '', GAMENEST_URL: '', GAMENEST_COMMAND: '', GAMENEST_HOST_PORT: '', PORT: '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code, out }));
  });
}
const listen = (handler) => new Promise((resolve) => {
  const s = http.createServer(handler).listen(0, () => resolve(s));
});
const freePort = async () => { const s = await listen(); const { port } = s.address(); await new Promise((r) => s.close(r)); return port; };

describe('start screen', () => {
  test('six languages in every width: nothing is wider than the window, the address is always there', () => {
    for (const lang of LANGS) {
      for (const columns of [40, 60, 80, 120]) {
        // 1: a log or a pipe, which has no width; the server says 80 there
        for (const depth of columns < 80 ? [4, 8, 24] : [1, 4, 8, 24]) {
          const url = 'http://192.168.1.20:3000';
          const out = screen.renderStartScreen({ version, url, local: 'http://localhost:3000', hostPort: 3000, lang, columns, depth, commands: 'gamenest', star: true, texts: screen.loadTexts(lang) });
          assert.ok(plain(out).includes(url), `${lang} ${columns}`);
          assert.ok(!/undefined|NaN|\ufffd|%s/.test(out), out);
          // The address of the project and the QR code cannot be broken in two
          for (const l of out.split('\n')) if (!/https?:|[▀▄█]/.test(l)) assert.ok(reach(l) <= columns, `${lang} ${columns}: ${plain(l)}`);
        }
      }
    }
  });

  test('a window of almost no width does not hang the start', () => {
    const run = spawnSync(process.execPath, ['-e', `
      const s = require('./startup-port.js');
      for (const lang of ${JSON.stringify(LANGS)}) for (const columns of [1, 2, 3, 4, 5, 8, 12, 20]) for (const depth of [1, 24]) {
        s.renderStartScreen({ version: '1.0.0', url: 'http://192.168.1.20:3000', local: 'http://localhost:3000', hostPort: 3000, lang, columns, depth, commands: 'gamenest', star: true, texts: s.loadTexts(lang) });
      }
      console.log('done');`], { cwd: ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true });
    assert.equal(run.error, undefined);
    assert.match(run.stdout, /done/, run.stderr.slice(0, 500));
  });

  test('not a terminal: only text, no codes', async (t) => {
    const s = await listen((req, res) => res.end(JSON.stringify({ url: 'http://192.168.1.20:3000/?room=A' })));
    t.after(() => s.close());
    const { port } = s.address();
    const [a, b] = await Promise.all([
      node(['startup-port.js'], { PORT: port, GAMENEST_LANG: 'ja', GAMENEST_URL: 'http://10.0.0.5:8080' }),
      node(['startup-port.js'], { PORT: port, GAMENEST_LANG: 'en', GAMENEST_URL: 'http://evil.example/\x1b[31m' }),
    ]);
    assert.equal(a.code, 0, a.out);
    assert.match(a.out, /http:\/\/10\.0\.0\.5:8080/);
    assert.doesNotMatch(a.out + b.out, /\x1b|[▀▄█]/);
    assert.doesNotMatch(b.out, /evil/, 'an address that is not one is left out');
  });
});

describe('gamenest doctor (npx, Windows)', { concurrency: 6 }, () => {
  // A home folder of its own. SSH_CONNECTION: the clipboard of whoever runs the tests stays as it is.
  function home(t, env = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gn-doc-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const all = { HOME: dir, USERPROFILE: dir, LOCALAPPDATA: path.join(dir, 'Local'), XDG_DATA_HOME: path.join(dir, 'share'), SSH_CONNECTION: 'x', GAMENEST_LANG: 'en', ...env };
    const notes = process.platform === 'win32' ? path.join(all.LOCALAPPDATA, 'Programs', 'GameNest') : path.join(all.XDG_DATA_HOME, 'gamenest');
    return {
      dir,
      installed(port, log) {
        fs.mkdirSync(notes, { recursive: true });
        const files = process.platform === 'win32' ? { 'command.ps1': '', 'port.txt': String(port) } : { mode: 'npx', port: String(port), pid: '1' };
        for (const [name, text] of Object.entries({ ...files, 'server.log': log })) fs.writeFileSync(path.join(notes, name), text);
      },
      doctor: (more) => node(['desktop-entry.js', 'doctor'], { ...all, ...more }),
      report: () => fs.readFileSync(path.join(dir, 'gamenest-doctor.txt'), 'utf8'),
    };
  }

  test('all is well: no false alarm, exit code 0', async (t) => {
    const port = await freePort();
    const server = spawn(process.execPath, ['server.js'], { cwd: ROOT, windowsHide: true, env: { ...process.env, PORT: port }, stdio: 'ignore' });
    t.after(() => server.kill());
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch (e) { await new Promise((r) => setTimeout(r, 200)); }
    }
    const m = home(t, { PORT: port });
    const { code, out } = await m.doctor();
    assert.equal(code, 0, out);
    assert.doesNotMatch(out, /✗/);
    assert.match(out, new RegExp(`${port}, used by GameNest`));
    assert.match(out, /! Note[^]*router/, 'what cannot be seen from here is a hint, not OK');
    assert.ok(out.includes(path.join(m.dir, 'gamenest-doctor.txt')));
  });

  test('not running, port taken, crashed: each by its name', async (t) => {
    const m = home(t);
    const port = await freePort();
    const stopped = await m.doctor({ PORT: port });
    assert.equal(stopped.code, 1);
    assert.match(stopped.out, /✗[^\n]*not running\n *Try: {2}npx gamenest\n/);
    assert.match(stopped.out, new RegExp(`✓[^\\n]*${port}, free`));

    const other = await listen((req, res) => res.end('something else'));
    t.after(() => other.close());
    const taken = await m.doctor({ PORT: other.address().port });
    assert.equal(taken.code, 1);
    assert.match(taken.out, new RegExp(`✗[^\\n]*${other.address().port}`));
    if (process.platform === 'win32') assert.match(taken.out, /✗[^\n]*node\.exe/);

    m.installed(port, 'started\nTypeError: broken on purpose\n    at /srv/gamenest/x.js:1:1\n');
    const crashed = await m.doctor();
    assert.match(crashed.out, /✗[^\n]*not running\n[^✓]*TypeError\n/);
    assert.doesNotMatch(m.report(), /on purpose/);
    assert.match(m.report(), /---[^]*x\.js:1:1/);
    const fixed = await m.doctor({ GAMENEST_PORT: other.address().port });
    assert.match(fixed.out, new RegExp(`✗[^\\n]*${other.address().port}[^]*GAMENEST_PORT = ?''; gamenest|✗[^\\n]*${other.address().port}[^]*GAMENEST_PORT= gamenest`));
  });

  test('an old Node.js, and a check that breaks: the others still run', async (t) => {
    const m = home(t);
    const preload = path.join(m.dir, 'old.js');
    fs.writeFileSync(preload, `
      Object.defineProperty(process.versions, 'node', { value: '16.20.0' });
      Object.defineProperty(process, 'version', { value: 'v16.20.0' });
      delete require('fs').statfsSync;
      require('os').networkInterfaces = () => ({});`);
    const { code, out } = await node(['--require', preload, 'desktop-entry.js', 'doctor'], { HOME: m.dir, USERPROFILE: m.dir, LOCALAPPDATA: m.dir, XDG_DATA_HOME: m.dir, SSH_CONNECTION: 'x', GAMENEST_LANG: 'en', PORT: await freePort() });
    assert.equal(code, 1);
    assert.match(out, /✗[^\n]*v16\.20\.0\n[^\n]*18[^]*nodejs\.org/);
    assert.match(out, /✗[^\n]*not found\n[^\n]*Wi-Fi/);
    assert.match(out, /- Skipped[^\n]*statfsSync[^]*✓[^\n]*writable|- Skipped[^\n]*statfsSync[^]*✓[^\n]*Folder/i);
  });

  test('the report: nothing private, still useful, in six languages', async (t) => {
    const user = os.userInfo().username;
    const port = await freePort();
    await Promise.all(LANGS.map(async (lang) => {
      const m = home(t, { GAMENEST_LANG: lang });
      m.installed(port, `saved by ${user} on ${os.hostname()}\n${'x\n'.repeat(5)}TypeError: "他的密码" is wrong\nplayer Rowan joined the room\nRowan: meet by the blue door\nroom passphrase is plum-sky\norigin203.0.113.21\n@203.0.113.21\nServer error: seen from origin203.0.113.21 and @203.0.113.21\n`);
      const { code } = await m.doctor();
      assert.equal(code, 1);
      const report = m.report();
      const words = report.replace(/https:\/\/\S+/g, '');
      assert.doesNotMatch(words, new RegExp(`(?<![\\p{L}\\p{N}_])${user}(?![\\p{L}\\p{N}_])`, 'iu'));
      assert.ok(!report.includes(os.hostname()) && !report.includes('他的密码') && !report.includes(m.dir), report);
      assert.match(report, /TypeError/);
      for (const word of ['Rowan', 'blue door', 'plum-sky', '203.0.113.21']) assert.ok(!report.includes(word), report);
      assert.ok(report.includes(screen.loadTexts(lang).t('doctor_left_out', 11)), 'how many lines were left out');
      assert.ok(report.startsWith(screen.loadTexts(lang).t('doctor_ai')));
    }));
    checkReport(screen.redact(screen.knownLines(privateLog('/srv/mike data')).lines.join('\n'), { home: '/srv/mike data', user: 'mike', host: 'mikes-nas' }), '/srv/mike data');
    // Our own sentences keep their quotes
    assert.equal(screen.redact('chown "$(id -un)" x', { home: '/h', user: 'mike', host: 'nas', keepQuotes: true }), 'chown "$(id -un)" x');
  });

  test('a start that fails ends with the way to doctor', async (t) => {
    const m = home(t);
    const { code, out } = await node(['--require', './tests/fixtures/broken-server.js', 'desktop-entry.js'], { HOME: m.dir, USERPROFILE: m.dir, GAMENEST_LANG: 'en' });
    assert.notEqual(code, 0);
    assert.match(out, /To find out what is wrong, run {2}npx gamenest doctor\s*$/);
  });
});
