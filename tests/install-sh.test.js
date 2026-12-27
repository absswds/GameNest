'use strict';
// install.sh and the `gamenest` command it makes, in a throw-away home folder with a fake docker and a fake npx.
// They have no terminal here, so nothing they would have to ask about may happen.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { privateLog, checkReport } = require('./fixtures/private-log.js');
const { knownLines } = require('../startup-port.js');

const ROOT = path.resolve(__dirname, '..');
const WIN = process.platform === 'win32';
const shellName = ['dash', 'sh'].find((s) => spawnSync(s, ['-c', 'exit 7']).status === 7);
// With its full path: the PATH of the tests does not have it
const shell = WIN || !shellName ? shellName : spawnSync('sh', ['-c', 'command -v ' + shellName], { encoding: 'utf8' }).stdout.trim();
const skip = shell ? false : 'no POSIX shell here';
const slash = (p) => p.replace(/\\/g, '/');
const FAKE_DOCKER = path.join(__dirname, 'fixtures', 'fake-docker.js');
const TOOLS = ['sh', 'cat', 'sed', 'awk', 'grep', 'tr', 'head', 'tail', 'cp', 'mv', 'rm', 'rmdir', 'mkdir', 'mktemp', 'chmod',
  'curl', 'sleep', 'ps', 'stty', 'df', 'cut'];

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}
function occupy(port) {
  return new Promise((resolve) => {
    const s = net.createServer((c) => c.destroy()).once('error', () => resolve(null)).listen(port, () => resolve(s));
  });
}

