// A docker for tests/install-sh.test.js that only keeps its state in a file: node fake-docker.js <state.json> <docker arguments>
// state.server = a folder with GameNest: `run` and `start` really start it, `exec` really shows its screen.
// state.broken = an image whose server falls over again and again, state.slow = milliseconds before a server listens.
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');

const [, , file, ...args] = process.argv;
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
state.calls.push(args.join(' '));
const save = () => fs.writeFileSync(file, JSON.stringify(state));
save();
const say = (text) => process.stdout.write(text + '\n');
const die = (text) => { process.stderr.write(text + '\n'); process.exit(1); };
const box = (name) => state.containers[name] || die('Error: No such container: ' + name);
const last = args[args.length - 1];

function up(c) {
  c.running = true;
  if (c.id === state.broken) { c.restarts = 1; return; }
  if (!state.server) return;
  const child = spawn(process.execPath, ['-e', `setTimeout(() => require('./server.js'), ${state.slow || 0})`], { cwd: state.server, env: { ...process.env, PORT: c.port }, detached: true, windowsHide: true, stdio: 'ignore' });
  c.pid = child.pid;
  child.unref();
}
function down(c) {
  c.running = false;
  if (c.pid) try { process.kill(c.pid); } catch (e) {}
  delete c.pid;
}

if (state.off) die('Cannot connect to the Docker daemon');
if (state.denied) die('permission denied while trying to connect to the Docker daemon socket');
switch (args[0]) {
  case 'info': break;
  case 'version': say('99.0.0'); break;
  case 'logs': box(last); process.stderr.write(state.logs || ''); break;
  case 'pull':
    if (state.pullFails) die('Error response from daemon: denied');
    state.images[last] = state.remote;
    say(last);
    break;
  case 'image':
    if (!state.images[last]) die('Error: No such image: ' + last);
    say(state.images[last]);
    break;
  case 'container': {
    const c = box(last);
    const format = args[3];
    if (format.includes('Config.Labels')) say((c.labels || {})[/"(.*)"/.exec(format)[1]] || '');
    else if (format.includes('Config.Image')) say(c.image);
    else if (format.includes('PortBindings')) say(c.port + ' ' + c.port + ' ');
    else if (format.includes('State.Status')) say(c.status || (c.running ? 'running' : 'exited'));
    else if (format.includes('RestartCount')) say(String(c.restarts || 0));
    else if (format.includes('ExitCode')) say(String(c.exit || 0));
    else if (format.includes('OOMKilled')) say(String(!!c.oom));
    else if (format.includes('State.Error')) say(c.error || '');
    else if (format.includes('Running')) say(String(c.running));
    else say(c.id);
    break;
  }
  case 'run': {
    const name = args[args.indexOf('--name') + 1];
    if (state.containers[name]) die('Conflict. The container name is already in use');
    const c = { image: last, id: state.images[last], port: args[args.indexOf('-p') + 1].split(':')[0], running: false, labels: {} };
    args.forEach((a, i) => { if (args[i - 1] === '--label') c.labels[a.split('=')[0]] = a.split('=')[1]; });
    state.containers[name] = c;
    if (state.runFails) { save(); die('Error response from daemon: port is already allocated'); }
    up(c);
    say('0123456789ab');
    break;
  }
  case 'ps': {
    const image = args[args.indexOf('--filter') + 1].replace('ancestor=', '');
    for (const [name, c] of Object.entries(state.containers)) if (c.image === image) say(name);
    break;
  }
  case 'start': up(box(last)); break;
  case 'stop': down(box(last)); break;
  case 'rename':
    state.containers[args[2]] = box(args[1]);
    delete state.containers[args[1]];
    break;
  case 'rm': down(box(last)); delete state.containers[last]; break;
  case 'rmi':
    for (const [ref, id] of Object.entries(state.images)) if (ref === last || id === last) delete state.images[ref];
    break;
  case 'exec': {
    if (args.includes('-p')) { say('3.1.1'); break; }
    const env = { ...process.env };
    args.forEach((a, i) => { if (args[i - 1] === '-e') { const at = a.indexOf('='); env[a.slice(0, at)] = a.slice(at + 1); } });
    if (!env.NO_COLOR) delete env.NO_COLOR;
    if (state.server) process.exitCode = spawnSync(process.execPath, ['startup-port.js'], { cwd: state.server, env: { ...env, PORT: box('gamenest').port }, stdio: 'inherit' }).status;
    break;
  }
  default: die('fake docker: ' + args.join(' '));
}
save();
