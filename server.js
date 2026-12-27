const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const matchLib = require('./games/lib/match');
const { applyBotFallback } = require('./games/lib/bot-fallback');
const nightLib = require('./games/lib/night');
const planLib = require('./games/lib/night-plan');
const { hintLimit, suggest } = require('./games/lib/hint');
// Two-player board games that support a best-of-N match (room option `bestOf`)
const startupLogPath = path.join(__dirname, 'android-startup.log');

// Language packs
const SERVER_LANGS = {
  zh: require('./lang/server-zh'),
  en: require('./lang/server-en'),
  ja: require('./lang/server-ja'),
  ko: require('./lang/server-ko'),
  es: require('./lang/server-es'),
};
// The language a client asks for -> the pack for messages (`_msgLang`) and the language of words, questions
// and logs (`_lang`), which exist in Chinese and English only. Browsers turn Chinese into Traditional themselves.
function langOf(asked) {
  const id = typeof asked === 'string' && asked ? asked : 'zh';
  const msg = /^zh/i.test(id) ? 'zh' : Object.prototype.hasOwnProperty.call(SERVER_LANGS, id) ? id : 'en';
  return { _msgLang: msg, _lang: msg === 'zh' ? 'zh' : 'en', _hant: /^zh-hant$/i.test(id) };
}
// who: a room, or anything else that langOf() was spread into
function serverT(who, key) {
  const pack = SERVER_LANGS[(who && who._msgLang) || 'zh'];
  return pack[key] || SERVER_LANGS.en[key] || key;
}
// Names nobody chose: seat_player, seat_bot and seat_standin in the packs, with %s for the seat number or the name.
// Browsers show names as they are, so a Traditional Chinese room gets its own form here.
function seatName(who, key, what) {
  const text = serverT(who, key);
  return (who && who._hant ? text.replace('电脑', '電腦') : text).replace('%s', () => what);
}
const BOT_NAME = new RegExp('^(' + ['電腦%s'].concat(Object.values(SERVER_LANGS).map((l) => l.seat_bot)).join('|').replace(/%s/g, '\\d+') + ')$');
// Startup trace is only for Android crash triage (nodejs-mobile reports platform 'android');
// elsewhere it would append ~70 sync writes per start. GAMENEST_STARTUP_LOG=1 forces it on.
const STARTUP_LOG = process.platform === 'android' || process.env.GAMENEST_STARTUP_LOG === '1';
function logStep(message) {
  if (!STARTUP_LOG) return;
  try {
    fs.appendFileSync(startupLogPath, message + '\n');
  } catch (err) {}
}
logStep('[android-node] server.js require: express');
logStep('[android-node] server.js require: http');
logStep('[android-node] server.js require: ws');
logStep('[android-node] server.js require: os/path/fs/crypto');
logStep('[android-node] server.js require: startup-port');
const { getNextPort, isRecoverablePortError } = require('./startup-port');
const { createFinder } = require('./lan-peers');

const PORT = parseInt(process.env.PORT) || 3000;
const MAX_PORT_RETRIES = 5;
// Reconnect grace: 2 minutes mid-game, 5 minutes in the waiting room / after the game.
// GAMENEST_GRACE_SCALE shortens every grace period below (tests only).
const GRACE_SCALE = Number(process.env.GAMENEST_GRACE_SCALE) || 1;
const LOBBY_GRACE_MS = 300000 * GRACE_SCALE;
function disconnectGraceMs(room) {
  return room && room.phase === 'playing' ? 120000 * GRACE_SCALE : LOBBY_GRACE_MS;
}
// Someone who taps "leave" in a running game has this long to come back from a mis-tap.
const LEAVE_GRACE_MS = 10000 * GRACE_SCALE;
// A host who drops keeps the role this long while other people join (e.g. sending the invite from another app).
const HOST_GRACE_MS = 30000 * GRACE_SCALE;
// The table waits for one person: how long until the host is asked what to do with the seat
// (a bot plays on / remove them / wait). Away = connection lost or the page is in the background.
const AWAY_ASK_MS = 8000 * GRACE_SCALE;
const IDLE_ASK_MS = 20000 * GRACE_SCALE;
const IDLE_ASK_SLOW_MS = 60000 * GRACE_SCALE;
const BETWEEN_HANDS = /^(round_?end|matchEnd|settle|showdown|reveal|ended|continue_vote)$/i;
let activePort = PORT;

// Load game registry
const gameRegistry = Object.create(null);
const gamesDir = path.join(__dirname, 'games');
// Temporary startup isolation for Android crash triage.
// If this server boots with registries disabled, a specific module load is the culprit.
if (!process.env.ANDROID_SKIP_REGISTRY_LOAD) {
  fs.readdirSync(gamesDir).forEach(file => {
    if (file.endsWith('.js')) {
      logStep('[android-node] loading game module: ' + file);
      const mod = require(path.join(gamesDir, file));
      // Skip data/support files (e.g. drawguess-words.js word lists) that don't
      // implement the game-module interface. Registering them under `undefined`
      // made create_room crash when a stale/undefined game code reached the player.
      if (typeof mod.createState !== 'function' || typeof mod.handleMove !== 'function') return;
      gameRegistry[mod.name] = mod;
    }
  });
}

// Load bot registry
const botRegistry = Object.create(null);
const botsDir = path.join(__dirname, 'bots');
if (fs.existsSync(botsDir) && !process.env.ANDROID_SKIP_REGISTRY_LOAD) {
  fs.readdirSync(botsDir).forEach(file => {
    if (file.endsWith('.js')) {
      logStep('[android-node] loading bot module: ' + file);
      const mod = require(path.join(botsDir, file));
      botRegistry[mod.name] = mod;
    }
  });
}

logStep('[android-node] server.js require: qrcode');
const QRCode = require('qrcode');
logStep('[android-node] server.js require complete');

// 注册表为空 = 所有游戏都会报"无效的游戏类型"，但服务器照常启动。
// 这种静默失败极难排查（pkg 打包时 games/ 若不可 require 就会这样），必须显式报出来。
if (!process.env.ANDROID_SKIP_REGISTRY_LOAD) {
  const gameCount = Object.keys(gameRegistry).length;
  if (gameCount === 0) {
    console.error('[GameNest] FATAL: game registry is empty — no modules loaded from ' + gamesDir);
    console.error('[GameNest] Every create_room will fail. If this is a packaged build, the games/ directory is not requirable.');
  } else if (process.env.GAMENEST_DEBUG === '1') {
    console.log('[GameNest] loaded ' + gameCount + ' games, ' + Object.keys(botRegistry).length + ' bots');
  }
}

logStep('[android-node] server.js init express app');
const app = express();
// gzip text-based assets (HTML/CSS/JSON/JS). PNG/JPG/WebP are already compressed
// so the filter skips them to save CPU on every request.
const compression = require('compression');
app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) return false;
    return compression.filter(req, res);
  },
  threshold: 512, // only compress responses > 512 bytes
}));
// Static assets: keep no-cache for HTML shells (so clients pick up new JS/CSS),
// but allow short caching of versioned/hashed assets if added later.
app.use(express.static(path.join(__dirname, 'public'), {
  etag: true,
  lastModified: true,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-cache');
  },
}));

function roomShareUrl(req, room) {
  let host = req.get('Host') || 'localhost:3000';
  // Only a plain host[:port] is trusted; a crafted Host header falls back to localhost handling.
  if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host)) host = 'localhost:' + activePort;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    const lan = getShareableLanIPs()[0];
    if (lan) host = `${lan.ip}:${activePort}`;
  }
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return `${proto}://${host}/?room=${encodeURIComponent(room)}`;
}

app.get('/api/share-url', (req, res) => {
  const room = req.query.room;
  if (typeof room !== 'string' || !/^[A-Za-z0-9]{1,8}$/.test(room)) { res.status(400).json({ error: 'missing room' }); return; }
  res.json({ url: roomShareUrl(req, room) });
});

// QR code endpoint — generates QR with the host from the request
// Works on LAN (192.168.x.x:3000) and cloud (project.up.railway.app)
app.get('/qr', async (req, res) => {
  try {
    const room = req.query.room;
    if (typeof room !== 'string' || !/^[A-Za-z0-9]{1,8}$/.test(room)) { res.status(400).send('missing room'); return; }
    // Prefer a real LAN IP so the QR is scannable from a phone on the same WiFi.
    // When the requester came via localhost/127.0.0.1, using that Host makes the
    // QR point at the phone's own loopback — useless. Fall back to the first
    // shareable 192.168.x.x / 10.x.x.x address.
    const url = roomShareUrl(req, room);
    const png = await QRCode.toBuffer(url, { width: 256, margin: 2, color: { dark: '#1a1a1a', light: '#ffffff' } });
    res.set('Content-Type', 'image/png');
    res.send(png);
  } catch (e) {
    res.status(500).send('qr error');
  }
});

// Lightweight room existence check (used by lobby to verify resume banner)
app.get('/api/room-exists/:roomId', (req, res) => {
  const room = rooms.get(req.params.roomId);
  res.json({ exists: !!room });
});

// The lobby of the person at this device also lists rooms on other devices of the same Wi-Fi.
// Off on Linux (web hosts), which must never probe the network they sit in; GAMENEST_LAN_SCAN=1 turns
// it on there, 0 turns it off anywhere, and a list of host:port asks only those (tests).
const LAN_SCAN = process.env.GAMENEST_LAN_SCAN || (process.platform === 'linux' ? '0' : '1');
const lanFinder = LAN_SCAN === '0' ? null : createFinder({
  own: getShareableLanIPs, fixed: LAN_SCAN === '1' ? null : LAN_SCAN.split(','),
});
const LOOPBACK = /^(::1|(::ffff:)?127\.)/;
function atThisDevice(req) {
  return LOOPBACK.test(req.socket.remoteAddress || '') && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.get('Host') || '');
}

app.get('/api/nearby-rooms', async (req, res) => {
  const mine = openRooms();
  const others = lanFinder && atThisDevice(req) ? await lanFinder.rooms(req.query.now === '1').catch(() => []) : [];
  res.json({ rooms: mine.concat(others) });
});

// Which device has the room with this code? '' = this one (or nobody: joining then says so)
app.get('/api/find-room/:roomId', async (req, res) => {
  const id = req.params.roomId;
  const away = lanFinder && !rooms.has(id) && /^[A-Za-z0-9]{1,8}$/.test(id) && atThisDevice(req);
  res.json({ host: (away && await lanFinder.find(id).catch(() => null)) || '' });
});

// LAN room list: public waiting rooms with available slots
app.get('/api/rooms', (req, res) => {
  if (lanFinder) lanFinder.seen((req.socket.remoteAddress || '').replace(/^::ffff:/, ''));
  res.json({ rooms: openRooms() });
});