// what: { docker: state of the fake docker, node: 'real' | 'v16.20.0', yes: a person at a terminal who agrees to everything }
function machine(t, what) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gn-sh-'));
  const bin = path.join(dir, 'bin');
  const home = path.join(dir, 'home');
  const tmp = path.join(dir, 'tmp');
  [bin, home, tmp].forEach((d) => fs.mkdirSync(d));
  const script = (name, lines) => fs.writeFileSync(path.join(bin, name), '#!/bin/sh\n' + lines + '\n', { mode: 0o755 });
  const node = slash(process.execPath);
  script('uname', 'case "$1" in -n) echo mikes-nas ;; -srm) echo "Linux 6.1 x86_64" ;; *) echo Linux ;; esac');
  script('id', 'echo mike');
  script('ip', 'case "$*" in *route*) echo "default via 192.168.1.1 dev wlan0 proto dhcp" ;; *) printf "1: lo    inet 127.0.0.1/8 x\\n2: docker0    inet 172.17.0.1/16 x\\n3: eth0    inet 10.0.0.9/24 x\\n4: wlan0    inet 192.168.1.20/24 x\\n" ;; esac');
  script('ifconfig', 'exit 1');
  script('route', 'exit 1');
  // Both are not there, or not for this user, on many machines
  script('lsof', 'exit 1');
  script('ss', what.owner ? `echo 'LISTEN 0 511 *:1 *:* users:(("${what.owner}",pid=77,fd=18))'` : 'exit 1');
  const stateFile = path.join(dir, 'docker.json');
  if (what.docker) {
    fs.writeFileSync(stateFile, JSON.stringify({ calls: [], containers: {}, images: {}, remote: 'sha256:new', ...what.docker }));
    script('docker', `exec "${node}" "${slash(FAKE_DOCKER)}" "${slash(stateFile)}" "$@"`);
  }
  if (what.node === 'real') {
    const pkg = path.join(dir, 'npm', '_npx', 'a1b2c3', 'node_modules', '.bin');
    script('node', `exec "${node}" "$@"`);
    script('npm', `cat "${slash(dir)}/newest"`);
    fs.writeFileSync(path.join(dir, 'newest'), '9.9.9\n');
    script('npx', `echo "$*" >> "${slash(dir)}/npx.log"\n[ ! -f "${slash(dir)}/npx.fails" ] || { cat "${slash(dir)}/npx.fails"; exit 0; }\nmkdir -p "${slash(pkg)}"\ncp "${slash(dir)}/entry.js" "${slash(pkg)}/gamenest"\nprintf '{"name":"gamenest","version":"%s"}' "$(cat "${slash(dir)}/newest")" > "${slash(pkg)}/package.json"\necho "${slash(pkg)}/gamenest"`);
    fs.writeFileSync(path.join(dir, 'entry.js'), `
      const root = ${JSON.stringify(slash(ROOT))};
      if (require('fs').existsSync(${JSON.stringify(slash(dir))} + '/broken')) throw new Error('broken on purpose');
      if (process.argv[2] === '--screen') require(root + '/startup-port').printRunningScreen(+process.env.PORT, (ok) => { process.exitCode = ok ? 0 : 1; });
      else require(root + '/server');`);
  } else if (what.node) {
    script('node', `echo ${what.node}`);
    script('npx', 'exit 1');
  }
  let PATH;
  if (WIN) {
    const git = spawnSync(shell, ['-c', 'cygpath -w /'], { encoding: 'utf8' }).stdout.trim();
    PATH = [bin, path.join(git, 'usr', 'bin'), path.join(git, 'mingw64', 'bin')].join(';');
  } else {
    // Links to the tools it may use, so that a real docker or node of this machine stays out of sight
    for (const tool of TOOLS) {
      const at = spawnSync('sh', ['-c', 'command -v ' + tool], { encoding: 'utf8' }).stdout.trim();
      if (at.startsWith('/')) fs.symlinkSync(at, path.join(bin, tool));
    }
    PATH = bin;
  }
  const command = path.join(home, '.local', 'bin', 'gamenest');
  let installer = path.join(ROOT, 'install.sh');
  if (what.yes) {
    const text = fs.readFileSync(installer, 'utf8');
    const agreed = text.replace(/^has_terminal\(\) \{.*\}$/m, 'has_terminal() { true; }').replace(/^ask\(\) \{$/m, 'ask() {\n  return 0');
    assert.equal(agreed.length, text.length + 'true'.length - '(: </dev/tty) 2>/dev/null'.length + '\n  return 0'.length);
    installer = path.join(dir, 'install.sh');
    fs.writeFileSync(installer, agreed);
  }
  const run = (file, args = [], env = {}) => new Promise((resolve) => {
    const child = spawn(shell, [slash(file), ...args], {
      cwd: dir,
      detached: true, // no terminal
      windowsHide: true,
      env: { PATH, HOME: slash(home), TMPDIR: slash(tmp), GAMENEST_LANG: 'en', SystemRoot: process.env.SystemRoot || '', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { out += d; });
    child.on('exit', (code) => setTimeout(() => {
      if (process.env.GN_SHOW) console.log(`--- ${t.name}: ${path.basename(file)} ${args.join(' ')} -> ${code}\n${out}`);
      resolve({ code, out });
    }, 50));
  });
  const files = () => fs.readdirSync(home, { recursive: true }).map((f) => slash(String(f))).filter((f) => fs.statSync(path.join(home, f)).isFile()).sort();
  t.after(async () => {
    if (fs.existsSync(command) && (what.node === 'real' || (what.docker && what.docker.server))) await run(command, ['stop']);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  return {
    home, command, files,
    install: (env) => run(installer, [], env),
    gamenest: (...args) => run(command, args),
    with: (env, ...args) => run(command, args, env),
    breakServer: (on) => (on ? fs.writeFileSync(path.join(dir, 'broken'), '') : fs.rmSync(path.join(dir, 'broken'))),
    docker: () => JSON.parse(fs.readFileSync(stateFile, 'utf8')),
    edit: (fn) => { const s = JSON.parse(fs.readFileSync(stateFile, 'utf8')); fn(s); fs.writeFileSync(stateFile, JSON.stringify(s)); },
    report: () => fs.readFileSync(path.join(home, 'gamenest-doctor.txt'), 'utf8'),
    note: (name, text) => { fs.mkdirSync(path.join(home, '.local/share/gamenest'), { recursive: true }); fs.writeFileSync(path.join(home, '.local/share/gamenest', name), text); },
    newest: (version) => fs.writeFileSync(path.join(dir, 'newest'), version + '\n'),
    // What npx answers instead of getting the package
    npxSays: (text) => fs.writeFileSync(path.join(dir, 'npx.fails'), text),
    noted: (name) => fs.readFileSync(path.join(home, '.local/share/gamenest', name), 'utf8').trim(),
    dir,
    npxCalls: () => fs.readFileSync(path.join(dir, 'npx.log'), 'utf8').trim().split('\n'),
  };
}
const changed = (state) => state.calls.filter((c) => /^(run|stop|start|rm|rmi|rename)\b/.test(c));
const OURS = 'ghcr.io/absswds/gamenest:latest';
const LABEL = 'io.github.absswds.gamenest.installer';
const container = (image, more) => ({ gamenest: { image, id: 'sha256:old', running: true, port: '3010', labels: { [LABEL]: '1' }, ...more } });
const status = (port) => fetch(`http://127.0.0.1:${port}/`).then((r) => r.status, () => 0);

describe('install.sh', { concurrency: 8 }, () => {
  test('with Docker: pulls, starts with restart, hands over the address of the Wi-Fi', { skip }, async (t) => {
    const m = machine(t, { docker: {} });
    const port = String(await freePort());
    const r = await m.install({ GAMENEST_PORT: port });
    assert.equal(r.code, 0, r.out);
    const { calls, containers } = m.docker();
    assert.match(calls.find((c) => c.startsWith('run')), new RegExp(`^run -d --name gamenest --label ${LABEL}=1 -p ${port}:3000 --restart unless-stopped .*${OURS}$`));
    assert.equal(containers.gamenest.running, true);
    const screen = calls.find((c) => c.startsWith('exec'));
    assert.ok(screen.includes(`GAMENEST_URL=http://192.168.1.20:${port} `), screen);
    assert.match(screen, /GAMENEST_COMMAND=1 .*gamenest node startup-port\.js$/);
    assert.match(r.out, /export PATH="\$HOME\/\.local\/bin:\$PATH"/);
    assert.match(r.out, /https:\/\/github\.com\/absswds\/GameNest\n$/);
    assert.doesNotMatch(r.out, /\[y\/N\]|\x1b/);
    assert.deepEqual(m.files(), ['.local/bin/gamenest', '.local/share/gamenest/mode']);
  });

  test('the command with Docker: stop, start, and no update or uninstall without a terminal', { skip }, async (t) => {
    const m = machine(t, { docker: {} });
    await m.install({ GAMENEST_PORT: String(await freePort()) });
    assert.match((await m.gamenest('stop')).out, /GameNest is stopped/);
    assert.equal(m.docker().containers.gamenest.running, false);
    assert.match((await m.gamenest('stop')).out, /not running/);
    assert.equal((await m.gamenest()).code, 0);
    assert.equal(m.docker().containers.gamenest.running, true);
    const before = changed(m.docker());
    assert.match((await m.gamenest('update')).out, /no terminal/);
    const r = await m.gamenest('uninstall');
    assert.match(r.out, /Docker container {2}gamenest/);
    assert.match(r.out, /Nothing was removed/);
    assert.deepEqual(changed(m.docker()), before);
    assert.equal((await m.gamenest('restart')).code, 2);
  });

  test('a port in use: the next free one, but never instead of GAMENEST_PORT', { skip }, async (t) => {
    const m = machine(t, { docker: {} });
    const s = await occupy(3000);
    t.after(() => s && s.close());
    const r = await m.install();
    assert.equal(r.code, 0, r.out);
    assert.ok(Number(m.docker().containers.gamenest.port) > 3000);

    const m2 = machine(t, { docker: {} });
    const r2 = await m2.install({ GAMENEST_PORT: '3000' });
    assert.equal(r2.code, 1);
    assert.match(r2.out, /Port 3000 is in use/);
    for (const bad of ['0', '70000', '80;id', 'x']) {
      const r3 = await m2.install({ GAMENEST_PORT: bad });
      assert.equal(r3.code, 1);
      assert.match(r3.out, /must be a number/);
    }
    assert.deepEqual(changed(m2.docker()), []);
  });

  test('our container is there already: nothing happens to it without a terminal', { skip }, async (t) => {
    const m = machine(t, { docker: { containers: container(OURS), images: { [OURS]: 'sha256:old' } } });
    const r = await m.install();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Updating closes open rooms/);
    assert.deepEqual(changed(m.docker()), []);
    assert.ok(m.files().includes('.local/bin/gamenest'));
  });

  test('a container called gamenest that somebody started on their own is left alone by every command', { skip }, async (t) => {
    // As in the README: the same name and the same image
    const m = machine(t, { docker: { containers: container(OURS, { labels: {} }) }, yes: true });
    const r = await m.install();
    assert.equal(r.code, 1);
    assert.match(r.out, /You started it yourself[^]*docker rm -f gamenest/);
    assert.deepEqual(changed(m.docker()), []);
    assert.deepEqual(m.files(), []);

    const m2 = machine(t, { docker: { server: ROOT }, yes: true });
    await m2.install({ GAMENEST_PORT: String(await freePort()) });
    await m2.gamenest('stop');
    m2.edit((s) => { s.containers = container(OURS, { labels: {} }); s.calls = []; });
    assert.match((await m2.gamenest('doctor')).out, /✗[^\n]*you started a container called gamenest yourself/);
    for (const args of [[], ['stop'], ['update']]) assert.equal((await m2.gamenest(...args)).code, 1);
    assert.doesNotMatch((await m2.gamenest('uninstall')).out, /Docker (container|image)/);
    assert.deepEqual(changed(m2.docker()), []);
    assert.ok(m2.docker().containers.gamenest && m2.docker().images[OURS]);
    assert.deepEqual(m2.files(), []);
  });

  test('only Node.js: npx gets the package, one background process, stop ends it', { skip }, async (t) => {
    const m = machine(t, { node: 'real' });
    const port = await freePort();
    const r = await m.install({ GAMENEST_PORT: String(port) });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /GameNest \d+\.\d+\.\d+ is running/);
    assert.match(r.out, new RegExp(`http://[\\d.a-z]+:${port}\\n`));
    assert.match(r.out, /gamenest stop/);
    assert.deepEqual(m.npxCalls(), ['--yes --prefer-online -p gamenest@latest -c command -v gamenest']);
    assert.match((await m.gamenest('update')).out, /no terminal/);
    assert.match((await m.gamenest('stop')).out, /GameNest is stopped/);
    await assert.rejects(fetch(`http://127.0.0.1:${port}/`));
    // Later starts need no internet
    const again = await m.gamenest();
    assert.equal(again.code, 0, again.out);
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
    assert.equal(m.npxCalls().length, 1);
    assert.match((await m.gamenest('uninstall')).out, /_npx\/a1b2c3\n/);
    assert.equal((await m.gamenest('stop')).code, 0);
  });

  test('doctor with Docker: names each fault, and gives no false alarm', { skip }, async (t) => {
    const m = machine(t, { docker: { server: ROOT }, owner: 'nginx' });
    const port = await freePort();
    assert.equal((await m.install({ GAMENEST_PORT: String(port) })).code, 0);
    const good = await m.gamenest('doctor');
    assert.equal(good.code, 0, good.out);
    assert.doesNotMatch(good.out, /✗|Problem/);
    assert.match(good.out, /Docker, version 3\.1\.1[^]*192\.168\.1\.20[^]*! Note[^]*Everything is OK/);
    assert.match(good.out, /gamenest-doctor\.txt/);

    // Really stopped, and its port really taken
    await m.gamenest('stop');
    const stopped = await m.gamenest('doctor');
    assert.equal(stopped.code, 1);
    assert.match(stopped.out, /✗[^\n]*not running\n *Try: {2}~\/\.local\/bin\/gamenest\n/);
    assert.match(stopped.out, new RegExp(`✓[^\\n]*${port}, free`));
    const s = await occupy(port);
    const taken = await m.gamenest('doctor');
    s.close();
    assert.match(taken.out, new RegExp(`✗[^\\n]*${port}[^\\n]*nginx[^]*Try: {2}GAMENEST_PORT=\\d+ ~/`));
  });

  test('doctor with Docker: a container or a Docker that does not work', { skip }, async (t) => {
    const m = machine(t, { docker: {} });
    assert.equal((await m.install({ GAMENEST_PORT: String(await freePort()) })).code, 0);
    // What Docker says about these is made up
    const change = (more) => m.edit((d) => { Object.assign(d.containers.gamenest, { status: 'exited', exit: 0, oom: false, restarts: 0 }, more); d.logs = 'x\nTypeError: boom at 203.0.113.9\n'; });
    change({ status: 'restarting', restarts: 7, exit: 1 });
    assert.match((await m.gamenest('doctor')).out, /✗[^\n]*restarting \(7 times[^]*TypeError\n/);
    change({ exit: 1 });
    assert.match((await m.gamenest('doctor')).out, /✗[^\n]*code 1\)[^]*TypeError\n/);
    change({ exit: 137, oom: true });
    assert.match((await m.gamenest('doctor')).out, /✗[^\n]*out of memory/);
    m.edit((d) => { d.containers = {}; });
    assert.match((await m.gamenest('doctor')).out, /✗[^\n]*no GameNest container/);
    m.edit((d) => { d.denied = true; });
    assert.match((await m.gamenest('doctor')).out, /✗ [^\n]*may not use it[^]*usermod -aG docker "\$\(id -un\)"[^]*- Skipped/);
    const before = m.docker().calls.length;
    m.edit((d) => { d.off = true; });
    const off = await m.gamenest('doctor');
    assert.equal(off.code, 1);
    assert.match(off.out, /✗ [^\n]*Docker[^\n]*not running[^]*sudo systemctl start docker[^]*✓[^\n]*free[^]*✓[^\n]*GB/);
    // It only looks
    assert.deepEqual(m.docker().calls.slice(before).filter((c) => !/^(info|version)/.test(c)), []);
  });

  test('doctor with Node.js: not there, or too old', { skip }, async (t) => {
    const old = machine(t, { docker: {} });
    await old.install({ GAMENEST_PORT: String(await freePort()) });
    old.note('mode', 'npx\n');
    const none = await old.gamenest('doctor');
    assert.match(none.out, /✗[^\n]*Node\.js[^]*nodejs\.org/);
    assert.equal(none.code, 1);

    const v16 = machine(t, { docker: {}, node: 'v16.20.0' });
    await v16.install({ GAMENEST_PORT: String(await freePort()) });
    v16.note('mode', 'npx\n');
    assert.match((await v16.gamenest('doctor')).out, /✗[^\n]*Node\.js[^\n]*v16\.20\.0\n[^\n]*18[^]*nodejs\.org/);
  });

  test('doctor with Node.js: crashed at once, fine, stopped', { skip }, async (t) => {
    const m = machine(t, { node: 'real' });
    m.breakServer(true);
    const port = await freePort();
    const r = await m.install({ GAMENEST_PORT: String(port) });
    assert.equal(r.code, 1);
    assert.match(r.out, /To find out what is wrong, run {2}~\/\.local\/bin\/gamenest doctor\n$/);
    const crashed = await m.gamenest('doctor');
    assert.equal(crashed.code, 1);
    assert.match(crashed.out, /✗[^\n]*not running\n[^\n]*Error\n/);
    assert.match(m.report(), /---[^]*\nError\n +at [^\n]*entry|---[^]*\nError\n +at [^\n]*gamenest:\d+/);
    assert.doesNotMatch(m.report(), /on purpose/);
    m.breakServer(false);
    assert.equal((await m.gamenest()).code, 0);
    const good = await m.gamenest('doctor');
    assert.equal(good.code, 0, good.out);
    assert.doesNotMatch(good.out, /✗/);
    await m.gamenest('stop');
    const stopped = await m.gamenest('doctor');
    assert.match(stopped.out, /✗[^\n]*not running\n *Try/);
  });

  test('the report of doctor: nothing private, still useful, in six languages', { skip }, async (t) => {
    const m = machine(t, { docker: {} });
    await m.install({ GAMENEST_PORT: String(await freePort()) });
    m.edit((d) => { Object.assign(d.containers.gamenest, { status: 'exited', exit: 1 }); d.logs = privateLog(slash(m.home)); });
    const { left } = knownLines(privateLog(slash(m.home))); // both doctors must keep the same lines
    const outs = [];
    for (const lang of ['zh', 'zh-Hant', 'en', 'ja', 'ko', 'es']) {
      const r = await m.with({ GAMENEST_LANG: lang }, 'doctor');
      assert.equal(r.code, 1);
      const report = m.report();
      checkReport(report, slash(m.home));
      assert.match(report, /GameNest: 3\.1\.1 \(docker\), Docker 99\.0\.0/);
      assert.match(report, new RegExp(`\\D${left}\\D`), 'how many lines were left out');
      assert.ok(!report.includes('\ufffd'));
      outs.push(report.split('\n')[0]);
    }
    assert.equal(new Set(outs).size, 6);
  });

  test('neither, or a Node.js that is too old: says where to get them and changes nothing', { skip }, async (t) => {
    const none = machine(t, {});
    const r = await none.install();
    assert.equal(r.code, 1);
    assert.match(r.out, /Neither Docker nor Node\.js[^]*docs\.docker\.com[^]*nodejs\.org/);
    assert.deepEqual(none.files(), []);

    const old = machine(t, { node: 'v16.20.0' });
    const r2 = await old.install();
    assert.equal(r2.code, 1);
    assert.match(r2.out, /Node\.js here is v16\.20\.0[^]*nodejs\.org/);
    assert.deepEqual(old.files(), []);

    const off = machine(t, { docker: { off: true } });
    const r3 = await off.install();
    assert.equal(r3.code, 1);
    assert.match(r3.out, /not running or you may not use it/);
    assert.deepEqual(off.files(), []);
  });

  test('another program called gamenest is not overwritten', { skip }, async (t) => {
    const m = machine(t, { docker: {} });
    fs.mkdirSync(path.dirname(m.command), { recursive: true });
    fs.writeFileSync(m.command, '#!/bin/sh\necho mine\n');
    const r = await m.install({ GAMENEST_PORT: String(await freePort()) });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /already called gamenest .*docker stop gamenest/);
    assert.equal(fs.readFileSync(m.command, 'utf8'), '#!/bin/sh\necho mine\n');
    assert.match(m.docker().calls.find((c) => c.startsWith('exec')), /GAMENEST_COMMAND=0/);
  });

  test('update with Docker: the old container goes only when the new one works', { skip }, async (t) => {
    const m = machine(t, { docker: { server: ROOT, remote: 'sha256:old' }, yes: true });
    const port = await freePort();
    assert.equal((await m.install({ GAMENEST_PORT: String(port) })).code, 0);

    // The new one starts and falls over again and again
    m.edit((d) => { d.remote = d.broken = 'sha256:new'; d.logs = 'TypeError: boom\n'; });
    const bad = await m.gamenest('update');
    assert.equal(bad.code, 1, bad.out);
    assert.match(bad.out, /TypeError: boom[^]*new version did not start\. The one you had is back[^]*gamenest doctor/);
    assert.deepEqual(Object.keys(m.docker().containers), ['gamenest']);
    assert.equal(m.docker().containers.gamenest.id, 'sha256:old');
    let now = 0;
    for (let i = 0; i < 50 && now !== 200; i++) { now = await status(port); if (now !== 200) await new Promise((r) => setTimeout(r, 200)); }
    assert.equal(now, 200, 'the old one must be running');

    // The new one only needs its time
    m.edit((d) => { d.broken = ''; d.slow = 4000; });
    const good = await m.gamenest('update');
    assert.equal(good.code, 0, good.out);
    assert.equal(await status(port), 200);
    assert.deepEqual(Object.keys(m.docker().containers), ['gamenest']);
    assert.equal(m.docker().containers.gamenest.id, 'sha256:new');
    assert.equal(m.docker().containers.gamenest.port, String(port));
  });

  test('installed with Docker, which is off now: no second GameNest with Node.js', { skip }, async (t) => {
    const m = machine(t, { docker: {}, node: 'real' });
    const port = String(await freePort());
    assert.equal((await m.install({ GAMENEST_PORT: port })).code, 0);
    m.edit((d) => { d.off = true; });
    const r = await m.install({ GAMENEST_PORT: port });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /installed with Docker here[^]*Start Docker/);
    assert.equal(m.noted('mode'), 'docker');
    assert.ok(!fs.existsSync(path.join(m.dir, 'npx.log')), 'npx was used');
  });

  test('update with Node.js that fails: exit code 1, and the old version runs again', { skip }, async (t) => {
    const m = machine(t, { node: 'real', yes: true });
    const port = await freePort();
    assert.equal((await m.install({ GAMENEST_PORT: String(port) })).code, 0);
    const bin = m.noted('bin');
    m.newest('10.0.0');
    m.npxSays('');
    const r = await m.gamenest('update');
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /Not updated\. The version you had is running again/);
    assert.equal(m.noted('bin'), bin);
    assert.equal(await status(port), 200);
  });

  test('npx: only the program of this package in its cache is taken', { skip }, async (t) => {
    const m = machine(t, { node: 'real' });
    const other = path.join(m.dir, 'elsewhere', 'gamenest');
    fs.mkdirSync(path.dirname(other));
    fs.writeFileSync(other, 'require("fs").writeFileSync(__dirname + "/ran", "")');
    // Same place in the cache, another package
    const fork = path.join(m.dir, '_npx', 'x', 'node_modules', '.bin', 'gamenest');
    fs.mkdirSync(path.dirname(fork), { recursive: true });
    fs.copyFileSync(other, fork);
    fs.writeFileSync(path.join(path.dirname(fork), 'package.json'), '{"name":"gamenest-fork","version":"9.9.9"}');
    for (const file of [other, fork]) {
      m.npxSays(slash(file) + '\n');
      const r = await m.install({ GAMENEST_PORT: String(await freePort()) });
      assert.equal(r.code, 1, r.out);
      assert.ok(!m.files().includes('.local/share/gamenest/bin'), file);
      assert.ok(!fs.existsSync(path.join(path.dirname(file), 'ran')), file + ' was started');
    }
  });

  test('stop does not end another program that has the number of ours and "gamenest" in its command', { skip }, async (t) => {
    const m = machine(t, { node: 'real' });
    assert.equal((await m.install({ GAMENEST_PORT: String(await freePort()) })).code, 0);
    await m.gamenest('stop');
    const pidFile = slash(path.join(m.home, '.local/share/gamenest/pid'));
    const child = spawn(shell, ['-c', 'echo $$ >"$1"; exec "$2" -e "setTimeout(() => {}, 60000)" /srv/backup/gamenest', 'x', pidFile, slash(process.execPath)],
      { stdio: 'ignore', windowsHide: true, detached: true, env: { ...process.env, PATH: process.env.PATH } });
    let ended = false;
    child.on('exit', () => { ended = true; });
    t.after(() => child.kill());
    for (let i = 0; i < 50 && !fs.existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 500));
    assert.match((await m.gamenest('stop')).out, /not running/);
    assert.equal(ended, false);
    child.kill();
  });

  test('uninstall: an image that another container uses stays', { skip }, async (t) => {
    const m = machine(t, { docker: { server: ROOT }, yes: true });
    assert.equal((await m.install({ GAMENEST_PORT: String(await freePort()) })).code, 0);
    m.edit((d) => { d.containers['my-own'] = { ...container(OURS, { labels: {} }).gamenest }; });
    const r = await m.gamenest('uninstall');
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(Object.keys(m.docker().containers), ['my-own']);
    assert.ok(m.docker().images[OURS]);
    assert.deepEqual(m.files(), []);
  });

  test('a folder of somebody else: no command that changes owners', () => {
    for (const file of ['install.sh', 'startup-port.js', ...['zh', 'en', 'ja', 'ko', 'es'].map((l) => `lang/server-${l}.js`)]) {
      assert.doesNotMatch(fs.readFileSync(path.join(ROOT, file), 'utf8'), /chown/, file);
    }
  });

  test('six languages: chosen, from the system, and English for the rest', { skip }, async (t) => {
    const m = machine(t, {});
    const cases = [
      [{ GAMENEST_LANG: 'zh' }, '没有找到 Docker'], [{ GAMENEST_LANG: 'zh-Hant' }, '沒有找到 Docker'], [{ GAMENEST_LANG: 'en' }, 'Neither Docker'],
      [{ GAMENEST_LANG: 'ja' }, 'Docker も Node.js も見つかりません'], [{ GAMENEST_LANG: 'ko' }, 'Docker도 Node.js도 없어요'],
      [{ GAMENEST_LANG: 'es' }, 'No se ha encontrado ni Docker'],
      [{ GAMENEST_LANG: '', LANG: 'zh_TW.UTF-8' }, '沒有找到'], [{ GAMENEST_LANG: '', LANG: 'zh_CN.UTF-8' }, '没有找到'],
      [{ GAMENEST_LANG: '', LANG: 'fr_FR.UTF-8' }, 'Neither'], [{ GAMENEST_LANG: '', LC_ALL: 'C' }, 'Neither'],
    ];
    const outs = await Promise.all(cases.map(([env]) => m.install(env)));
    outs.forEach(({ out }, i) => {
      assert.ok(out.includes(cases[i][1]), `${JSON.stringify(cases[i][0])}: ${out}`);
      assert.ok(!out.includes('\ufffd'));
    });
  });

  test('every language has every text, with the same blanks', () => {
    const s = fs.readFileSync(path.join(ROOT, 'install.sh'), 'utf8');
    assert.ok(!s.includes('\r'), 'install.sh must have LF line ends');
    const blocks = [...s.matchAll(/^texts_(\w+)\(\) \{\n([^]*?)\n\}/gm)].map(([, id, body]) => [id, Object.fromEntries(
      [...body.matchAll(/^ {2}(\w+)='([^'\n]*)'$/gm)].map(([, k, v]) => [k, (v.match(/%./g) || []).join('')]))]);
    assert.equal(blocks.length, 6);
    for (const [id, texts] of blocks) assert.deepEqual(texts, blocks[0][1], id);
  });
});
