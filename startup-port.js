const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const vm = require('vm');

function isRecoverablePortError(error) {
  return !!error && (error.code === 'EADDRINUSE' || error.code === 'EACCES');
}

function getNextPort(errorCode, port) {
  if (errorCode === 'EADDRINUSE') {
    return port + 1;
  }
  if (errorCode === 'EACCES') {
    return Math.floor(port / 100) * 100 + 100;
  }
  return null;
}

// ---- The start screen ----
// Printed by server.js, and by the `gamenest` command for a server that runs in the background:
// `node startup-port.js` in the container, `desktop-entry.js --screen` elsewhere.
//
// What the installers pass in the environment:
//   GAMENEST_LANG       zh, zh-Hant, en, ja, ko or es; otherwise the language of the system
//   GAMENEST_URL        address for the phones. A container cannot find it: it only sees its own network.
//                       People who start the container themselves can set it too.
//   GAMENEST_HOST_PORT  port on the machine around the container, when its address is unknown
//   GAMENEST_COMMAND    1 = the `gamenest` command is installed, 0 = say nothing about commands
//   GAMENEST_STAR       0 = no line about the star, the installer asks itself
//   COLUMNS             width of the terminal, where Node cannot see it

const PACKS = {
  zh: () => require('./lang/server-zh'),
  en: () => require('./lang/server-en'),
  ja: () => require('./lang/server-ja'),
  ko: () => require('./lang/server-ko'),
  es: () => require('./lang/server-es'),
};
const STAR_URL = 'https://github.com/absswds/GameNest';

// 'zh_TW.UTF-8', 'zh-Hant-HK', 'ja' -> one of our languages, or null
function langId(tag) {
  const t = String(tag || '').toLowerCase().replace(/_/g, '-');
  if (/^zh\b/.test(t)) return /^zh-(hant|tw|hk|mo)/.test(t) ? 'zh-Hant' : 'zh';
  const id = t.split(/[-.@]/)[0];
  return Object.prototype.hasOwnProperty.call(PACKS, id) ? id : null;
}

function systemLang(env = process.env) {
  const chosen = langId(env.GAMENEST_LANG);
  if (chosen) return chosen;
  const locale = env.LC_ALL || env.LC_MESSAGES || env.LANG;
  if (locale) return langId(locale) || 'en';
  return langId(Intl.DateTimeFormat().resolvedOptions().locale) || 'en';
}

// Games and texts in one language. The games come from the lobby's own files, loaded the way index.html does.
function loadTexts(lang) {
  const dir = path.join(__dirname, 'public', 'js');
  const win = {
    localStorage: { getItem: (k) => (k === 'gn_ui_lang' ? lang : null), setItem() {} },
    navigator: { languages: [] },
    document: { documentElement: {} },
  };
  win.window = win;
  vm.createContext(win);
  const run = (file) => vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), win, { filename: file });
  ['lang/zh.js', 'lang/en.js', 'lang/catalog-zh.js', 'lang/catalog-en.js', 'lang/langs.js', 'game-catalog.js'].forEach(run);
  const row = win.GN_LANGS.find((l) => l.id === lang);
  if (row.file) run('lang/' + row.file + '.js');
  win.__langReady();
  const pack = PACKS[lang === 'zh-Hant' ? 'zh' : lang]();
  const two = win.gameCatalog.byId('tictactoe').players; // '2 Players': some games only say '2'
  return {
    t: (key, what) => {
      const text = pack[key] || PACKS.en()[key];
      return (lang === 'zh-Hant' ? win._pick(text) : text).replace('%s', () => what);
    },
    games: win.gameCatalog.list().map(({ name, players, duration }) => (
      { name, players: /^\d+$/.test(players) ? two.replace('2', players) : players, duration })),
  };
}

function pickGames(games, count) {
  const left = games.slice();
  const picked = [];
  while (picked.length < count && left.length) picked.push(left.splice(Math.floor(Math.random() * left.length), 1)[0]);
  return picked;
}

// Chinese, Japanese and Korean characters take two columns
const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;
const WORDS = new RegExp(' +|' + WIDE.source + '|(?:(?! |' + WIDE.source + ').)+', 'g');
function widthOf(text) {
  let n = 0;
  for (const ch of text) n += WIDE.test(ch) ? 2 : 1;
  return n;
}