function openRooms() {
  const list = [];
  const now = Date.now();
  for (const [roomId, room] of rooms) {
    if (room.isPrivate) continue;
    if (room.phase === 'playing') continue;
    const botCount = room.bots ? room.bots.size : 0;
    const humanCount = room.players ? room.players.size : 0;
    const totalOccupied = humanCount + botCount;
    if (totalOccupied >= room.maxPlayers) continue;
    if (humanCount === 0) continue; // no human players (abandoned)
    const hostInfo = room.hostWS && room.players.get(room.hostWS);
    const gameMod = gameRegistry[room.game];
    list.push({
      roomId,
      game: room.game,
      gameName: gameMod ? gameMod.name : room.game,
      playerCount: totalOccupied,
      humanCount,
      maxPlayers: room.maxPlayers,
      hostName: hostInfo ? hostInfo.name : 'Host',
      phase: room.phase,
      createdAt: room.createdAt || now,
    });
  }
  return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// One seat's situation in a few words, for the Android app's notification while the host is in another
// app (RoomService.kt). Only this device may ask, with that seat's own token.
// What lies on the table for everyone to see: the last cards played, the pile's top card, the board cards.
function cardsOnTable(state) {
  const top = Array.isArray(state.discard) && state.discard[0];
  if (top && top.color) {
    return [{ color: state.currentColor || top.color, value: String(top.value) }];
  }
  const cards = (state.lastPlay && state.lastPlay.cards) || state.communityCards;
  return Array.isArray(cards) ? cards.filter((c) => c && c.rank).map((c) => {
    const joker = /^[SB]J/.test(c.id || ''); // the two jokers, under whatever name the game gives them
    return { rank: joker ? (c.id[0] === 'B' ? 'JOKER+' : 'JOKER') : String(c.rank), suit: joker ? '' : c.suit };
  }) : [];
}

// "Hand 2 of 5", for games that know how many there will be.
function roundOf(state) {
  if (Number.isInteger(state.holeIndex)) return { n: state.holeIndex + 1, of: 9 };
  const n = state.currentRound || (Number.isInteger(state.roundIndex) ? state.roundIndex + 1 : state.round);
  return Number.isInteger(n) && n > 0 && state.totalRounds > 1 && n <= state.totalRounds ? { n, of: state.totalRounds } : null;
}

app.get('/api/seat-status', (req, res) => {
  const ip = req.socket.remoteAddress || '';
  const token = req.get('x-seat-token');
  if (!LOOPBACK.test(ip) || !token) return res.status(404).json({ error: 'not found' });
  for (const [roomId, room] of rooms) {
    const info = [...room.players.values()].find((p) => p.resumeToken === token);
    const standIn = info ? null : [...room.bots.entries()].find(([, b]) => b.standIn && b.standIn.resumeToken === token);
    if (!info && !standIn) continue;
    const seat = info ? (info.spectator ? -1 : info.index) : standIn[0];
    const gameMod = gameRegistry[room.game];
    const over = room.phase === 'playing' && room.state && !isGameRunning(room);
    const phase = room.phase !== 'playing' ? 'waiting' : over ? 'over' : 'playing';
    const seats = [...room.players.values()].filter((p) => !p.spectator).map((p) => ({ index: p.index, name: p.name, avatar: p.avatar }))
      .concat([...room.bots.entries()].map(([index, b]) => ({ index, name: b.name, avatar: b.avatar, bot: true })))
      .sort((a, b) => a.index - b.index);
    // Games where several may act at once can hide who they are waiting for (werewolf at night)
    let turn = -1;
    if (phase === 'playing' && typeof gameMod.getPendingActors !== 'function' && !gameMod.realtime) {
      try { turn = getCurrentActor(room.state, gameMod); } catch (e) { /* no turn owner */ }
    }
    return res.json({
      roomId, game: room.game, phase, seats, seat, maxPlayers: room.maxPlayers,
      turn: Number.isInteger(turn) ? turn : -1,
      yourTurn: seat >= 0 && !gameMod.realtime && isYourTurn(room, gameMod, seat),
      msLeft: phase === 'playing' && room._phaseDeadline ? Math.max(0, room._phaseDeadline - Date.now()) : 0,
      cards: phase === 'playing' ? cardsOnTable(room.state) : [],
      round: phase === 'playing' ? roundOf(room.state) : null,
    });
  }
  res.status(404).json({ error: 'not found' });
});

app.get('/network-info', (req, res) => {
  const lanURLs = getShareableLanIPs().map(({ name, ip }) => ({
    name,
    ip,
    url: `http://${ip}:${activePort}/`,
  }));
  res.json({
    port: activePort,
    localURL: `http://localhost:${activePort}/`,
    lanURLs,
  });
});

// 调试接口默认关闭：/api/debug/room/:id 会 dump 原始 state（绕过 playerView，
// 暴露所有玩家手牌），forceWin 还能直接改判胜负。本地排查用 GAMENEST_DEBUG=1 node server.js 开启。
const DEBUG_API = process.env.GAMENEST_DEBUG === '1';
app.use('/api/debug', (req, res, next) => {
  if (!DEBUG_API) return res.status(404).json({ error: 'not found' });
  next();
});

// Debug: list active rooms (no sensitive hand data)
app.get('/api/debug/rooms', (req, res) => {
  const list = [];
  for (const [id, room] of rooms) {
    list.push({
      id,
      game: room.game,
      phase: room.state && room.state.phase,
      playerCount: room.players.size,
      botCount: room.bots ? room.bots.size : 0,
      winners: room.state && room.state.winners,
      cumulativeScore: room.state && room.state.cumulativeScore,
      roundNumber: room.state && room.state.roundNumber,
    });
  }
  res.json({ rooms: list });
});

// Debug: dump full room state for a given roomId (includes hands & scoring)
app.get('/api/debug/room/:roomId', (req, res) => {
  const room = rooms.get(req.params.roomId);
  if (!room) return res.json({ error: 'room not found' });
  const state = room.state;
  const gameMod = gameRegistry[room.game];
  const dump = {
    id: room._roomId,
    game: room.game,
    phase: state.phase,
    currentPlayer: state.currentPlayer,
    winners: state.winners,
    winner: state.winner,
    winInfo: state.winInfo,
    cumulativeScore: state.cumulativeScore,
    roundNumber: state.roundNumber,
    dealerIndex: state.dealerIndex,
    deckCount: state.deck ? state.deck.length : (state.wall ? state.wall.length : 0),
    wall: state.wall ? state.wall.length : undefined,
    drawn: state.drawn,
    voidSuit: state.voidSuit || [],
    _winSelfDraw: state._winSelfDraw,
    hands: state.hands,
    melds: state.melds,
    discards: state.discards,
    lastDiscard: state.lastDiscard,
  };
  // Attach per-winner score breakdown if winners exist
  if (gameMod && gameMod.calculateScore && state.winners && state.winners.length > 0) {
    dump.winnerScores = {};
    for (const w of state.winners) {
      try {
        dump.winnerScores[w] = gameMod.calculateScore(state, w);
      } catch (e) {
        dump.winnerScores[w] = { error: e.message };
      }
    }
  }
  if (state.winInfo) dump.winInfo = state.winInfo;
  res.json(dump);
});

// Debug: force win for player 0 (摆必赢，验积分板加分)
app.post('/api/debug/room/:roomId/forceWin', express.json(), (req, res) => {
  const room = rooms.get(req.params.roomId);
  if (!room) return res.json({ error: 'room not found' });
  const state = room.state;
  try {
    if (!state || (room.game !== 'mahjong-sichuan' && room.game !== 'mahjong-cantonese')) return res.json({ error: 'not mahjong' });
    const isCantonese = !!state.wall; // 广东有 wall，四川有 deck/voidSuit
    if (!isCantonese) {
      // 四川必赢：1w2w3w 4w5w6w 7w8w9w 1t1t1t 2t2t (清一色+碰) 缺 tong，非血战一胡即结束以验积分
      function T(k,n,id){ return {k,n,id}; }
      state.hands[0]=[
        T('wan',1,901),T('wan',2,902),T('wan',3,903),
        T('wan',4,904),T('wan',5,905),T('wan',6,906),
        T('wan',7,907),T('wan',8,908),T('wan',9,909),
        T('tiao',1,910),T('tiao',1,911),T('tiao',1,912),
        T('tiao',2,913),T('tiao',2,914),
      ];
      // 定缺已完成，缺 tong，且手牌不含 tong 才能胡
      for(let i=0;i<state.hands.length;i++) state.voidSuit[i]='tong';
      state._bloodBattle=false;
      state.phase='play'; state.currentPlayer=0; state.drawn=state.hands[0][13].id;
      const mod=require('./games/mahjong-sichuan');
      const err=mod.handleMove({type:'win'}, state, 0);
      if(err) return res.json({ error: err, state });
      checkRoundEnd(room);
      broadcastGameView(room);
      return res.json({ ok:true, winners: state.winners, winner: state.winner, winInfo: state.winInfo, cumulativeScore: state.cumulativeScore, phase: state.phase, roundScores: state._lastRoundScores });
    } else {
      // 广东必赢：123m456m789m 222s 11s + 自摸
      const core=require('./games/lib/mahjong-core');
      let _tid=9000;
      function CT(k,n){ return {k,n,id:k+n+'#'+(_tid++)};}
      function hand(str){
        const tiles=[]; let nums='';
        for(const ch of str){ if(ch>='0'&&ch<='9'){nums+=ch; continue;} let k;
          if(ch==='m') k='wan'; else if(ch==='s') k='tiao'; else if(ch==='p') k='tong'; else continue;
          for(const n of nums) tiles.push(CT(k, parseInt(n))); nums='';
        } return tiles;
      }
      state.hands[0]=hand('1m 2m 3m 4m 5m 6m 7m 8m 9m 2s 2s 2s 1s 1s');
      state.phase='play'; state.currentPlayer=0; state.hasDrawn=true; state.drawn=state.hands[0][13].id;
      const mod=require('./games/mahjong-cantonese');
      const err=mod.handleMove({type:'win'}, state, 0);
      if(err) return res.json({ error: err, state });
      checkRoundEnd(room);
      broadcastGameView(room);
      return res.json({ ok:true, winner: state.winner, winInfo: state.winInfo, cumulativeScore: state.cumulativeScore, phase: state.phase });
    }
  } catch(e){ return res.json({ error: e.message, stack: e.stack }); }
});

logStep('[android-node] server.js init http/ws server');
const server = http.createServer(app);
// The server can be reachable from the internet, and every game message fans out to the whole room.
// maxPayload: the biggest legitimate message is a whisper-mode drawing sent whole (~250KB for a dense 90s
// drawing); ws closes the connection on anything larger (default would be 100MB).
const WS_MAX_PAYLOAD = 1024 * 1024;
// Per-connection token bucket. Normal play peaks around 20 msg/s (drawguess streams strokes every 50ms) plus
// short bursts (suika merge chains), so the bucket allows a 200-message burst refilled at 50/s. Messages
// over the limit are dropped; a client that keeps flooding after that is disconnected.
const WS_BURST = 200;
const WS_REFILL_PER_SEC = 50;
const WS_MAX_DROPPED = 200;
const wss = new WebSocketServer({ server, maxPayload: WS_MAX_PAYLOAD });

function createRateLimiter(now) {
  let tokens = WS_BURST;
  let last = now;
  let dropped = 0;
  // Returns 'ok', 'drop' or 'close'
  return function take(t) {
    tokens = Math.min(WS_BURST, tokens + (t - last) * WS_REFILL_PER_SEC / 1000);
    last = t;
    if (tokens >= 1) {
      tokens--;
      if (tokens >= WS_BURST / 2) dropped = 0; // recovered: forgive earlier drops
      return 'ok';
    }
    dropped++;
    return dropped > WS_MAX_DROPPED ? 'close' : 'drop';
  };
}
wss.on('error', (err) => {
  if (isRecoverablePortError(err)) return;
  console.error('WebSocket server error:', err.message);
});

// WebSocket keep-alive heartbeat: every 30s ping all clients,
// terminate any that didn't respond within the interval.
// This survives Railway's 5-minute idle proxy timeout.
const wssHeartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws._isAlive === false) return ws.terminate();
    ws._isAlive = false;
    try { ws.ping(); } catch (e) { /* already closed */ }
  });
}, 30000);
wss.on('close', () => clearInterval(wssHeartbeat));

// ---- Room & Game Management ----
const rooms = new Map();

// Short memorable room IDs: 3-4 char alphanumeric, easy to type & share
function generateRoomId(minLen) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  const len = minLen || (Math.random() < 0.5 ? 3 : 4);
  for (let i = 0; i < len; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

function createRoom(ws, gameType, lang) {
  const gameMod = gameRegistry[gameType];
  if (!gameMod) { return null; }
  let initialState;
  try {
    initialState = gameMod.createState();
  } catch (e) {
    // A single bad/misconfigured state factory must not crash the whole server.
    console.error('createState failed for game "' + gameType + '":', e && e.message);
    return null;
  }
  // Never overwrite a live room; after many collisions fall back to longer IDs.
  let roomId = generateRoomId();
  for (let tries = 0; rooms.has(roomId); tries++) roomId = generateRoomId(tries > 20 ? 5 : 0);
  const room = {
    game: gameType,
    maxPlayers: gameMod.maxPlayers,
    ...langOf(lang),
    players: new Map(),
    bots: new Map(),
    state: initialState,
    hostWS: ws,
    _roomId: roomId,
    _cleanupTimer: null,
    _botTimer: null,
    _realtimeTimer: null,
    // Lobby phase system
    phase: 'lobby',            // 'lobby' | 'ready' | 'playing'
    readyPlayers: new Set(),   // Set of player indices that are ready
    options: {},               // Game-specific options (e.g. requireBreak)
    isPrivate: false,
    createdAt: Date.now(),
  };
  room.players.set(ws, { name: seatName(room, 'seat_player', 1), index: 0, avatar: freeAvatar(room), resumeToken: crypto.randomUUID(), disconnectedAt: null });
  rooms.set(roomId, room);
  return { roomId, room };
}

// An AI client opens its rooms in English. The first person to come in brings the language of the words,
// questions and messages; bots that still have their first name get it in that language too.
function speakLike(room, lang) {
  if (!room._openedByAgent) return;
  room._openedByAgent = false;
  for (const [idx, bot] of room.bots) {
    if (bot.name === seatName(room, 'seat_bot', idx + 1)) bot.name = seatName(lang, 'seat_bot', idx + 1);
  }
  Object.assign(room, lang);
}

function sendToRoom(room, data, excludeWs) {
  const payload = JSON.stringify(data);
  for (const client of room.players.keys()) {
    if (client !== excludeWs && client.readyState === 1) {
      client.send(payload);
    }
  }
}

function broadcastRoom(room, data) {
  sendToRoom(room, data, null);
}

function broadcastHostChanged(room) {
  const info = room.hostWS && room.players.get(room.hostWS);
  if (info) broadcastRoom(room, { type: 'host_changed', hostIndex: info.index, name: info.name });
}

// Illustrated avatar ids (public/js/ui/avatar.js). A new seat gets a random one nobody in the room has.
const AVATAR_IDS = Array.from({ length: 20 }, (_, i) => 'a' + String(i + 1).padStart(2, '0'));
function freeAvatar(room) {
  const taken = new Set([...room.players.values()].map((info) => info.avatar));
  const free = AVATAR_IDS.filter((id) => !taken.has(id));
  const pool = free.length ? free : AVATAR_IDS;
  return pool[Math.floor(Math.random() * pool.length)];
}

const EMOTE_COOLDOWN_MS = 1500;
const EMOTE_IDS = new Set([
  'e_laugh', 'e_clap', 'e_thumbsup', 'e_sweat',
  'e_fire', 'e_think', 'e_heart', 'e_cry',
  'p_good_hand', 'p_hurry', 'p_wait', 'p_rematch',
  'p_nice', 'p_haha', 'p_oops', 'p_thanks',
]);

// Make `name` unique among the room's other humans and bots by appending 2, 3, ...
function uniqueRoomName(room, ws, name) {
  const taken = new Set();
  for (const [client, info] of room.players) if (client !== ws) taken.add(info.name);
  if (room.bots) for (const [, bot] of room.bots) taken.add(bot.name);
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) {
    const suffix = String(n);
    const cand = name.slice(0, 8 - suffix.length) + suffix;
    if (!taken.has(cand)) return cand;
  }
}

// Fewest seats (people + bots) the game can start with; the waiting room greys out Start below it
function minPlayersOf(room) {
  const mod = gameRegistry[room.game];
  return (mod && mod.minPlayers) || 2;
}

// The waiting room offers the "nightmare" level only when the game's bot has one
function hasNightmareBot(room) {
  const mod = botRegistry[room.game];
  return !!(mod && mod.nightmare);
}