// Breaks at spaces and between wide characters; a longer word is cut
function wrap(text, width) {
  width = Math.max(width, 2); // one wide character; with less this would never end
  const lines = [''];
  for (let word of text.match(WORDS) || []) {
    if (widthOf(lines[lines.length - 1] + word) > width) lines.push('');
    while (widthOf(word) > width) {
      lines[lines.length - 1] = word.slice(0, width);
      word = word.slice(width);
      lines.push('');
    }
    lines[lines.length - 1] += word;
  }
  return lines.map((l) => l.trim()).filter(Boolean);
}

// Colours for 24-bit, 256-colour and 16-colour terminals. Paper and ink are always set together,
// so cards and QR code look the same on a dark and on a light terminal.
const COLORS = {
  paper: { 24: '48;2;251;248;241', 8: '48;5;230', 4: '107' },
  ink: { 24: '38;2;29;26;22', 8: '38;5;234', 4: '30' },
  soft: { 24: '38;2;109;102;91', 8: '38;5;241', 4: '30' },
  red: { 24: '38;2;200;50;31', 8: '38;5;160', 4: '31' },
  brand: { 24: '38;2;226;92;30', 8: '38;5;166', 4: '33' },
  dim: { 24: '38;2;128;126;122', 8: '38;5;244', 4: '90' },
};
const MARGIN = 2;
const QUIET = 2; // light modules around the QR code

function qrModules(url) {
  const { modules } = require('qrcode').create(url, { errorCorrectionLevel: 'L' });
  const size = modules.size + QUIET * 2;
  const dark = (row, col) => {
    const r = row - QUIET;
    const c = col - QUIET;
    return r >= 0 && c >= 0 && r < modules.size && c < modules.size && !!modules.get(r, c);
  };
  return { size, dark };
}

// One line of the screen: pieces that say in which column they start. Columns are set by escape code, because
// some terminals draw suits two columns wide and would push the rest of the line aside.
function line(pieces) {
  return pieces.map(([col, style, text]) => `\x1b[${col + 1}G\x1b[${style}m${text}`).join('') + '\x1b[0m';
}