function roomPlayersList(room) {
  const list = [];
  for (const [client, info] of room.players) {
    if (info.spectator) continue; // watching this game; listed by roomSpectatorsList
    const isHost = room.players.get(room.hostWS) === info;
    list.push({
      name: info.name,
      index: info.index,
      isBot: false,
      avatar: info.avatar || '😊',
      ready: room.readyPlayers.has(info.index),
      isHost,
      connected: client.readyState === 1,
    });
  }
  if (room.bots) {
    for (const [index, bot] of room.bots) {
      list.push({
        name: bot.name,
        index,
        isBot: true,
        avatar: bot.avatar || '🤖',
        ready: true,
        isHost: false,
        botDifficulty: bot.botDifficulty || null,
      });
    }
  }
  list.sort((a, b) => a.index - b.index);
  return list;
}

// Someone who joins while a game is running watches it and sits down for the next one. For
// everything game-related they use seat -1, so they never act for (or see the hidden view of)
// a real seat, even when the seat number they will get next game belongs to someone who left.
function gameSeat(info) {
  return info && info.spectator ? -1 : info.index;
}

function roomSpectatorsList(room) {
  const list = [];
  for (const [, info] of room.players) {
    if (info.spectator) list.push({ name: info.name, avatar: info.avatar || '😊' });
  }
  return list;
}

// Next host: a connected seated player first; a spectator only when nobody else is connected
// (a spectator host has no host controls until they are seated).
// Among several, someone looking at the page goes first; then it is a draw.
function pickNewHost(room, not) {
  const here = [...room.players].filter(([client, info]) => client !== not && client.readyState === 1 && !info._left);
  const rank = ([client, info]) => (info.spectator ? 4 : 0) + (client._agent ? 2 : 0) + (info.hiddenAt ? 1 : 0);
  const best = Math.min(...here.map(rank));
  const draw = here.filter((e) => rank(e) === best);
  return draw.length ? draw[Math.floor(Math.random() * draw.length)][0] : null;
}

// ---- The table waits for someone ----

// Seats of people the game cannot go on without right now.
function waitedSeats(room, gameMod) {
  if (!gameMod || !isGameRunning(room) || BETWEEN_HANDS.test(room.state.phase || '')) return [];
  const people = new Map();
  for (const [ws, info] of room.players) if (!info.spectator) people.set(info.index, { ws, info });
  let seats;
  if (gameMod.realtime) seats = [...people.keys()].filter((i) => people.get(i).info.disconnectedAt);
  else {
    try {
      seats = typeof gameMod.getPendingActors === 'function' ? gameMod.getPendingActors(room.state) || [] : [getCurrentActor(room.state, gameMod)];
    } catch (e) { return []; }
  }
  return seats.filter((i) => people.has(i)).map((i) => people.get(i));
}

function closeSeatAsk(room) {
  const ask = room._ask;
  room._ask = null;
  if (ask && ask.ws.readyState === 1) ask.ws.send(JSON.stringify({ type: 'seat_waiting_over', index: ask.index }));
}

function handHostTo(room, ws) {
  room.hostWS = ws;
  broadcastHostChanged(room);
  if (room.phase !== 'playing') broadcastRoom(room, { type: 'room_update', phase: room.phase, players: roomPlayersList(room) });
}

function checkWaiting(room) {
  const now = Date.now();
  const host = room.players.get(room.hostWS);
  const hostGoneMs = host && host.disconnectedAt ? now - host.disconnectedAt : 0;
  if (hostGoneMs > (isGameRunning(room) ? AWAY_ASK_MS : HOST_GRACE_MS)) {
    const next = pickNewHost(room);
    if (next && !room.players.get(next).spectator) handHostTo(room, next);
  }

  if (room._waitState !== room.state) { room._waitState = room.state; room._waitSince = new Map(); room._patient = new Set(); }
  const gameMod = gameRegistry[room.game];
  const waited = waitedSeats(room, gameMod);
  const since = room._waitSince;
  for (const i of since.keys()) if (!waited.some((w) => w.info.index === i)) since.delete(i);
  for (const w of waited) if (!since.has(w.info.index)) since.set(w.info.index, now);

  let found = null;
  if (waited.length) {
    // With a turn timer, or while several people think at once, only someone who is gone counts
    const timed = typeof gameMod.getPhaseDeadline === 'function' && gameMod.getPhaseDeadline(room.state) > 0;
    for (const w of waited) {
      const i = w.info.index;
      const factor = room._patient.has(i) || w.ws._agent ? 3 : 1; // the host chose to wait for them, or an AI that thinks slowly
      const gone = w.info.disconnectedAt || w.info.hiddenAt;
      const ms = now - since.get(i);
      const idleMs = (gameMod && gameMod.slow ? IDLE_ASK_SLOW_MS : IDLE_ASK_MS) * factor;
      if (gone && Math.min(ms, now - gone) >= AWAY_ASK_MS * factor) found = { ...w, ms, idleMs, reason: 'away' };
      else if (!timed && !gameMod.realtime && waited.length === 1 && ms >= idleMs) found = { ...w, ms, idleMs, reason: 'idle' };
      if (found) break;
    }
  }
  if (!found) { closeSeatAsk(room); return; }

  const index = found.info.index;
  if (room._nudged !== since.get(index) && found.reason === 'idle' && found.ws.readyState === 1) {
    room._nudged = since.get(index);
    found.ws.send(JSON.stringify({ type: 'seat_nudge' }));
  }
  const boss = room.players.get(room.hostWS);
  const own = room.hostWS === found.ws;
  if (!boss || own || boss.hiddenAt || room.hostWS._agent || room.hostWS.readyState !== 1) {
    // The host cannot answer. They get a little longer than the others before the role moves on.
    const next = pickNewHost(room, found.ws);
    const patience = own && found.reason === 'idle' ? found.idleMs * 2 : IDLE_ASK_MS;
    if (!next || room.players.get(next).spectator || next._agent || found.ms < patience) { closeSeatAsk(room); return; }
    handHostTo(room, next);
  }
  if (room._ask && room._ask.index === index && room._ask.ws === room.hostWS) return;
  closeSeatAsk(room);
  room._ask = { index, ws: room.hostWS };
  room.hostWS.send(JSON.stringify({ type: 'seat_waiting', index, name: found.info.name, reason: found.reason,
    seconds: Math.round(found.ms / GRACE_SCALE / 1000), canBot: !!standInModule(room) }));
}

setInterval(() => {
  for (const room of rooms.values()) {
    try { checkWaiting(room); } catch (e) { console.error('[checkWaiting]', room.game, e && e.message); }
  }
}, Math.max(20, 1000 * GRACE_SCALE)).unref();

// The host's answer: a bot plays the seat on. Lent to it, the player can come back any time; removed, not.
function giveSeatAway(room, ws, info, removed) {
  if (info._disconnectTimer) clearTimeout(info._disconnectTimer);
  const here = ws.readyState === 1 && !info._left;
  if (!info.disconnectedAt) info.disconnectedAt = Date.now();
  if (removed) (room._removed = room._removed || new Set()).add(info.resumeToken);
  expireSeat(room, room._roomId, ws, info, removed);
  if (!here) return;
  if (!removed) { ws.send(JSON.stringify({ type: 'seat_lent' })); return; }
  ws.send(JSON.stringify({ type: 'kicked', reason: serverT(room, 'kicked_by_host') }));
  setTimeout(() => { try { ws.close(); } catch (e) {} }, 120);
}

// A new game is starting (or the room went back to waiting): spectators take their seats
// (in a full room that is the seat a stand-in bot was keeping warm).
function seatSpectators(room) {
  for (const [client, info] of room.players) {
    if (!info.spectator) continue;
    info.spectator = false;
    room.bots.delete(info.index);
    if (client.readyState === 1) client.send(JSON.stringify({ type: 'player_index_updated', playerIndex: info.index, spectator: false }));
  }
}

function getCurrentActor(state, gameMod) {
  if (gameMod && gameMod.getCurrentActor) return gameMod.getCurrentActor(state);
  return state.currentPlayer;
}

function skipDisconnectedTurn(room) {
  const state = room && room.state;
  if (!state) return false;
  // These never skip a seat: a stand-in takes it over when the grace runs out (expireSeat).
  if (standInModule(room)) return false;
  const gameMod = gameRegistry[room.game];
  const cp = getCurrentActor(state, gameMod);
  if (!Number.isInteger(cp)) return false;
  if (cp < 0) return false; // no turn owner yet (e.g. choosing phase)

  // A player only counts as gone once the reconnect grace has run out: a phone that locks for a
  // few seconds must keep its turn (and its freshly drawn tiles / open claim window).
  const now = Date.now();
  const active = new Set();
  for (const [, info] of room.players) {
    if (info.spectator) continue;
    if (!info.disconnectedAt || now - info.disconnectedAt < disconnectGraceMs(room)) active.add(info.index);
  }
  for (const index of room.bots.keys()) active.add(index);
  if (active.has(cp) || active.size === 0) return false;
  // A custom-actor game we cannot advance for: leave the state alone.
  if (gameMod && gameMod.getCurrentActor && !gameMod.setCurrentActor) return false;

  const seatCount = Number.isInteger(state._playerCount) && state._playerCount > 0
    ? state._playerCount
    : (Array.isArray(state.hands) && state.hands.length
      ? state.hands.length
      : Math.max(1, room.maxPlayers || 0, ...active));
  for (let offset = 1; offset <= seatCount; offset++) {
    const candidate = (cp + offset) % seatCount;
    if (active.has(candidate)) {
      // Update whichever field the game uses for current actor
      if (gameMod && gameMod.getCurrentActor) {
        gameMod.setCurrentActor(state, candidate, active);
      } else {
        state.currentPlayer = candidate;
      }
      return true;
    }
  }
  return false;
}

// Names/avatars end up in client innerHTML: keep only plain strings without markup or control chars.
function sanitizeText(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/[<>&"'`\u0000-\u001f\u007f]/g, '').trim();
}

// Games that set usesAbsentSeats let the table go on when a certain player is away: keep the list of
// seats that have neither a bot nor a connected player in their state.
function syncAbsentSeats(room) {
  const s = room.state;
  const gameMod = gameRegistry[room.game];
  if (!s || !gameMod || !gameMod.usesAbsentSeats) return false;
  const here = new Set(room.bots.keys());
  for (const info of room.players.values()) if (!info.spectator && !info.disconnectedAt) here.add(info.index);
  s._absentSeats = [];
  for (let i = 0; i < (s._playerCount || 0); i++) if (!here.has(i)) s._absentSeats.push(i);
  return true;
}

// Someone dropped, left or came back while such a game is running: show it to the table.
function announceAbsentSeats(room) {
  if (room.phase === 'playing' && !isGameOver(room.state) && syncAbsentSeats(room)) broadcastGameView(room);
}

// The state a given seat is allowed to see (hidden info filtered by the game module).
function viewFor(room, index) {
  const gameMod = gameRegistry[room.game];
  if (!room.state || !gameMod || index === undefined || index === null) return room.state;
  syncAbsentSeats(room);
  if (gameMod.playerView) {
    // A throwing view (e.g. on a not-yet-initialised state) must not crash the whole server.
    // Return null rather than the raw state so hidden info never leaks.
    try { return gameMod.playerView(room.state, index); }
    catch (e) { console.error('[playerView]', room.game, e.message); return null; }
  }
  return room.state;
}

// Count a finished game toward the room's match exactly once.
function tallyMatch(room) {
  const s = room.state;
  if (!room.match || !s || s.winner == null || s._matchCounted) return;
  s._matchCounted = true;
  matchLib.recordResult(room.match, s.winner);
}

// People and bots of the running game, with their seats (spectators do not play).
function seatedList(room) {
  const list = [];
  for (const info of room.players.values()) if (!info.spectator) list.push({ seat: info.index, who: info, bot: false });
  for (const [seat, bot] of room.bots) list.push({ seat, who: bot, bot: true });
  return list;
}

function nightViewOf(room) {
  return nightLib.nightView(room.night, seatedList(room));
}

// Write a finished game on the room's score sheet, exactly once. A best-of-N match counts as one game.
function tallyNight(room) {
  const s = room.state;
  if (!s || s._nightCounted || room.phase !== 'playing') return false;
  const seats = seatedList(room);
  if (seats.length < 2) return false; // playing alone is no contest
  const seatCount = Number.isInteger(s._playerCount) && s._playerCount > 0 ? s._playerCount : seats.length;
  let winners = nightLib.winnerSeats(room.game, s, seatCount);
  if (!winners) return false;
  if (room.match && room.match.bestOf > 1) {
    if (!room.match.over) return false;
    winners = room.match.winner >= 0 ? [room.match.winner] : [];
  }
  s._nightCounted = true;
  room.night = room.night || nightLib.createNight();
  nightLib.record(room.night, room.game, winners, seats);
  planLib.finishStep(room.plan, room.game, room.night.log[0].winners, room.night);
  return true;
}

// Everybody's wish for the next game: { gameId: [names] }
function votesOf(room) {
  const votes = {};
  for (const info of room.players.values()) if (info.vote) (votes[info.vote] = votes[info.vote] || []).push(info.name);
  return votes;
}

function clearVotes(room) {
  for (const info of room.players.values()) info.vote = null;
}

// Drop the running game and put everybody back in the waiting room.
function backToWaitingRoom(room) {
  room.phase = 'lobby';
  room.readyPlayers = new Set();
  room.state = null;
  clearAllRoomTimers(room);
  seatSpectators(room);
  // Back in the waiting room a stand-in has nothing to keep: free the seat for a person
  for (const [index, bot] of room.bots) if (bot.standIn) room.bots.delete(index);
}

// Same people, same room number, another game. Returns null or an error key.
function peopleHere(room) {
  return Array.from(room.players).filter(([client, info]) => client.readyState === 1 && !info._left).length;
}

function clearNight(room) {
  room.night = null;
  for (const s of seatedList(room)) s.who.nightId = null;
}

// Tell everybody, seat by seat, that the room plays something else now.
function announceGame(room) {
  const game = room.game;
  for (const [client, info] of room.players) {
    if (client.readyState !== 1) continue;
    client.send(JSON.stringify({ type: 'game_changed', roomId: room._roomId, game, maxPlayers: room.maxPlayers,
      minPlayers: minPlayersOf(room), botNightmare: hasNightmareBot(room), playerIndex: info.index,
      players: roomPlayersList(room), spectator: false, spectators: [], state: viewFor(room, info.index), match: null,
      phase: room.phase, options: room.options, isPrivate: !!room.isPrivate, night: nightViewOf(room), plan: room.plan || null }));
  }
}

function changeGame(room, game) {
  const mod = gameRegistry[game];
  const state = mod.createState(); // a broken game module must fail before anything is touched
  if (peopleHere(room) > mod.maxPlayers) return 'too_many_for_game';
  backToWaitingRoom(room);
  // People who are away keep their seat only as long as there is one
  for (const [client, info] of Array.from(room.players)) {
    if (room.players.size <= mod.maxPlayers) break;
    if (client.readyState === 1 && !info._left) continue;
    if (info._disconnectTimer) clearTimeout(info._disconnectTimer);
    room.players.delete(client);
  }
  const botSeats = Array.from(room.bots.keys()).sort((a, b) => b - a);
  while (botSeats.length && (!botRegistry[game] || botRegistry[game].simOnly || room.players.size + room.bots.size > mod.maxPlayers)) room.bots.delete(botSeats.shift());
  room.game = game;
  room.maxPlayers = mod.maxPlayers;
  room.state = state;
  room.match = null;
  room.options = room.isPrivate ? { isPrivate: true } : {}; // the host's page sends their saved options again
  clearVotes(room);
  compactSeats(room);
  for (const [index, bot] of room.bots) {
    const nb = moveBot(room, bot, index); // the new game's bot under the old name
    if (nb.botDifficulty === 'nightmare' && !hasNightmareBot(room)) nb.botDifficulty = 'hard';
    room.bots.set(index, nb);
  }
  return null;
}

// Start a new match on game start, or when the previous match has finished.
function ensureMatch(room, fresh) {
  if (!gameRegistry[room.game].match) { room.match = null; return; }
  if (fresh || !room.match || room.match.over) room.match = matchLib.createMatch(room.options.bestOf);
}

// Bots remember their seat from createBot(), so moving one to another seat means rebuilding it.
function moveBot(room, bot, seat) {
  const botMod = botRegistry[room.game];
  if (!botMod) return bot;
  const nb = botMod.createBot(seat);
  nb.name = bot.name;
  nb.avatar = bot.avatar;
  nb.botDifficulty = bot.botDifficulty || null;
  nb.standIn = bot.standIn;
  nb.nightId = bot.nightId;
  return nb;
}

// Between games of a match the two seats swap, so the first move alternates.
function swapMatchSeats(room) {
  for (const info of room.players.values()) info.index = 1 - info.index;
  if (room.bots && room.bots.size) {
    const old = Array.from(room.bots);
    room.bots = new Map();
    for (const [idx, bot] of old) room.bots.set(1 - idx, moveBot(room, bot, 1 - idx));
  }
  room.readyPlayers = new Set(Array.from(room.readyPlayers, i => 1 - i));
  room.match.wins.reverse();
  for (const [client, info] of room.players) {
    if (client.readyState === 1) client.send(JSON.stringify({ type: 'player_index_updated', playerIndex: info.index }));
  }
}

function broadcastGameView(room, msgType) {
  const t = msgType || 'game_state';
  const gameMod = gameRegistry[room.game];
  const players = roomPlayersList(room);
  const spectators = roomSpectatorsList(room);
  tallyMatch(room);
  if (tallyNight(room)) broadcastRoom(room, { type: 'night_update', night: nightViewOf(room), plan: room.plan || null });
  const match = room.match || null;
  if (!gameMod) return;
  for (const [client, info] of room.players) {
    if (client.readyState === 1) {
      const seat = gameSeat(info);
      client.send(JSON.stringify({ type: t, state: viewFor(room, seat), players, spectators, spectator: !!info.spectator,
        match, yourTurn: seat >= 0 && isYourTurn(room, gameMod, seat) }));
    }
  }
}

// True when this seat can act right now (turn owner or one of the pending simultaneous actors).
function isYourTurn(room, gameMod, index) {
  try {
    const state = room.state;
    if (!isGameRunning(room)) return false;
    if (getCurrentActor(state, gameMod) === index) return true;
    if (typeof gameMod.getPendingActors === 'function') return (gameMod.getPendingActors(state) || []).includes(index);
  } catch (e) { /* hidden or half-built state: no cue */ }
  return false;
}

function applyRuntimeState(room, totalPlayers) {
  const s = room.state;
  s._playerCount = totalPlayers;
  s._realPlayerCount = room.players.size;
  s._hasBots = room.bots && room.bots.size > 0;
  s._options = { ...room.options };
  s._lang = room._lang || 'zh';
  s._wordLang = room._msgLang || s._lang; // games/lib/word-langs.js
}

// Per-bot difficulty override: never mutate room.state._options, which stays the room default.
function stateForBot(room, seat) {
  const bot = room && room.bots && room.bots.get(seat);
  const diff = bot && bot.botDifficulty;
  if (!diff || !room.state) return room.state;
  return { ...room.state, _options: { ...(room.state._options || {}), difficulty: diff } };
}

function clearAllRoomTimers(room) {
  clearTimeout(room._botTimer);
  clearTimeout(room._phaseTimer);
  room._bsPlacing = false;
  room._tfBotState = null;
  room._phaseDeadline = 0;
  room._phaseBotStuck = null;
  if (room._phaseBotTimers) {
    for (const h of room._phaseBotTimers) clearTimeout(h);
    room._phaseBotTimers = [];
  }
  if (room._phaseBotPending) room._phaseBotPending.clear();
  stopRealtimeGame(room);
  if (room._tfBotTimers) {
    for (const h of room._tfBotTimers) clearTimeout(h);
    room._tfBotTimers = [];
  }
}

// A round is over but the match goes on (mahjong): the module adds up the points, everyone gets a summary.
// Returns true while the table waits for the next round.
function checkRoundEnd(room) {
  const gameMod = room && room.state && gameRegistry[room.game];
  if (!gameMod || !gameMod.roundEnd || room.state.phase !== 'over') return false;
  const summary = gameMod.roundEnd(room.state);
  if (summary) broadcastRoom(room, Object.assign({ type: 'round_end' }, summary));
  return true;
}

function scheduleTwentyFourBots(room) {
  if (!room.bots || room.bots.size === 0) return;
  const state = room.state;
  // Every human move re-enters here: each bot gets one answer timer per round, not one per move.
  const round = state.currentRound || 0;
  if (room._tfBotState === state && room._tfBotRound === round) return;
  room._tfBotState = state;
  room._tfBotRound = round;
  for (const [idx, bot] of room.bots) {
    const realCount = room.state._realPlayerCount || room.players.size;
    const delay = realCount < 3
      ? 20000 + Math.random() * 10000   // 1-2 real players: 20~30s
      : 30000 + Math.random() * 10000;  // 3+ real players: 30~40s
    const attempt = (retries, wait) => {
      // Tracked so clearAllRoomTimers can cancel them (round change, restart, return to lobby).
      const handle = setTimeout(() => {
        if (room._tfBotTimers) room._tfBotTimers = room._tfBotTimers.filter(h => h !== handle);
        if (!rooms.has(room._roomId) || room.state !== state || (state.currentRound || 0) !== round || room.bots.get(idx) !== bot) return;
        if (room.state.phase !== 'playing') {
          // round hasn't started yet — retry once after a short wait
          if (retries > 0) attempt(retries - 1);
          return;
        }
        try {
          const moveData = bot.getMove(stateForBot(room, idx));
          if (!moveData.expression) { attempt(3, 10000 + Math.random() * 5000); return; } // gave up this time: retry later
          const gameMod = gameRegistry[room.game];
          const err = gameMod.handleMove(moveData, room.state, idx);
          if (err) { console.error('24 Bot error:', err); return; }
          broadcastGameView(room, 'game_state');
        } catch(e) { console.error('24 Bot exception:', e.message); }
      }, retries === 3 ? wait : 300);
      room._tfBotTimers = room._tfBotTimers || [];
      room._tfBotTimers.push(handle);
    };
    attempt(3, delay);
  }
}

// The bots at the table changed mid-round: deal out the answer timers again.
function restartTwentyFourBots(room) {
  for (const h of room._tfBotTimers || []) clearTimeout(h);
  room._tfBotTimers = [];
  room._tfBotState = null;
}

function stopRealtimeGame(room) {
  if (!room) return;
  if (room._realtimeTimer) clearInterval(room._realtimeTimer);
  room._realtimeTimer = null;
}

function scheduleRealtimeGame(room) {
  const gameMod = room && gameRegistry[room.game];
  if (!gameMod || !gameMod.realtime || typeof gameMod.tick !== 'function') return;
  stopRealtimeGame(room);
  // Per-bot cooldown: game modules export botInterval: {min, max} (ms) to space
  // out bot moves. Without it, bots act every tick and finish far too fast.
  const interval = gameMod.botInterval || null;
  room._botNextMove = room._botNextMove || {}; // index -> timestamp (ms) when bot may act
  room._rtErrors = 0;
  room._realtimeTimer = setInterval(() => {
    if (!rooms.has(room._roomId) || room.phase !== 'playing' || room.state.winner !== null) {
      stopRealtimeGame(room);
      return;
    }
    // One bad bot move or tick must not freeze the game: log it and keep ticking.
    // Only a tick that keeps failing (20 in a row) stops the loop.
    const now = Date.now();
    for (const [index, bot] of room.bots) {
      const nextAllowed = room._botNextMove[index] || 0;
      if (now < nextAllowed) continue; // still on cooldown
      try {
        const move = bot.getMove(stateForBot(room, index));
        gameMod.handleMove(move, room.state, index);
      } catch (e) {
        console.error('Realtime bot exception:', e.message);
      }
      // Schedule next move after a random delay within the game's interval
      if (interval) {
        const delay = interval.min + Math.floor(Math.random() * (interval.max - interval.min));
        room._botNextMove[index] = now + delay;
      }
    }
    try {
      gameMod.tick(room.state);
      broadcastGameView(room, 'game_state');
      room._rtErrors = 0;
      if (room.state.winner !== null) stopRealtimeGame(room);
    } catch (e) {
      console.error('Realtime game exception:', e.message);
      room._rtErrors = (room._rtErrors || 0) + 1;
      if (room._rtErrors >= 20) stopRealtimeGame(room);
    }
  }, gameMod.tickMs || 120);
}

// Generic scheduler for phase-based games. Module hooks:
//   getPhaseDeadline(state) -> absolute ms timestamp (0 = no timer); the module
//     stores it in state so clients can render a countdown.
//   onTimeout(state) -> apply defaults for everyone who hasn't acted.
//   getPendingActors(state) -> player indexes that may act right now (can be several).
// The deadline timer half: re-arms only when the module's deadline value changes, so moves that
// keep the deadline (e.g. 24-point submissions) do not push it back. Returns the deadline.
function schedulePhaseTimer(room, gameMod) {
  const state = room.state;
  const deadline = typeof gameMod.getPhaseDeadline === 'function' ? (gameMod.getPhaseDeadline(state) || 0) : 0;
  if (room._phaseDeadline !== deadline) {
    clearTimeout(room._phaseTimer);
    room._phaseDeadline = deadline;
    if (deadline > 0 && typeof gameMod.onTimeout === 'function') {
      room._phaseTimer = setTimeout(() => {
        room._phaseDeadline = 0;
        if (!rooms.has(room._roomId) || room.state !== state || room.phase !== 'playing') return;
        if (state.winner !== null && state.winner !== undefined) return;
        try {
          gameMod.onTimeout(state);
          if ((gameMod.getPhaseDeadline(state) || 0) === deadline) {
            // The timeout did not advance anything: don't re-arm a 0ms timer on the same deadline,
            // retry in 1s instead.
            room._phaseDeadline = deadline;
            clearTimeout(room._phaseTimer);
            room._phaseTimer = setTimeout(() => {
              room._phaseDeadline = 0;
              try { scheduleBotMove(room); } catch (e) { console.error('[scheduleBotMove]', e.message); }
            }, 1000);
          }
        } catch (e) {
          console.error('[game=' + room.game + ' room=' + room._roomId + '] onTimeout exception:', e.message);
          // Remember the deadline we failed on so the scheduler does not re-arm a 0ms timer for
          // it forever; the next real move (new deadline) arms normally again.
          room._phaseDeadline = deadline;
        }
        try { broadcastGameView(room, 'game_state'); } catch (e) { console.error('[broadcast]', e.message); }
        try { scheduleBotMove(room); } catch (e) { console.error('[scheduleBotMove]', e.message); }
      }, Math.max(0, deadline - Date.now()));
    }
  }
  return deadline;
}

function schedulePhaseGame(room, gameMod) {
  const state = room.state;
  if (gameMod.tracksBots) state._bots = Array.from(room.bots.keys());
  const deadline = schedulePhaseTimer(room, gameMod);
  if (typeof gameMod.getPendingActors !== 'function') return;
  room._phaseBotPending = room._phaseBotPending || new Set();
  for (const idx of gameMod.getPendingActors(state) || []) {
    const bot = room.bots.get(idx);
    if (!bot || room._phaseBotPending.has(idx)) continue;
    // A bot whose move and fallbacks were all refused for this ask sits it out (until the
    // deadline passes it by) instead of retrying the same failing move every second.
    const stuckKey = idx + '@' + deadline;
    if (room._phaseBotStuck && room._phaseBotStuck.get(stuckKey) > Date.now()) continue;
    room._phaseBotPending.add(idx);
    const delay = 900 + Math.random() * 1500;
    const handle = setTimeout(() => {
      room._phaseBotPending.delete(idx);
      if (!rooms.has(room._roomId) || room.state !== state || room.bots.get(idx) !== bot) return;
      if (state.winner !== null && state.winner !== undefined) return;
      const pending = gameMod.getPendingActors(state) || [];
      if (pending.indexOf(idx) < 0) return;
      try {
        let err;
        try {
          err = gameMod.handleMove(bot.getMove(stateForBot(room, idx), idx), state, idx);
        } catch (e) {
          console.error('[game=' + room.game + ' actor=' + idx + ' room=' + room._roomId + '] Bot exception:', e.message);
          err = 'bot_exception';
        }
        if (err) {
          console.error('[game=' + room.game + ' actor=' + idx + ' room=' + room._roomId + '] Bot error:', err, '- passing');
          err = applyBotFallback(gameMod, state, idx);
          if (err) {
            room._phaseBotStuck = room._phaseBotStuck || new Map();
            room._phaseBotStuck.set(stuckKey, Date.now() + 15000);
          }
        }
        broadcastGameView(room);
        scheduleBotMove(room);
      } catch (e) {
        console.error('[game=' + room.game + ' actor=' + idx + ' room=' + room._roomId + '] phase bot timer exception:', e.message);
      }
    }, delay);
    room._phaseBotTimers = room._phaseBotTimers || [];
    room._phaseBotTimers.push(handle);
  }
}

function scheduleBotMove(room) {
  // The first waiting room already has a (not yet initialised) state: bots must not play on it.
  if (!room || !room.state || room.phase !== 'playing') return;
  const state = room.state;
  // Mahjong: settle when round is over. Must run BEFORE the winner check below —
  // Cantonese sets state.winner to an index on 胡, so `winner !== null` would
  // return early and skip the settlement (bot wins would never add points).
  if (checkRoundEnd(room)) return;
  if (state.winner !== null && state.winner !== undefined) return;

  const gameMod = gameRegistry[room.game];
  if (!gameMod) return;
  if (gameMod.realtime) return;

  // Phase-based games (night/vote/response windows) opt in via module hooks.
  // Games with simultaneous actors (getPendingActors) are fully driven by the generic scheduler;
  // games that only have a deadline (doudizhu, twentyfour, drawguess) keep their own bot paths below.
  if (typeof gameMod.getPendingActors === 'function') {
    schedulePhaseGame(room, gameMod);
    return;
  }
  if (typeof gameMod.getPhaseDeadline === 'function') schedulePhaseTimer(room, gameMod);

  // Battleship placing phase: all bots place simultaneously (not turn-based)
  if (room.game === 'battleship' && state.phase === 'placing') {
    scheduleBattleshipPlacements(room);
    return;
  }

  // 24 game: all bots race simultaneously, no turn order
  if (room.game === 'twentyfour') {
    scheduleTwentyFourBots(room);
    // The round timer is armed above from getPhaseDeadline (roundEndsAt, fixed at round start)
    return;
  }

  const cp = getCurrentActor(state, gameMod);
  if (cp < 0) return; // no turn owner yet (e.g. choosing phase)
  const bot = room.bots.get(cp);
  if (!bot) return;

  // 打牌/摸牌：快一些（0.8~2s）。吃碰杠等 claim 响应：放慢到 1.6~3s，
  // 给真人玩家留出反应时间，避免"按不过 bot"。
  const isClaimResp = state.phase === 'claim';
  let delay = isClaimResp ? (1600 + Math.random() * 1400) : (800 + Math.random() * 1200);
  // 骗子酒馆：开牌/开枪结果出来后多停一会儿，让真人看清楚再继续
  if (room.game === 'liarsbar') {
    const shotsShown = state.lastShotResults && state.lastShotResults.length > 0;
    if (state.phase === 'shooting' && !shotsShown) delay += 3000;
    else if (state.phase === 'playing' && shotsShown && state.pileCards.length === 0) delay += 3000;
  }
  if (typeof gameMod.botDelayMs === 'function') {
    delay = Math.max(delay, gameMod.botDelayMs(state));
  }
  // 上一次机器人连兜底都失败（状态没变）：别每秒空转重试，隔 15 秒再试，
  // 期间真人操作或计时器可能已让局面前进。
  const stuck = room._botStuck;
  if (stuck && stuck.cp === cp && stuck.state === state) delay = 15000;
  clearTimeout(room._botTimer);
  room._botTimer = setTimeout(() => {
    if (!rooms.has(room._roomId) || room.state !== state || room.bots.get(cp) !== bot) return;
    const tag = '[game=' + room.game + ' actor=' + cp + ' room=' + room._roomId + ']';
    let err;
    try {
      err = gameMod.handleMove(bot.getMove(stateForBot(room, cp)), room.state, cp);
    } catch (e) {
      console.error(tag + ' Bot exception:', e.message);
      err = 'bot_exception';
    }
    try {
      if (err) {
        // Never let a bad bot move stall the game: fall back to drawing / passing
        console.error(tag + ' Bot error:', err, '— falling back to pass/draw');
        err = applyBotFallback(gameMod, room.state, cp);
        if (err) console.error(tag + ' Bot fallback failed:', err, '— retrying in 15s');
      }
      room._botStuck = err ? { cp, state } : null;
      skipDisconnectedTurn(room);
      // 麻将：bot 胡牌也先结算再广播，客户端才不会先看到 0 分再被 round_end 修正
      checkRoundEnd(room);
      broadcastGameView(room);
      scheduleBotMove(room);
    } catch (e) {
      // The fallback runs inside a timer: it must never throw out of the callback.
      console.error(tag + ' Bot fallback exception:', e.message);
    }
  }, delay);
}

function scheduleBattleshipPlacements(room) {
  const state = room.state;
  if (state.phase !== 'placing') { scheduleBotMove(room); return; }

  const gameMod = gameRegistry[room.game];
  if (!gameMod) return;

  // Find a bot that still needs to place ships (or pick a captain when bsSkills is on)
  var nextBotIdx = null, nextBot = null;
  for (const [idx, bot] of room.bots) {
    const needPlace = gameMod.needsPlacementAction
      ? gameMod.needsPlacementAction(state, idx)
      : state.placedCount[idx] < state.shipSizes.length;
    if (needPlace) {
      nextBotIdx = idx;
      nextBot = bot;
      break;
    }
  }
  if (!nextBot) return;  // all bots placed — wait for humans (their move reschedules)

  // 已有放置定时器就别重排：人类每次（含空过）操作都会走到这里，反复重置会让机器人永远放不下去
  if (room._bsPlacing) return;
  const delay = 250 + Math.random() * 500;
  clearTimeout(room._botTimer);
  room._bsPlacing = true;
  room._botTimer = setTimeout(() => {
    room._bsPlacing = false;
    if (!rooms.has(room._roomId) || room.state !== state || room.bots.get(nextBotIdx) !== nextBot) return;
    try {
      const moveData = nextBot.getMove(stateForBot(room, nextBotIdx));
      const err = gameMod.handleMove(moveData, state, nextBotIdx);
      if (err) {
        console.error('Battleship bot placement error:', err);
      }
      broadcastGameView(room);
      scheduleBattleshipPlacements(room);
    } catch(e) { console.error('Battleship bot exception:', e.message); }
  }, delay);
}

// ---- Seat / room helpers ----

// A finished game (any of the shapes the modules use) - only then may a non-host leave the table.
function isGameOver(state) {
  if (!state) return true;
  if (state.winner !== null && state.winner !== undefined) return true;
  if (Array.isArray(state.winners) && state.winners.length) return true;
  return state.phase === 'over' || state.phase === 'finished' || state.phase === 'gameover' || state.gameOver === true;
}

// A game (or a hand of a multi-hand session) is being played right now. Unlike isGameOver, a
// non-empty winners[] does not end it: blood-battle mahjong plays on after the first win.
function isGameRunning(room) {
  const s = room.state;
  if (room.phase !== 'playing' || !s || (s.winner !== null && s.winner !== undefined)) return false;
  return s.phase !== 'over' && s.phase !== 'finished' && s.phase !== 'gameover' && s.gameOver !== true;
}

// People + bots. A spectator in a full room shares the seat of the stand-in bot they will replace.
function countSeats(room) {
  const seats = new Set(room.bots.keys());
  for (const info of room.players.values()) seats.add(info.index);
  return seats.size;
}

// initGame(state, n) assumes seats 0..n-1. remove_bot/kick/leave leave gaps, so close them
// (humans and bots keep their relative order) before a game starts.
function compactSeats(room) {
  const entries = [];
  for (const [, info] of room.players) entries.push({ human: true, info, index: info.index });
  for (const [index, bot] of room.bots) entries.push({ human: false, bot, index });
  entries.sort((a, b) => a.index - b.index);
  if (entries.every((e, i) => e.index === i)) return;
  const ready = new Set();
  const bots = new Map();
  entries.forEach((e, i) => {
    if (e.human) {
      if (room.readyPlayers.has(e.index)) ready.add(i);
      e.info.index = i;
    } else {
      const nb = moveBot(room, e.bot, i);
      if (BOT_NAME.test(nb.name || '')) nb.name = seatName(room, 'seat_bot', i + 1);
      bots.set(i, nb);
    }
  });
  room.readyPlayers = ready;
  room.bots = bots;
  for (const [client, info] of room.players) {
    if (client.readyState === 1) client.send(JSON.stringify({ type: 'player_index_updated', playerIndex: info.index }));
  }
}

// Drop a human seat. Returns false when that emptied (and deleted) the room.
function removeSeat(room, roomId, ws, info) {
  room.players.delete(ws);
  room.readyPlayers.delete(info.index);
  if (room.hostWS === ws) {
    room.hostWS = pickNewHost(room);
    broadcastHostChanged(room);
  }
  if (room.players.size === 0) {
    clearAllRoomTimers(room);
    if (rooms.get(roomId) === room) rooms.delete(roomId);
    return false;
  }
  if (info.vote) broadcastRoom(room, { type: 'votes', votes: votesOf(room) });
  return true;
}

// Someone dropped or their seat expired. A spectator leaving changes nobody's game: only the
// watcher list is refreshed (player_left would close result overlays and say "opponent left").
function broadcastSeatChange(room, info) {
  if (info && info.spectator) {
    broadcastRoom(room, { type: 'spectators_update', spectators: roomSpectatorsList(room) });
    return;
  }
  broadcastRoom(room, { type: 'player_left', players: roomPlayersList(room), phase: room.phase });
  announceAbsentSeats(room);
}

function armSeatTimer(room, ws, info, ms) {
  if (info._disconnectTimer) clearTimeout(info._disconnectTimer);
  info._disconnectTimer = setTimeout(() => expireSeat(room, room._roomId, ws, info), ms);
}

// A game is starting with people who are offline: their timers were set for the waiting room
// (5 minutes), which is far too long for a table that is waiting for their move.
function rearmOfflineSeats(room) {
  for (const [ws, info] of room.players) {
    if (!info.disconnectedAt) continue;
    const left = info._left ? 0 : disconnectGraceMs(room) - (Date.now() - info.disconnectedAt);
    armSeatTimer(room, ws, info, Math.max(LEAVE_GRACE_MS, left));
  }
}

// Humans and bots changed seats mid-game: refresh what the state says about the table.
function syncSeatCounts(room) {
  room.state._realPlayerCount = Array.from(room.players.values()).filter(info => !info.spectator).length;
  room.state._hasBots = room.bots.size > 0;
  // Before the next broadcast: the seat that changed hands must not be treated as a bot (or a person) any more
  if (gameRegistry[room.game].tracksBots) room.state._bots = Array.from(room.bots.keys());
}

// The bot module that can play for someone who left, if this game has a real one.
function standInModule(room) {
  const botMod = botRegistry[room.game];
  return botMod && !botMod.simOnly ? botMod : null;
}

// A seat of a running game was freed: a bot plays its hand / pieces / score on.
// It follows the room difficulty. Returns false when there is nothing to take over.
function seatStandIn(room, info, resumeToken) {
  const botMod = standInModule(room);
  if (!botMod || info.spectator || !isGameRunning(room)) return false;
  const bot = botMod.createBot(info.index);
  bot.name = seatName(room, 'seat_standin', info.name);
  bot.avatar = info.avatar;
  bot.botDifficulty = null;
  bot.standIn = { name: info.name, resumeToken };
  bot.nightId = info.nightId;
  room.bots.set(info.index, bot);
  syncSeatCounts(room);
  restartTwentyFourBots(room);
  return true;
}

// The person a stand-in plays for is back with their token: give them the seat again.
// Not when a newcomer is already waiting for that seat.
function reclaimSeat(room, ws, resumeToken) {
  if (room.phase !== 'playing') return null;
  for (const [index, bot] of room.bots) {
    if (!bot.standIn || bot.standIn.resumeToken !== resumeToken) continue;
    if (Array.from(room.players.values()).some(info => info.index === index)) return null;
    room.bots.delete(index);
    const info = { name: uniqueRoomName(room, ws, bot.standIn.name), index, avatar: bot.avatar, resumeToken, disconnectedAt: null, nightId: bot.nightId };
    room.players.set(ws, info);
    if (room.state) syncSeatCounts(room);
    return info;
  }
  return null;
}

// Grace period over for a disconnected / left seat: free it and let the game go on.
// gaveUp: the player went to another room, so their token is lost and the seat cannot be reclaimed.
function expireSeat(room, roomId, ws, info, gaveUp) {
  try {
    if (!info.disconnectedAt || room.players.get(ws) !== info) return;
    const wasRunning = isGameRunning(room) && !info.spectator;
    if (!removeSeat(room, roomId, ws, info)) return;
    if (seatStandIn(room, info, gaveUp ? null : info.resumeToken)) {
      broadcastRoom(room, { type: 'seat_taken_over', index: info.index, name: info.name, players: roomPlayersList(room), phase: room.phase });
      broadcastGameView(room);
      scheduleBotMove(room);
      return;
    }
    // Games without bots: the module may have to stop waiting for this seat.
    const gameMod = gameRegistry[room.game];
    const dropped = wasRunning && typeof gameMod.onPlayerLeft === 'function';
    if (dropped) gameMod.onPlayerLeft(room.state, info.index);
    const skipped = room.phase === 'playing' && skipDisconnectedTurn(room);
    broadcastSeatChange(room, info);
    if (room.phase === 'playing' && room.state && (skipped || dropped)) broadcastGameView(room);
    scheduleBotMove(room);
  } catch (e) {
    console.error('[expireSeat]', e && e.message);
  }
}

// ---- What a client can send ----

// One function per message type. `conn` is the connection: its socket `ws`, the `room` it sits in (null in the
// lobby) with `roomId`, and conn.fail(key, { code, n }) to answer with an error in the language of this player (conn.lang).
const HANDLERS = {
  create_room(conn, data) {
    const { ws } = conn;
    const { game, lang } = data || {};
    conn.lang = langOf(lang);
    ws._agent = !!(data && data.agent); // an AI client (mcp/): thinks slowly, cannot answer seat_waiting
    if (typeof game !== 'string' || !gameRegistry[game]) {
      conn.fail('invalid_game_type');
      return;
    }
    if (conn.room) conn.leaveRoom();
    const result = createRoom(ws, game, typeof lang === 'string' && lang ? lang : 'zh');
    if (!result) {
      conn.fail('create_room_failed');
      return;
    }
    conn.roomId = result.roomId;
    conn.room = rooms.get(result.roomId);
    conn.room._openedByAgent = ws._agent;
    ws.send(JSON.stringify({
      type: 'room_created',
      roomId: result.roomId,
      game,
      maxPlayers: conn.room.maxPlayers, minPlayers: minPlayersOf(conn.room), botNightmare: hasNightmareBot(conn.room),
      playerIndex: 0,
      players: roomPlayersList(conn.room),
      phase: conn.room.phase,
      options: conn.room.options,
      isPrivate: !!conn.room.isPrivate,
      resumeToken: conn.room.players.get(ws).resumeToken,
    }));
  },

  add_bot(conn) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_add_bot');
      return;
    }
    if (room.phase === 'playing') {
      conn.fail('game_started_add_bot');
      return;
    }
    const botMod = botRegistry[room.game];
    if (!botMod) {
      conn.fail('game_no_ai');
      return;
    }
    // Find next available slot
    const occupied = new Set();
    for (const [, info] of room.players) occupied.add(info.index);
    for (const [idx] of room.bots) occupied.add(idx);
    let botIndex = -1;
    for (let i = 0; i < room.maxPlayers; i++) {
      if (!occupied.has(i)) { botIndex = i; break; }
    }
    if (botIndex === -1) {
      conn.fail('room_full');
      return;
    }
    const bot = botMod.createBot(botIndex);
    bot.name = seatName(room, 'seat_bot', botIndex + 1);
    bot.botDifficulty = null;
    if (!room.bots) room.bots = new Map();
    room.bots.set(botIndex, bot);
    broadcastRoom(room, {
      type: 'room_update',
      phase: room.phase,
      players: roomPlayersList(room),
    });
  },

  remove_bot(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_remove_bot');
      return;
    }
    if (room.phase === 'playing') {
      conn.fail('game_started_remove_bot');
      return;
    }
    const { botIndex } = data || {};
    if (typeof botIndex === 'number' && room.bots.has(botIndex)) {
      // 只删除,不重排:Map key 就是座位号(真人也占着这些号码),
      // 重排到 0..n-1 会与真人座位编号相撞,导致客户端按索引显示时"电脑消失"。
      room.bots.delete(botIndex);
    }
    broadcastRoom(room, {
      type: 'room_update',
      phase: room.phase,
      players: roomPlayersList(room),
    });
  },

  set_bot_difficulty(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_settings');
      return;
    }
    if (room.phase === 'playing') {
      conn.fail('game_started_no_settings');
      return;
    }
    const { playerIndex, difficulty } = data || {};
    if (!Number.isInteger(playerIndex) || !room.bots || !room.bots.has(playerIndex)) {
      conn.fail('invalid_bot_target');
      return;
    }
    if (difficulty !== null && !['easy', 'normal', 'hard', 'nightmare'].includes(difficulty)) {
      conn.fail('invalid_bot_difficulty');
      return;
    }
    room.bots.get(playerIndex).botDifficulty = difficulty;
    broadcastRoom(room, {
      type: 'room_update',
      phase: room.phase,
      players: roomPlayersList(room),
    });
  },

  // Host removes a human player from the room
  kick_player(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_kick');
      return;
    }
    if (room.phase === 'playing') {
      conn.fail('kick_disallowed_playing');
      return;
    }
    const { playerIndex } = data || {};
    if (typeof playerIndex !== 'number') return;
    let targetWS = null, targetInfo = null;
    for (const [w, info] of room.players) {
      if (info.index === playerIndex) { targetWS = w; targetInfo = info; break; }
    }
    if (!targetInfo) return; // 不是真人（bot 由 remove_bot 处理）
    // 房主不能踢自己
    let hostIndex = -1;
    for (const [w, info] of room.players) {
      if (w === room.hostWS) { hostIndex = info.index; break; }
    }
    if (targetInfo.index === hostIndex) return;
    // Their page may be asleep right now: when it wakes up it must hear about this, not sit down again
    (room._removed = room._removed || new Set()).add(targetInfo.resumeToken);
    room.players.delete(targetWS);
    room.readyPlayers.delete(playerIndex);
    if (targetInfo.vote) broadcastRoom(room, { type: 'votes', votes: votesOf(room) });
    if (targetWS.readyState === 1) {
      targetWS.send(JSON.stringify({ type: 'kicked', reason: serverT(room, 'kicked_by_host') }));
      setTimeout(() => { try { targetWS.close(); } catch (e) {} }, 120);
    }
    broadcastRoom(room, {
      type: 'room_update',
      phase: room.phase,
      players: roomPlayersList(room),
    });
  },

  // The host's answer to seat_waiting
  seat_decision(conn, data) {
    const { ws, room } = conn;
    const { index, action } = data || {};
    if (!room || ws !== room.hostWS || !room._ask || room._ask.index !== index) return;
    const target = Array.from(room.players).find(([w, info]) => w !== ws && !info.spectator && info.index === index);
    if (!target || !isGameRunning(room)) return;
    if (action === 'wait') {
      room._patient.add(index);
      room._waitSince.set(index, Date.now());
      closeSeatAsk(room);
    } else if (action === 'remove' || (action === 'bot' && standInModule(room))) {
      closeSeatAsk(room);
      giveSeatAway(room, target[0], target[1], action === 'remove');
    }
  },

  // The player looks at another app / tab, or is back
  page_hidden(conn, data) {
    const { ws, room } = conn;
    const info = room && room.players.get(ws);
    if (info) info.hiddenAt = data && data.hidden ? info.hiddenAt || Date.now() : null;
  },

  join_room(conn, data) {
    const { ws } = conn;
    const { roomId, resumeToken, lang } = data || {};
    if (lang) conn.lang = langOf(lang);
    ws._agent = !!(data && data.agent);
    const room = typeof roomId === 'string' ? rooms.get(roomId) : null;
    if (!room) {
      conn.fail('room_not_found', { code: 'ROOM_NOT_FOUND' });
      return;
    }
    if (conn.room && conn.room !== room) conn.leaveRoom();
    // Resume an existing seat after returning to the lobby / temporary disconnect.
    const hasToken = typeof resumeToken === 'string' && !!resumeToken;
    if (hasToken && room._removed && room._removed.has(resumeToken)) {
      ws.send(JSON.stringify({ type: 'kicked', reason: serverT(room, 'kicked_by_host') }));
      return;
    }
    const seated = hasToken && Array.from(room.players.entries())
      .find(([, info]) => info.resumeToken === resumeToken);
    const reclaimed = hasToken && !seated ? reclaimSeat(room, ws, resumeToken) : null;
    const resumable = seated || (reclaimed && [ws, reclaimed]);
    if (resumable) {
      const oldWs = resumable[0];
      const info = resumable[1];
      if (info._disconnectTimer) clearTimeout(info._disconnectTimer);
      info._disconnectTimer = null;
      info.disconnectedAt = null;
      info.hiddenAt = null;
      info._left = false;
      room.players.delete(oldWs);
      room.players.set(ws, info);
      // The host's seat may have run out (or been given up) while nobody else was connected to take the role,
      // or only a spectator was, who has no host controls.
      const hostInfo = room.hostWS === oldWs ? info : room.players.get(room.hostWS);
      const newHost = !hostInfo || !!hostInfo._left || (!!hostInfo.spectator && !info.spectator);
      if (room.hostWS === oldWs || newHost) room.hostWS = ws;
      conn.roomId = roomId;
      conn.room = room;
      const seat = gameSeat(info);
      ws.send(JSON.stringify({ type: 'room_joined', roomId, game: room.game, maxPlayers: room.maxPlayers, minPlayers: minPlayersOf(room), botNightmare: hasNightmareBot(room),
        playerIndex: seat, players: roomPlayersList(room), state: viewFor(room, seat), match: room.match || null, phase: room.phase,
        spectator: !!info.spectator, spectators: roomSpectatorsList(room), yourTurn: seat >= 0 && isYourTurn(room, gameRegistry[room.game], seat),
        options: room.options, isPrivate: !!room.isPrivate, resumeToken: info.resumeToken, night: nightViewOf(room), plan: room.plan || null, votes: votesOf(room) }));
      sendToRoom(room, {
        type: 'room_update',
        phase: room.phase,
        players: roomPlayersList(room),
        options: room.options,
        isPrivate: !!room.isPrivate,
      }, ws);
      announceAbsentSeats(room);
      if (newHost) broadcastHostChanged(room);
      if (isGameRunning(room)) rearmOfflineSeats(room); // someone is waiting again for those who left
      if (reclaimed) {
        sendToRoom(room, { type: 'seat_returned', index: info.index, name: info.name, players: roomPlayersList(room), phase: room.phase }, ws);
        broadcastGameView(room);
      }
      return;
    }
    // Check if already in this room (reconnect)
    const existing = Array.from(room.players.entries()).find(([w]) => w === ws);
    if (existing) {
      // Came back on the same socket after leave_room: the seat must not expire under them
      const info = existing[1];
      if (info._disconnectTimer) clearTimeout(info._disconnectTimer);
      info._disconnectTimer = null;
      info.disconnectedAt = null;
      info._left = false;
      conn.roomId = roomId;
      conn.room = room;
      const seat = gameSeat(existing[1]);
      ws.send(JSON.stringify({
        type: 'room_joined',
        roomId,
        game: room.game,
        maxPlayers: room.maxPlayers, minPlayers: minPlayersOf(room), botNightmare: hasNightmareBot(room),
        playerIndex: seat,
        players: roomPlayersList(room),
        spectator: !!existing[1].spectator, spectators: roomSpectatorsList(room),
        state: viewFor(room, seat), match: room.match || null,
        yourTurn: seat >= 0 && isYourTurn(room, gameRegistry[room.game], seat),
        phase: room.phase,
        options: room.options,
        isPrivate: !!room.isPrivate,
        resumeToken: info.resumeToken, night: nightViewOf(room), plan: room.plan || null, votes: votesOf(room),
      }));
      return;
    }
    // Clean up stale connections (WS closed but close event hasn't fired yet)
    for (const [w, info] of room.players) {
      if (w.readyState !== 1 && (!info.disconnectedAt || Date.now() - info.disconnectedAt > LOBBY_GRACE_MS)) {
        room.players.delete(w);
        room.readyPlayers.delete(info.index);
      }
    }
    // Transfer host if the host is gone, not just away for a moment
    const hostInfo = room.players.get(room.hostWS);
    const hostLeft = !hostInfo || !!hostInfo._left;
    const hostGone = hostLeft || (hostInfo.disconnectedAt && Date.now() - hostInfo.disconnectedAt > HOST_GRACE_MS);
    // Count current human players
    if (room.players.size >= room.maxPlayers) {
      conn.fail('room_full');
      return;
    }
    // Find next available slot
    const occupied = new Set();
    for (const [, info] of room.players) occupied.add(info.index);
    for (const [idx] of room.bots) occupied.add(idx);
    let idx = -1;
    for (let i = 0; i < room.maxPlayers; i++) {
      if (!occupied.has(i)) { idx = i; break; }
    }
    const spectator = room.phase === 'playing';
    if (idx === -1 && spectator) {
      // Only stand-ins left to replace: watch now, take over that seat in the next game (seatSpectators)
      const humans = new Set(Array.from(room.players.values(), info => info.index));
      for (const [i, bot] of room.bots) if (bot.standIn && !humans.has(i)) { idx = i; break; }
    }
    if (idx === -1) {
      conn.fail('room_full');
      return;
    }
    if (lang && !ws._agent && !spectator) speakLike(room, conn.lang);
    room.players.set(ws, { name: seatName(conn.lang || room, 'seat_player', idx + 1), index: idx, avatar: freeAvatar(room), resumeToken: crypto.randomUUID(), disconnectedAt: null, spectator });
    // Nobody else here: a host who left hands over to the newcomer, one who only dropped keeps the role
    const newHost = hostGone ? pickNewHost(room) : null;
    const hostMoved = !!newHost && (newHost !== ws || hostLeft);
    if (hostMoved) room.hostWS = newHost;
    conn.roomId = roomId;
    conn.room = room;
    // Cancel pending cleanup
    if (room._cleanupTimer) { clearTimeout(room._cleanupTimer); room._cleanupTimer = null; }

    ws.send(JSON.stringify({
      type: 'room_joined',
      roomId,
      game: room.game,
      maxPlayers: room.maxPlayers, minPlayers: minPlayersOf(room), botNightmare: hasNightmareBot(room),
      playerIndex: spectator ? -1 : idx,
      players: roomPlayersList(room),
      spectator, spectators: roomSpectatorsList(room),
      state: viewFor(room, spectator ? -1 : idx), match: room.match || null,
      phase: room.phase,
      options: room.options,
      isPrivate: !!room.isPrivate,
      resumeToken: room.players.get(ws).resumeToken, night: nightViewOf(room), plan: room.plan || null, votes: votesOf(room),
    }));
    sendToRoom(room, {
      type: 'player_joined',
      players: roomPlayersList(room),
      spectators: roomSpectatorsList(room),
      phase: room.phase,
    }, ws);
    if (hostMoved) broadcastHostChanged(room);
  },

  player_ready(conn) {
    const { ws, room } = conn;
    if (!room) return;
    if (room.phase === 'playing') {
      conn.fail('game_started');
      return;
    }
    const info = room.players.get(ws);
    if (!info) return;

    if (room.readyPlayers.has(info.index)) {
      room.readyPlayers.delete(info.index);
    } else {
      room.readyPlayers.add(info.index);
    }
    if (room.readyPlayers.size > 0) {
      room.phase = 'ready';
    } else {
      room.phase = 'lobby';
    }

    broadcastRoom(room, {
      type: 'room_update',
      phase: room.phase,
      players: roomPlayersList(room),
    });
  },

  // Host taps "remind them": everyone not ready yet gets a prompt; 10 s cooldown
  ready_nudge(conn) {
    const { ws, room } = conn;
    if (!room || ws !== room.hostWS || room.phase === 'playing') return;
    const now = Date.now();
    if (room._readyNudgeAt && now - room._readyNudgeAt < 10000) return;
    room._readyNudgeAt = now;
    const host = room.players.get(ws);
    for (const [client, info] of room.players) {
      if (client !== ws && !room.readyPlayers.has(info.index) && client.readyState === 1) {
        client.send(JSON.stringify({ type: 'ready_nudge', by: host ? host.name : '' }));
      }
    }
  },

  start_game(conn) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_start');
      return;
    }
    if (room.phase === 'playing') {
      conn.fail('game_started');
      return;
    }
    const gameMod = gameRegistry[room.game];
    const totalPlayers = room.players.size + (room.bots ? room.bots.size : 0);
    const minPlayers = (gameMod && gameMod.minPlayers) || 2;
    if (totalPlayers > (room.maxPlayers || totalPlayers)) return;
    if (totalPlayers < minPlayers) {
      conn.fail('min_players', { n: minPlayers });
      return;
    }
    // Pressing Start is the host saying they are ready; only the others must tap Ready.
    const hostInfo = room.players.get(ws);
    const allReady = Array.from(room.players.values())
      .every(p => p === hostInfo || room.readyPlayers.has(p.index));
    if (allReady && hostInfo) room.readyPlayers.add(hostInfo.index);
    if (!allReady) {
      conn.fail('all_ready_required');
      return;
    }

    seatSpectators(room);
    compactSeats(room); // seats must be 0..n-1 for initGame
    // return_to_room clears the state; a start from the waiting room needs a fresh one
    if (!room.state) room.state = gameMod.createState();
    room.phase = 'playing';
    clearVotes(room);
    rearmOfflineSeats(room);
    applyRuntimeState(room, totalPlayers);
    if (gameMod.firstRound) gameMod.firstRound(room.state, totalPlayers);
    if (gameMod.initGame) gameMod.initGame(room.state, totalPlayers); // tictactoe and a few others have none

    ensureMatch(room, true);
    broadcastGameView(room, 'game_started');
    scheduleRealtimeGame(room);
    scheduleBotMove(room);
  },

  swap_seat(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    if (room.phase === 'playing') {
      conn.fail('game_started_no_swap');
      return;
    }
    const { fromIndex, toIndex } = data || {};
    const validSeat = (n) => Number.isInteger(n) && n >= 0 && n < room.maxPlayers;
    if (!validSeat(fromIndex) || !validSeat(toIndex)) return;
    if (fromIndex === toIndex) return;
    // Only the host may rearrange other people's seats; everyone may move their own.
    const swapper = room.players.get(ws);
    if (ws !== room.hostWS && !(swapper && (swapper.index === fromIndex || swapper.index === toIndex))) {
      conn.fail('swap_own_seat_only');
      return;
    }

    const fromPlayer = Array.from(room.players.entries())
      .find(([, info]) => info.index === fromIndex);
    const toPlayer = Array.from(room.players.entries())
      .find(([, info]) => info.index === toIndex);

    if (fromPlayer) room.players.get(fromPlayer[0]).index = toIndex;
    if (toPlayer) room.players.get(toPlayer[0]).index = fromIndex;

    // Swap bots (rebuilt for their new seat)
    if (room.bots) {
      const fromBot = room.bots.get(fromIndex);
      const toBot = room.bots.get(toIndex);
      room.bots.delete(fromIndex);
      room.bots.delete(toIndex);
      if (fromBot) room.bots.set(toIndex, moveBot(room, fromBot, toIndex));
      if (toBot) room.bots.set(fromIndex, moveBot(room, toBot, fromIndex));
    }

    // Swap ready states
    const fromReady = room.readyPlayers.has(fromIndex);
    const toReady = room.readyPlayers.has(toIndex);
    room.readyPlayers.delete(fromIndex);
    room.readyPlayers.delete(toIndex);
    if (fromReady) room.readyPlayers.add(toIndex);
    if (toReady) room.readyPlayers.add(fromIndex);

    // Transfer host: not needed - hostWS is a socket, not a seat index, so the host follows its player.

    broadcastRoom(room, {
      type: 'room_update',
      phase: room.phase,
      players: roomPlayersList(room),
    });

    // Tell each swapped player their new index so the client can update sessionStorage
    if (fromPlayer) {
      const fromWs = fromPlayer[0];
      if (fromWs.readyState === 1) {
        fromWs.send(JSON.stringify({ type: 'player_index_updated', playerIndex: toIndex }));
      }
    }
    if (toPlayer) {
      const toWs = toPlayer[0];
      if (toWs.readyState === 1) {
        toWs.send(JSON.stringify({ type: 'player_index_updated', playerIndex: fromIndex }));
      }
    }
  },

  set_option(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_settings');
      return;
    }
    if (room.phase === 'playing') {
      conn.fail('game_started_no_settings');
      return;
    }
    const { key, value } = data || {};
    if (typeof key !== 'string' || !key || key === '__proto__' || key === 'constructor' || key === 'prototype') return;
    room.options[key] = value;
    if (key === 'isPrivate') room.isPrivate = !!value;
    broadcastRoom(room, {
      type: 'room_update',
      phase: room.phase,
      players: roomPlayersList(room),
      options: room.options,
      isPrivate: !!room.isPrivate,
    });
  },

  set_private(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_settings');
      return;
    }
    if (room.phase === 'playing') {
      conn.fail('game_started_no_settings');
      return;
    }
    const priv = !!(data && data.isPrivate);
    room.isPrivate = priv;
    room.options.isPrivate = priv;
    broadcastRoom(room, {
      type: 'room_update',
      phase: room.phase,
      players: roomPlayersList(room),
      options: room.options,
      isPrivate: !!room.isPrivate,
    });
  },

  set_name(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    const info = room.players.get(ws);
    if (!info) return;
    const { name } = data || {};
    const clean = sanitizeText(name);
    if (clean.length > 0 && clean.length <= 8) {
      info.name = uniqueRoomName(room, ws, clean);
      broadcastRoom(room, { type: 'room_update', phase: room.phase, players: roomPlayersList(room) });
      if (info.vote) broadcastRoom(room, { type: 'votes', votes: votesOf(room) });
    }
  },

  set_avatar(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    const info = room.players.get(ws);
    if (!info) return;
    const { avatar } = data || {};
    const cleanAv = sanitizeText(avatar);
    if (cleanAv && cleanAv.length <= 4) {
      info.avatar = cleanAv;
      broadcastRoom(room, { type: 'room_update', phase: room.phase, players: roomPlayersList(room) });
    }
  },

  // Someone watching tells the table they are waiting; 30 s cooldown
  spectator_nudge(conn) {
    const { ws, room } = conn;
    if (!room) return;
    const info = room.players.get(ws);
    if (!info || !info.spectator) return;
    const now = Date.now();
    if (info._nudgeAt && now - info._nudgeAt < 30000) return;
    info._nudgeAt = now;
    for (const [client, other] of room.players) {
      if (client !== ws && !other.spectator && client.readyState === 1) {
        client.send(JSON.stringify({ type: 'spectator_nudge', name: info.name }));
      }
    }
  },

  // Quick emoji / short phrase in waiting room or playing; 1 per 1.5 s per connection
  emote(conn, data, msg) {
    const { ws, room } = conn;
    if (!room) return;
    const info = room.players.get(ws);
    if (!info) return;
    const id = typeof msg.id === 'string' ? msg.id : (data && typeof data.id === 'string' ? data.id : '');
    if (!EMOTE_IDS.has(id)) return;
    const now = Date.now();
    if (conn.lastEmoteAt && now - conn.lastEmoteAt < EMOTE_COOLDOWN_MS) return;
    conn.lastEmoteAt = now;
    broadcastRoom(room, {
      type: 'emote',
      seat: gameSeat(info),
      name: info.name,
      id,
    });
  },

  // "Show me a move": the bot answers from this seat's own view. Asking again on the same turn is free.
  hint(conn) {
    const { ws, room } = conn;
    const info = room && room.players.get(ws);
    const gameMod = room && gameRegistry[room.game];
    const botMod = room && botRegistry[room.game];
    if (!info || info.spectator || !botMod || gameMod.realtime) return;
    const seat = info.index;
    if (!isYourTurn(room, gameMod, seat)) { conn.fail('g_not_your_turn', { code: 'g_not_your_turn' }); return; }
    if (!room._hints || room._hints.state !== room.state) room._hints = { state: room.state, seats: new Map() };
    const mine = room._hints.seats.get(seat) || { used: 0, key: '', move: null };
    const limit = hintLimit(room.options, [...room.players.values()].filter((p) => !p.spectator).length);
    const left = () => (limit < 0 ? -1 : Math.max(0, limit - mine.used));
    const view = viewFor(room, seat);
    const key = JSON.stringify(view);
    if (mine.key !== key) {
      if (left() === 0) { conn.fail(limit ? 'hint_used_up' : 'hint_off', { code: 'hint_refused' }); return; }
      let move = null;
      try { move = suggest(gameMod, botMod, room.game, room.state, view, seat); }
      catch (e) { console.error('[hint]', room.game, e.message); }
      Object.assign(mine, { used: mine.used + (move ? 1 : 0), key, move });
      room._hints.seats.set(seat, mine);
    }
    if (!mine.move) { conn.fail('hint_none', { code: 'hint_refused' }); return; }
    ws.send(JSON.stringify({ type: 'hint', move: mine.move, left: left() }));
  },

  game_move(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    const gameMod = gameRegistry[room.game];
    if (!gameMod) return;
    const playerInfo = room.players.get(ws);
    if (!playerInfo) return;
    if (playerInfo.spectator) {
      conn.fail('spectator_wait', { code: 'spectator_wait' });
      return;
    }
    // After return_to_room / before start there is no state to move on.
    if (room.phase !== 'playing' || !room.state) {
      conn.fail('game_not_playing', { code: 'game_not_playing' });
      return;
    }

    syncAbsentSeats(room);
    let err;
    try {
      err = gameMod.handleMove(data, room.state, playerInfo.index);
    } catch (e) {
      console.error(`[${room.game}] handleMove threw:`, e);
      err = 'g_invalid_action';
    }
    if (err) {
      conn.fail(err, { code: err });
      // A non-fatal wrong sudoku entry costs a life: let everyone see it now, not on the next tick.
      if (room.game === 'sudoku' && err === 'su_wrong') broadcastGameView(room, 'game_state');
      return;
    }
    if (room._waitSince) room._waitSince.delete(playerInfo.index); // they are playing: the wait starts over

    // High-frequency moves (drawguess strokes) broadcast a small delta instead of the full state.
    const delta = gameMod.moveDelta ? gameMod.moveDelta(data, room.state, playerInfo.index) : null;
    if (delta) {
      broadcastRoom(room, { type: 'game_delta', delta });
      return;
    }

    skipDisconnectedTurn(room);

    // Mahjong: settle the round before broadcasting the 'over' game_state so the
    // settlement panel draws with the already-updated cumulativeScore (no stale flash).
    checkRoundEnd(room);
    broadcastGameView(room, 'game_state');
    scheduleBotMove(room);
  },

  // Non-host asks the host to start a new game
  request_restart(conn) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws === room.hostWS) return; // host uses game_restart directly
    const requester = room.players.get(ws);
    // Tell the host someone wants to restart.
    if (room.hostWS && room.hostWS.readyState === 1) {
      room.hostWS.send(JSON.stringify({
        type: 'restart_requested',
        by: requester ? requester.name : 'Player',
      }));
    }
  },

  game_restart(conn) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_restart');
      return;
    }
    const gameMod = gameRegistry[room.game];
    if (!gameMod) return;
    // Restart is for a game that is (or just was) running; from the lobby the host must use
    // start_game, which enforces ready/min-player checks.
    if (room.phase !== 'playing' || !room.state) {
      conn.fail('game_not_playing', { code: 'game_not_playing' });
      return;
    }
    clearAllRoomTimers(room); // old bot / phase / 24-point timers must not leak into the new game
    const totalPlayers = countSeats(room);
    const minPlayersR = gameMod.minPlayers || 2;
    if (totalPlayers < minPlayersR) {
      scheduleBotMove(room);
      conn.fail('min_players', { n: minPlayersR });
      return;
    }

    const hadSpectator = Array.from(room.players.values()).some(info => info.spectator);
    // Who sat where, before spectators take the seats of people who left: they must not inherit those chips.
    const prev = room.state;
    const seats = Array.from(room.players.values(), info => info.index).concat(Array.from(room.bots.keys())).sort((a, b) => a - b);
    seatSpectators(room); // people who watched this game play the next one
    // 多局比赛：上一局已分出结果、比赛还没结束时交换座位，轮流先手
    if (room.match && !room.match.over && room.state && room.state.winner != null) {
      swapMatchSeats(room);
    }
    compactSeats(room);
    rearmOfflineSeats(room);
    room.state = gameMod.createState();
    applyRuntimeState(room, totalPlayers);
    // Points, chips and the dealer from the last round. Before initGame, which deals by them.
    if (gameMod.carryOver) gameMod.carryOver(prev, room.state, totalPlayers, { seats, newFaces: hadSpectator });
    if (gameMod.initGame) gameMod.initGame(room.state, totalPlayers); // tictactoe and a few others have none

    room.phase = 'playing';
    ensureMatch(room, false);

    broadcastGameView(room, 'game_state');
    scheduleRealtimeGame(room);
    scheduleBotMove(room);
  },

  // Lobby is creating/joining another room: free the seat this browser left behind.
  // Without this the old seat (and host role) stays for the whole grace period, but its resume
  // token is about to be overwritten, so nobody could ever come back to it.
  release_seat(conn, data) {
    const { roomId, resumeToken } = data || {};
    const room = typeof roomId === 'string' && rooms.get(roomId);
    if (!room || typeof resumeToken !== 'string' || !resumeToken) return;
    const seat = Array.from(room.players.entries()).find(([, i]) => i.resumeToken === resumeToken);
    if (!seat || !seat[1].disconnectedAt) return; // still connected somewhere: leave it alone
    if (seat[1]._disconnectTimer) clearTimeout(seat[1]._disconnectTimer);
    expireSeat(room, roomId, seat[0], seat[1], true);
  },

  // Go back to lobby, with grace period for resume
  leave_room(conn) {
    const { ws, room } = conn;
    if (!room) return;
    const info = room.players.get(ws);
    if (!info) return;
    // Don't delete immediately: short grace while others wait for this player's move, long one otherwise
    const inGame = isGameRunning(room) && !info.spectator;
    info.disconnectedAt = Date.now();
    info._left = true; // the socket close that follows must not re-arm this timer
    armSeatTimer(room, ws, info, inGame && pickNewHost(room) ? LEAVE_GRACE_MS : LOBBY_GRACE_MS);
    ws.send(JSON.stringify({ type: 'left_room' }));
    announceAbsentSeats(room);
    // Nothing is running: the others need a host who is there
    if (!inGame && ws === room.hostWS) {
      const next = pickNewHost(room);
      if (next) {
        room.hostWS = next;
        broadcastHostChanged(room);
        sendToRoom(room, { type: 'room_update', phase: room.phase, players: roomPlayersList(room) }, ws);
      }
    }
  },

  return_to_room(conn) {
    const { ws, room } = conn;
    if (!room) return;
    // Mid-game only the host may abort the table; anyone may leave once the game is over.
    if (room.phase === 'playing' && ws !== room.hostWS && !isGameOver(room.state)) {
      conn.fail('host_only_return_midgame');
      return;
    }
    backToWaitingRoom(room);
    broadcastRoom(room, {
      type: 'room_update',
      phase: 'lobby',
      players: roomPlayersList(room),
      options: room.options,
    });
  },

  // Host: everybody stays, the room plays something else
  change_game(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_change_game');
      return;
    }
    const game = data && data.game;
    if (typeof game !== 'string' || !gameRegistry[game]) {
      conn.fail('invalid_game_type');
      return;
    }
    const err = changeGame(room, game);
    if (err) {
      conn.fail(err, { code: err, n: gameRegistry[game].maxPlayers });
      return;
    }
    const next = room.plan && !room.plan.over && room.plan.steps[room.plan.at + 1];
    if (next && next.game === game) room.plan.at++; // picked the planned game by hand
    announceGame(room);
  },

  // Host: a games night, `games` one after the other. The score sheet starts afresh.
  plan_night(conn, data) {
    const { ws, room } = conn;
    if (!room) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_change_game');
      return;
    }
    const games = data && data.games;
    if (!Array.isArray(games) || !games.length || games.length > planLib.MAX_STEPS || !games.every(g => typeof g === 'string' && gameRegistry[g])) {
      conn.fail('invalid_game_type');
      return;
    }
    const people = peopleHere(room);
    const small = games.find(g => gameRegistry[g].maxPlayers < people);
    if (small) {
      conn.fail('too_many_for_game', { code: 'too_many_for_game', n: gameRegistry[small].maxPlayers });
      return;
    }
    clearNight(room);
    const err = changeGame(room, games[0]);
    if (err) {
      conn.fail(err, { code: err, n: gameRegistry[games[0]].maxPlayers });
      return;
    }
    room.plan = planLib.createPlan(games);
    announceGame(room);
  },

  // Host: on to the next game of the plan. `at` is the step the host was looking at, so a double tap skips nothing.
  plan_next(conn, data) {
    const { ws, room } = conn;
    if (!room || !room.plan || room.plan.over) return;
    if (ws !== room.hostWS) {
      conn.fail('host_only_change_game');
      return;
    }
    if (!data || data.at !== room.plan.at) return;
    const people = peopleHere(room);
    const game = planLib.advance(room.plan, g => gameRegistry[g].maxPlayers >= people, room.night);
    if (game && !changeGame(room, game)) announceGame(room);
    else broadcastRoom(room, { type: 'night_update', night: nightViewOf(room), plan: room.plan });
  },

  // Host: call the plan off; the score sheet stays
  plan_stop(conn) {
    const { ws, room } = conn;
    if (!room || !room.plan || ws !== room.hostWS) return;
    room.plan = null;
    broadcastRoom(room, { type: 'night_update', night: nightViewOf(room), plan: null });
  },

  // Anyone: "I would like to play this next"; the same game again takes the vote back
  vote_game(conn, data) {
    const { ws, room } = conn;
    const info = room && room.players.get(ws);
    const game = data && data.game;
    if (!info || typeof game !== 'string' || !gameRegistry[game]) return;
    info.vote = info.vote === game ? null : game;
    broadcastRoom(room, { type: 'votes', votes: votesOf(room), by: info.name, game: info.vote });
  },

  // Host: start the score sheet afresh
  night_reset(conn) {
    const { ws, room } = conn;
    if (!room || ws !== room.hostWS) return;
    clearNight(room);
    broadcastRoom(room, { type: 'night_update', night: null, plan: room.plan || null });
  },

  // 24 game multi-round
  next_round(conn) {
    const { ws, room } = conn;
    if (!room) return;
    if (!gameRegistry[room.game].nextRound) return;
    const state = room.state;
    const playerInfo = room.players.get(ws);
    if (room.phase !== 'playing' || !state || !playerInfo) return;
    if (playerInfo.spectator) {
      conn.fail('spectator_wait', { code: 'spectator_wait' });
      return;
    }
    // Only once the round is really over: stops a click on a running round (or two players
    // clicking together) from skipping rounds.
    if (state.phase !== 'round_end') return;
    const seated = Array.from(room.players.values()).filter(info => !info.spectator).length;
    applyRuntimeState(room, seated + room.bots.size);
    gameRegistry[room.game].nextRound(state, state._playerCount);
    broadcastGameView(room, 'game_state');
    scheduleBotMove(room);
  },
};