function renderStartScreen({ version, url, more = [], local, hostPort, lang, columns, depth, commands, star, texts }) {
  const { t, games } = texts || loadTexts(lang);
  const picks = pickGames(games, 3);
  const color = depth >= 4;
  const tone = depth >= 24 ? 24 : depth >= 8 ? 8 : 4;
  const paint = (name, text, extra) => (color ? `\x1b[${extra ? extra + ';' : ''}${COLORS[name][tone]}m${text}\x1b[0m` : text);
  const pad = ' '.repeat(MARGIN);
  const out = ['', pad + paint('brand', t('start_ready', version), '1')];
  const say = (text) => wrap(text, columns - MARGIN).forEach((l) => out.push(pad + l));
  // A label and an address: on two lines when one is too short, so that the address stays in one piece
  const pair = (label, value, name) => {
    const shown = name ? paint(name, label) : label;
    if (MARGIN + widthOf(label) + 2 + value.length <= columns) return out.push(pad + shown + '  ' + value);
    wrap(label, columns - MARGIN).forEach((l) => out.push(pad + (name ? paint(name, l) : l)));
    out.push(pad + value);
  };

  const qr = color && url && !local ? qrModules(url) : null;
  const room = columns - MARGIN;
  const qrFits = !!qr && qr.size <= room;
  let cardWidth = 0;
  let oneRow = false;
  if (color) {
    const beside = Math.min(20, Math.floor((room - (qrFits ? qr.size : 0) - 3) / 3));
    oneRow = beside >= 14;
    cardWidth = oneRow ? beside : Math.min(16, Math.floor((room - 2) / 3));
  }
  // No room for cards: only the QR code and the address
  const cards = cardWidth >= 14;
  const gap = cardWidth >= 18 && MARGIN + cardWidth * 3 + 6 + (qrFits ? qr.size : 0) <= columns ? 2 : 1;

  const qrLine = (row, col) => {
    let run = '';
    for (let c = 0; c < qr.size; c++) {
      const top = qr.dark(row * 2, c);
      const bottom = qr.dark(row * 2 + 1, c);
      run += top === bottom ? (top ? '\u2588' : ' ') : (top ? '\u2580' : '\u2584');
    }
    return [[col, COLORS.paper[tone] + ';' + COLORS.ink[tone], run]];
  };
  const cardLine = (game, i, row, height) => {
    const inset = cardWidth >= 18 ? 2 : 1;
    const inner = cardWidth - inset * 2;
    const col = MARGIN + i * (cardWidth + gap);
    const paper = COLORS.paper[tone];
    const pieces = [[col, paper, ' '.repeat(cardWidth)]];
    const put = (name, text, extra) => pieces.push([col + inset, `${extra ? extra + ';' : ''}${paper};${COLORS[name][tone]}`, text]);
    const small = [...wrap(game.players, inner), ...wrap(game.duration, inner)];
    const name = wrap(game.name, inner);
    const nameAt = Math.min(Math.max(3, Math.floor((height - name.length) / 2)), height - 1 - small.length - name.length);
    if (row === 1) put(i === 0 ? 'ink' : 'red', '♠♥♦'[i]);
    // Bold turns black into grey where there are only 16 colours
    else if (row >= nameAt && row < nameAt + name.length) put('ink', name[row - nameAt], tone === 4 ? '' : '1');
    else if (row >= height - 1 - small.length && row < height - 1) put('soft', small[row - (height - 1 - small.length)]);
    return pieces;
  };

  if (cards || !color) {
    out.push('');
    say(t('start_tonight'));
    if (cards) out.push('');
  }
  if (!color) {
    picks.forEach((g, i) => out.push(`${pad}${'♠♥♦'[i]} ${g.name}  ${g.players}  ${g.duration}`));
  } else if (cards) {
    const qrBeside = oneRow && qrFits;
    const height = qrBeside ? Math.ceil(qr.size / 2) : 10;
    for (let row = 0; row < height; row++) {
      let pieces = [];
      picks.forEach((g, i) => { pieces = pieces.concat(cardLine(g, i, row, height)); });
      if (qrBeside) pieces = pieces.concat(qrLine(row, MARGIN + 3 * (cardWidth + gap)));
      out.push(line(pieces));
    }
  }
  if (qrFits && !(cards && oneRow)) {
    out.push('');
    for (let row = 0; row < Math.ceil(qr.size / 2); row++) out.push(line(qrLine(row, MARGIN)));
  }

  out.push('');
  if (!url) {
    say(t('start_host_ip'));
    if (hostPort) say('http://<IP>:' + hostPort);
  } else if (local) {
    pair(t('start_no_lan'), url);
  } else if (qrFits) {
    say(t(cards && oneRow ? 'start_scan_right' : 'start_scan'));
    pair(t('start_or_open'), url, 'dim');
  } else {
    pair(t('start_open'), url);
  }
  // A second network card: the first address may be the wrong one
  more.forEach((other) => out.push(pad + paint('dim', other)));

  const rows = {
    gamenest: [['start_run', 'gamenest'], ['start_stop', 'gamenest stop'], ['start_update', 'gamenest update']],
    npx: [['start_run', 'npx gamenest'], ['start_stop', 'Ctrl + C'], ['start_update', 'npx gamenest@latest']],
    here: [['start_stop', 'Ctrl + C']],
  }[commands] || [];
  if (rows.length) out.push('');
  const labelWidth = Math.max(0, ...rows.map(([key]) => widthOf(t(key))));
  for (const [key, command] of rows) {
    const label = t(key);
    out.push(pad + paint('dim', label) + ' '.repeat(labelWidth - widthOf(label) + 2) + paint('brand', command, '1'));
  }
  if (star) {
    out.push('');
    pair(t('start_star'), STAR_URL, 'dim');
  }
  return out.join('\n') + '\n';
}

function inContainer() {
  return fs.existsSync('/.dockerenv') || fs.existsSync('/run/.containerenv');
}

// Only a plain address may reach the terminal
function givenUrl(env) {
  const url = env.GAMENEST_URL || '';
  return /^https?:\/\/[A-Za-z0-9.[\]:-]+\/?$/.test(url) ? url.replace(/\/$/, '') : null;
}