// ---- WebSocket Handler ----

wss.on('connection', (ws) => {
  ws._isAlive = true;
  ws.on('pong', () => { ws._isAlive = true; });
  ws.on('error', () => {});
  const takeToken = createRateLimiter(Date.now());
  const conn = {
    ws, room: null, roomId: null, lang: null, lastEmoteAt: 0,
    fail(key, { code, n } = {}) {
      ws.send(JSON.stringify({ type: 'error', message: serverT(conn.lang || conn.room, key).replace('%s', () => (n === undefined ? '%s' : n)), code }));
    },
    // This socket is about to enter another room: free its seat in the old one first.
    leaveRoom() {
      const { room, roomId } = conn;
      conn.room = null;
      conn.roomId = null;
      if (!room) return;
      const info = room.players.get(ws);
      if (!info) return;
      if (info._disconnectTimer) clearTimeout(info._disconnectTimer);
      info._disconnectTimer = null;
      info.disconnectedAt = Date.now();
      expireSeat(room, roomId, ws, info, true);
    },
  };

  const onMessage = (raw) => {
    const verdict = takeToken(Date.now());
    if (verdict === 'close') { ws.close(1008, 'rate limit'); return; }
    if (verdict === 'drop') return;
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    if (typeof msg.type === 'string' && Object.hasOwn(HANDLERS, msg.type)) HANDLERS[msg.type](conn, msg.data, msg);
  };

  // Any exception from a message (a game module bug, a malformed payload) must only fail that
  // one message: an uncaught throw in a ws listener would take the whole server down.
  ws.on('message', (raw) => {
    try {
      onMessage(raw);
    } catch (e) {
      console.error('[ws message] handler threw:', e);
      try {
        if (ws.readyState === 1) conn.fail('g_invalid_action', { code: 'g_invalid_action' });
      } catch (e2) { /* socket already gone */ }
    }
  });

  ws.on('close', () => {
    const { room } = conn;
    if (room) {
      const info = room.players.get(ws);
      if (!info) return;
      if (!info._left) { // leave_room already armed its own timer
        info.disconnectedAt = Date.now();
        armSeatTimer(room, ws, info, disconnectGraceMs(room));
      }
      broadcastSeatChange(room, info);
    }
  });
});

// ---- LAN IP Detection ----

function getLanIPs() {
  let interfaces = {};
  try { interfaces = os.networkInterfaces(); } catch (e) { return []; } // can throw on some Android builds
  const ips = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        ips.push({ name, ip: addr.address, netmask: addr.netmask });
      }
    }
  }
  // Sort: 192.168.x.x first (most common home WiFi), then 10.x.x.x, then 172.16-31.x.x (often virtual adapters)
  ips.sort((a, b) => {
    const pri = ip => {
      if (ip.startsWith('192.168.')) return 0;
      if (ip.startsWith('10.')) return 1;
      return 2; // 172.x and others last
    };
    return pri(a.ip) - pri(b.ip);
  });
  return ips;
}

function getShareableLanIPs() {
  const privatePattern = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/;
  const noisyNamePattern = /(wireguard|vpn|vethernet|virtual|hyper-v|loopback|^tun|^ppp)/i;
  // Phone cellular interfaces, tunnels and carrier-grade NAT: never reachable from the LAN.
  const cellularNamePattern = /^(rmnet|ccmni|pdp|clat|v4-|tun|ppp)/i;
  const cgnatPattern = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;
  // A /32 address is a point-to-point tunnel (VPN, vendor gateways like vgate0), not a LAN.
  const all = getLanIPs().filter(({ name, ip, netmask }) =>
    !cellularNamePattern.test(name) && !cgnatPattern.test(ip) && netmask !== '255.255.255.255');
  const preferred = all.filter(({ name, ip }) => privatePattern.test(ip) && !noisyNamePattern.test(name));
  if (preferred.length) return preferred;

  const privateOnly = all.filter(({ ip }) => privatePattern.test(ip));
  return privateOnly.length ? privateOnly : all;
}