// The address of the machine around the container changes when the router hands out a new one. So the `gamenest` command
// brings it along every time, and the server reads it from here.
const ADDRESS_FILE = path.join(os.tmpdir(), 'gamenest-url');
function keepAddress(env = process.env) {
  if (!inContainer()) return;
  try {
    if (givenUrl(env)) fs.writeFileSync(ADDRESS_FILE, givenUrl(env));
    else fs.rmSync(ADDRESS_FILE, { force: true });
  } catch (e) {} // read-only container: rooms then show how to share without a QR code
}
// For the links of rooms opened on localhost. undefined: this server sees the Wi-Fi itself; null: nobody told us
function addressAroundContainer() {
  // With `--network host` the container has the network of the machine, and there is a docker0 in it
  if (!inContainer() || fs.existsSync('/sys/class/net/docker0')) return undefined;
  let kept = '';
  try { kept = fs.readFileSync(ADDRESS_FILE, 'utf8'); } catch (e) {}
  return givenUrl({ GAMENEST_URL: kept }) || givenUrl(process.env);
}

// ips: addresses of this device on the Wi-Fi, the best one first
function printStartScreen({ port, ips, background }) {
  const env = process.env;
  const out = process.stdout;
  const container = inContainer();
  const lanUrl = givenUrl(env) || (ips.length && !container ? `http://${ips[0]}:${port}` : null);
  const url = lanUrl || (container ? null : `http://localhost:${port}`);
  // The Android app has its own screen: nobody sees this one
  if (process.platform === 'android') return console.log('GameNest ' + url);
  try {
    let commands = background || container || !out.isTTY ? '' : env.npm_command === 'exec' ? 'npx' : 'here';
    if (env.GAMENEST_COMMAND) commands = env.GAMENEST_COMMAND === '1' ? 'gamenest' : '';
    out.write(renderStartScreen({
      version: require('./package.json').version,
      url,
      more: container || givenUrl(env) ? [] : ips.slice(1, 4).map((ip) => `http://${ip}:${port}`),
      local: !lanUrl,
      hostPort: /^\d{1,5}$/.test(env.GAMENEST_HOST_PORT || '') ? env.GAMENEST_HOST_PORT : '',
      lang: systemLang(env),
      columns: out.isTTY ? Number(env.COLUMNS) || out.columns || 80 : Infinity,
      depth: out.isTTY && !env.NO_COLOR ? out.getColorDepth() : 1,
      commands,
      star: env.GAMENEST_STAR !== '0',
    }));
  } catch (err) {
    // A server without its screen still has to say where it is
    console.log('GameNest ' + (url || 'port ' + port));
  }
}

function startingText() {
  try { return '  ' + loadTexts(systemLang()).t('start_starting'); } catch (err) { return '  GameNest'; }
}

// Last line when the server could not start
function doctorHint() {
  try { return '\n  ' + loadTexts(systemLang()).t('doctor_hint') + '  npx gamenest doctor'; } catch (err) { return '\n  npx gamenest doctor'; }
}

// The answer of /api/share-url. Its url is null in a container that does not know the address around it.
function hostOf(body) {
  const { url } = JSON.parse(body);
  return url === null ? 'localhost' : new URL(url).hostname;
}