function startServer(port, attempt = 0) {
  // When PORT is explicitly set by the platform (Railway, etc.), do NOT retry
  // on a different port — the platform only routes traffic to the assigned $PORT.
  const isEnvPort = 'PORT' in process.env;
  const onListening = () => {
    activePort = port;
    const lanIPs = getShareableLanIPs();

    console.log('');
    console.log('  ╔══════════════════════════════════════╗');
    console.log('  ║    🎲  GameNest                     ║');
    console.log('  ╠══════════════════════════════════════╣');
    if (lanIPs.length === 0) {
      console.log(`  ║  http://localhost:${port}`);
    } else {
      for (const { name, ip } of lanIPs) {
        const url = `http://${ip}:${port}`;
        console.log(`  ║  ${url}${' '.repeat(38 - url.length)}║`);
      }
    }
    console.log('  ╠══════════════════════════════════════╣');
    console.log('  ║  Share the LAN address with others. ║');
    console.log('  ╚══════════════════════════════════════╝');
    console.log('  Enjoying GameNest? A star helps others find it / 好玩的话点个 star：');
    console.log('  https://github.com/absswds/GameNest');
    console.log('');
  };

  server.once('error', (err) => {
    if (isEnvPort) {
      console.error('Server error on platform-assigned port:', err.message);
      process.exit(1);
      return;
    }
    const nextPort = getNextPort(err.code, port);
    if (nextPort && attempt < MAX_PORT_RETRIES) {
      console.log(`Port ${port} unavailable (${err.code}), trying ${nextPort}...`);
      server.off('listening', onListening);
      setTimeout(() => startServer(nextPort, attempt + 1), 200);
      return;
    }
    console.error('Server error:', err.message);
  });

  server.once('listening', onListening);
  server.listen(port, '0.0.0.0');
}

startServer(PORT);

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(wssHeartbeat);
  for (const room of rooms.values()) clearAllRoomTimers(room);
  for (const client of wss.clients) {
    try { client.terminate(); } catch (e) {}
  }
  wss.close();
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

module.exports = { server, getActivePort: () => activePort };