// The screen of the server that already runs on this device; waits for one that is just starting.
// The server knows the address of this device: it puts it into the link of a room.
function printRunningScreen(port, done) {
  const until = Date.now() + 30000;
  const again = () => (Date.now() < until ? setTimeout(ask, 300) : done(false));
  function ask() {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/share-url?room=A', headers: { Host: 'localhost:' + port }, timeout: 3000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { if (body.length < 1000) body += d; });
      res.on('end', () => {
        let host;
        try { host = hostOf(body); } catch (e) { return again(); }
        printStartScreen({ port, ips: host === 'localhost' ? [] : [host], background: true });
        done(true);
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', again);
  }
  ask();
}

// ---- gamenest doctor ----
// `npx gamenest doctor`, and `gamenest doctor` on Windows. It has to work when the server does not start, so it needs
// nothing but Node itself. install.sh has its own, because there Docker or Node may be what is missing.
// It only looks: nothing is repaired, stopped or sent anywhere.

const REPORT = 'gamenest-doctor.txt';
const LOG_LINES = 100;
const MIN_DISK_GB = 0.5;

// Where the installers keep their notes: { dir, port, log, started } or null
function installNotes(env = process.env) {
  const win = process.platform === 'win32';
  const dir = win ? path.join(env.LOCALAPPDATA || '', 'Programs', 'GameNest')
    : path.join(env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'gamenest');
  const read = (name) => { try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch (e) { return ''; } };
  const mode = win ? (fs.existsSync(path.join(dir, 'command.ps1')) ? 'exe' : '') : read('mode').trim();
  if (!mode) return null;
  return {
    dir,
    mode,
    port: Number(read(win ? 'port.txt' : 'port')) || 0,
    started: !!read(win ? 'port.txt' : 'pid').trim(), // `gamenest stop` takes this note away
    log: read('server.log'),
  };
}

// Takes out of a text what could tell who somebody is or let somebody in. When in doubt, it goes.
function redact(text, { home = os.homedir(), user = os.userInfo().username, host = os.hostname(), keepQuotes = false } = {}) {
  const plain = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let out = String(text).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  if (home && home.length > 1) out = out.replace(new RegExp(home.split(/[\\/]+/).map(plain).join('[\\\\/]+'), 'gi'), '~');
  out = out.replace(/([A-Za-z]:)?[\\/]+(Users|home)[\\/]+[^\\/\s"'`:;,)]+/gi, '~');
  if (host) out = out.replace(new RegExp('(?<![\\w-])' + plain(host) + '(?![\\w-])', 'gi'), '<computer>');
  // These names tell nothing about anybody, but are in many messages
  if (user && !/^(root|admin|user|node|docker|gamenest)$/.test(user)) out = out.replace(new RegExp('(?<![\\p{L}\\p{N}_])' + plain(user) + '(?![\\p{L}\\p{N}_])', 'giu'), '~');
  return out.split('\n').map((l) => {
    let s = l
      // password: x, "token":"x", API_KEY=x, playerName: x, chat: x -> the rest of the line goes
      .replace(/([\w-]*(?:pass|pwd|secret|token|key|auth|cookie|credential|name|nick|player|chat|message|text)[\w-]*["'`]?\s*[=:]\s*)(?!\/\/).+/gi, '$1<hidden>')
      .replace(/^(\s*(?:export\s+)?[A-Z][A-Z0-9_]+=).+/, '$1<hidden>') // a line of an .env file
      .replace(/\b(Bearer|Basic)\s+\S+/gi, '$1 <hidden>')
      .replace(/([?&][\w-]+=)[^&\s"']+/g, '$1<hidden>')
      .replace(/(\/\/)[^/\s@]+@/g, '$1<hidden>@')
      .replace(/\broom[= ]\w+/gi, 'room=<hidden>')
      .replace(/\b(?:sk|pk|gh[a-z]|github_pat|xox[a-z]|npm|AKIA)[-_]?[A-Za-z0-9_-]{12,}/g, '<hidden>')
      .replace(/(?<![\w./\\-])[A-Za-z0-9+_-]{24,}={0,2}(?![\w/\\-])/g, '<hidden>')
      .replace(/(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?!\.?\d)/g, (ip) => (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0$)/.test(ip) ? ip : '<ip>'))
      .replace(/(?<![\w:])(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?|(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4})(?![\w:])/gi, '<ip>');
    // Errors quote what a player sent, so quotes only stay where they name a file or a module
    if (!keepQuotes && (/JSON/.test(s) || !/E[A-Z]{4,}: |Cannot find (module|package)/.test(s))) s = s.replace(/["'`].*["'`]|["'`].*/, '"<hidden>"');
    return s;
  }).join('\n');
}

// Of a log only the lines we know, because names and chat can look like anything: messages about the start, the type and
// code of an error, where in the program it happened. install.sh has the same as known_lines.
function knownLines(log) {
  const lines = [];
  let left = 0;
  for (const raw of log.split('\n')) {
    const l = raw.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trimEnd();
    if (!l) continue;
    const missing = /Cannot find (?:module|package) '[^']+'/.exec(l);
    const error = /(?<![A-Za-z])((?:Eval|Range|Reference|Syntax|Type|URI|Aggregate|System|Assertion)?Error(?: \[E[A-Z0-9_]+\])?)(?::|$)/.exec(l);
    if (/^\[GameNest\] /.test(l) || /^Port \d+ unavailable \(E[A-Z]+\)/.test(l) || /^(WebSocket server|Server) error( on platform-assigned port)?: /.test(l) ||
      /^\s+at (.*[\\/].*:\d+:\d+\)?|(.*[( ])?node:\S*:\d+:\d+\)?|[A-Za-z.]+ \(<anonymous>\))$/.test(l)) lines.push(l);
    else if (missing) lines.push('Error: ' + missing[0]);
    else if (/^\s+code: 'E[A-Z_]+',?$/.test(l)) lines.push(l.replace(/[',]/g, ''));
    else if (error) {
      const code = /EADDRINUSE|EADDRNOTAVAIL|EACCES|EPERM|ENOENT|EMFILE|ENFILE|ENOSPC|ENOMEM|EROFS|EIO|EBUSY|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND/.exec(l);
      lines.push(error[1] + (code ? ': ' + code[0] : ''));
    } else left++;
  }
  return { lines, left };
}

function runQuietly(command, args) {
  const r = require('child_process').spawnSync(command, args, { encoding: 'utf8', timeout: 5000, windowsHide: true });
  return r.status === 0 ? r.stdout : '';
}
// The program that listens on a port, when this user may see it
function portOwner(port) {
  if (process.platform === 'win32') {
    const row = runQuietly('netstat', ['-ano', '-p', 'TCP']).split('\n').map((l) => l.trim().split(/\s+/))
      .find((c) => c[1] && c[1].endsWith(':' + port) && /:0$/.test(c[2]));
    const found = row && /^"([^"]+)"/m.exec(runQuietly('tasklist', ['/FI', 'PID eq ' + row[4], '/FO', 'CSV', '/NH']));
    return found ? found[1] : '';
  }
  const lsof = /^c(.+)$/m.exec(runQuietly('lsof', ['-nP', '-iTCP:' + port, '-sTCP:LISTEN', '-Fc']));
  const ss = lsof || /\(\("([^"]+)"/.exec(runQuietly('ss', ['-ltnpH', 'sport = :' + port]));
  return ss ? ss[1] : '';
}

function get(port, where) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: where, headers: { Host: 'localhost:' + port }, timeout: 4000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { if (body.length < 1000) body += d; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
      res.on('error', () => resolve({ status: 0, body: '' }));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', (e) => resolve({ status: 0, body: '', refused: e.code === 'ECONNREFUSED' }));
  });
}
async function gameNestAt(port) {
  const r = await get(port, '/api/share-url?room=A');
  try { return { host: hostOf(r.body) }; } catch (e) { return { free: !!r.refused }; }
}

// Every check gives { state: 'good' | 'bad' | 'note' | 'skipped', label, text, why, fix }
async function examine(t, notes) {
  const rows = [];
  const check = async (label, fn) => {
    let r;
    // One broken check must not hide the others
    try { r = await fn(); } catch (e) { r = { state: 'skipped', text: String((e && e.message) || e) }; }
    if (r) rows.push({ label: t('doctor_' + label), ...r });
  };
  const command = notes ? 'gamenest' : 'npx gamenest';
  const fixed = (notes && Number(process.env.GAMENEST_PORT)) || 0;
  const wanted = fixed || (notes && notes.port) || Number(process.env.PORT) || 3000;
  let port = wanted;
  let host = null;
  let free = true;

  await check('install', () => {
    const key = process.pkg ? 'doctor_by_exe' : /[\\/]node_modules[\\/]/.test(__dirname) ? 'doctor_by_npm' : 'doctor_by_source';
    return { state: 'good', text: t(key, require('./package.json').version) };
  });
  if (!process.pkg) await check('node', () => (parseInt(process.versions.node) >= 18 ? { state: 'good', text: process.version }
    : { state: 'bad', text: process.version, why: t('doctor_node_old'), fix: 'https://nodejs.org/en/download' }));
  await check('server', async () => {
    free = (await gameNestAt(wanted)).free;
    // Without a fixed port the server moves on to the next free one
    for (const p of [wanted, (notes && notes.port) || wanted, 3000, 3001, 3002, 3003, 3004, 3005]) {
      const found = await gameNestAt(p);
      if (found.host) { port = p; host = found.host; return { state: 'good', text: t('doctor_running') }; }
    }
    const error = notes && knownLines(notes.log).lines.reverse().find((l) => /^(\S.*)?[Ee]rror/.test(l));
    return {
      state: 'bad',
      text: t('doctor_not_running'),
      why: notes && notes.started ? t('doctor_crashed') + (error ? ' ' + t('doctor_last_error', redact(error.trim()).slice(0, 200)) : '') : '',
      fix: free ? command : '',
    };
  });
  await check('port', () => {
    if (host) return { state: 'good', text: t('doctor_port_ours', port) };
    if (free) return { state: 'good', text: t('doctor_port_free', wanted) };
    const owner = portOwner(wanted);
    return { state: 'bad', text: owner ? t('doctor_port_by', wanted).replace('%p', () => owner) : t('doctor_port_taken', wanted), why: t('doctor_port_next'),
      // It only moves on to a free port when none is set
      fix: !fixed ? command : process.platform === 'win32' ? `$env:GAMENEST_PORT = ''; ${command}` : `GAMENEST_PORT= ${command}` };
  });
  await check('page', async () => {
    if (!host) return { state: 'skipped', text: t('doctor_page_later') };
    const { status } = await get(port, '/');
    return status === 200 ? { state: 'good', text: t('doctor_page_ok') } : { state: 'bad', text: t('doctor_page_bad', status), fix: notes ? 'gamenest update' : 'npx gamenest@latest' };
  });
  await check('lan', () => {
    let ip = host && host !== 'localhost' ? host : '';
    if (!ip) {
      const all = Object.entries(os.networkInterfaces()).filter(([name]) => !/vethernet|virtual|docker|^(br-|veth|utun|tun|tap|wg|ppp)/i.test(name))
        .reduce((list, [, addrs]) => list.concat(addrs), [])
        .filter((a) => !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address) && a.netmask !== '255.255.255.255');
      ip = (all.find((a) => a.address.startsWith('192.168.')) || all[0] || {}).address;
    }
    return ip ? { state: 'good', text: ip } : { state: 'bad', text: t('doctor_lan_none'), why: t('doctor_lan_why') };
  });
  await check('phone', () => ({ state: 'note', text: t('doctor_phone_note'), why: t('doctor_phone_why') }));
  const dir = notes ? notes.dir : os.homedir();
  await check('disk', () => {
    const { bavail, bsize } = fs.statfsSync(dir);
    const gb = (bavail * bsize) / 1e9;
    const shown = gb < 10 ? gb.toFixed(1) : String(Math.round(gb));
    return gb >= MIN_DISK_GB ? { state: 'good', text: t('doctor_disk_ok', shown) } : { state: 'bad', text: t('doctor_disk_ok', shown), why: t('doctor_disk_why') };
  });
  await check('folder', () => {
    const file = path.join(dir, `.gamenest-doctor-${process.pid}`);
    try { fs.writeFileSync(file, ''); } catch (e) {
      return { state: 'bad', text: t('doctor_folder_bad', dir), why: t('doctor_folder_why') };
    }
    fs.unlinkSync(file);
    return { state: 'good', text: t('doctor_folder_ok') };
  });
  return rows;
}

function toClipboard(text) {
  const env = process.env;
  if (env.SSH_CONNECTION || env.SSH_TTY) return false;
  const tools = process.platform === 'win32' ? [['clip']]
    : process.platform === 'darwin' ? [['pbcopy']]
      : [].concat(env.WAYLAND_DISPLAY ? [['wl-copy']] : [], env.DISPLAY ? [['xclip', '-selection', 'clipboard'], ['xsel', '-ib']] : []);
  // clip only understands Chinese in UTF-16
  const input = process.platform === 'win32' ? Buffer.from('\ufeff' + text, 'utf16le') : text;
  return tools.some(([tool, ...args]) => require('child_process').spawnSync(tool, args, { input, stdio: ['pipe', 'ignore', 'ignore'], timeout: 5000, windowsHide: true }).status === 0);
}

// Returns the exit code: 0 when nothing is wrong
async function doctor() {
  const notes = installNotes();
  if (notes && notes.mode === 'docker') {
    // Installed with Docker by install.sh: only its own command knows how to look at that
    const own = path.join(os.homedir(), '.local', 'bin', 'gamenest');
    if (fs.existsSync(own)) return require('child_process').spawnSync('sh', [own, 'doctor'], { stdio: 'inherit' }).status;
  }
  const lang = systemLang();
  let t;
  try { t = loadTexts(lang).t; } catch (e) {
    const pack = PACKS[lang === 'zh-Hant' ? 'zh' : lang]();
    t = (key, what) => pack[key].replace('%s', () => what);
  }
  const rows = await examine(t, notes);
  const bad = rows.filter((r) => r.state === 'bad').length;

  const out = process.stdout;
  const columns = out.isTTY ? out.columns || 80 : Infinity;
  const color = out.isTTY && !process.env.NO_COLOR && out.getColorDepth() >= 4;
  const paint = (code, text) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
  const marks = { good: ['✓', 32], bad: ['✗', 31], note: ['!', 33], skipped: ['-', 90] };
  const pad = (text, width) => text + ' '.repeat(Math.max(0, width - widthOf(text)));
  const stateWidth = Math.max(...Object.keys(marks).map((s) => widthOf(t('doctor_' + s))));
  const labelWidth = Math.max(...rows.map((r) => widthOf(r.label)));
  const inset = 4 + stateWidth + 2;
  const show = (r, width, tint) => {
    const [mark, code] = marks[r.state];
    const at = inset + labelWidth + 2;
    const text = wrap(r.text, width - at);
    const lines = [`  ${tint(code, mark + ' ' + pad(t('doctor_' + r.state), stateWidth))}  ${pad(r.label, labelWidth)}  ${text[0] || ''}`];
    text.slice(1).forEach((l) => lines.push(' '.repeat(at) + l));
    if (r.why) wrap(r.why, width - inset).forEach((l) => lines.push(' '.repeat(inset) + l));
    if (r.fix) lines.push(' '.repeat(inset) + t('doctor_fix') + '  ' + tint('1', r.fix));
    return lines.join('\n');
  };
  const summary = bad ? t('doctor_found', bad) : t('doctor_all_good');
  console.log('\n' + rows.map((r) => show(r, columns, paint)).join('\n') + '\n\n  ' + paint(bad ? '1;31' : '1;32', summary));

  const log = notes ? notes.log.trimEnd().split('\n').slice(-LOG_LINES).join('\n').trim() : '';
  const { lines, left } = knownLines(log);
  // Our own words may keep their quotes, a log may not
  const report = t('doctor_ai') + '\n\n' + redact([
    `System: ${os.type()} ${os.release()} ${process.arch}`,
    `GameNest: ${require('./package.json').version} (${process.pkg ? 'exe' : 'npm'}), Node.js ${process.version}`,
    '',
    summary,
    rows.map((r) => show(r, Infinity, (code, text) => text)).join('\n'),
  ].join('\n'), { keepQuotes: true }) + `\n\n--- ${t('doctor_log', LOG_LINES)} ---\n` + (log ? [...(lines.length ? [redact(lines.join('\n'))] : []), `(${t('doctor_left_out', left)})`].join('\n') : t('doctor_no_log')) + '\n';
  const file = [os.homedir(), os.tmpdir()].map((d) => path.join(d, REPORT))
    .find((f) => { try { fs.writeFileSync(f, report, { mode: 0o600 }); return true; } catch (e) { return false; } });
  if (file) console.log('\n  ' + t('doctor_report') + '  ' + file);
  let copied = false;
  try { copied = toClipboard(report); } catch (e) {}
  if (file || copied) console.log('  ' + t(copied ? 'doctor_copied' : 'doctor_give_ai'));
  else console.log('\n' + report);
  return bad ? 1 : 0;
}

module.exports = {
  addressAroundContainer,
  doctor,
  doctorHint,
  getNextPort,
  isRecoverablePortError,
  knownLines,
  langId,
  loadTexts,
  printRunningScreen,
  printStartScreen,
  redact,
  renderStartScreen,
  startingText,
  systemLang,
  widthOf,
};

if (require.main === module) {
  keepAddress();
  printRunningScreen(Number(process.env.PORT) || 3000, (ok) => { process.exitCode = ok ? 0 : 1; });
}
