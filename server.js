const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const matchLib = require('./games/lib/match');
const { applyBotFallback } = require('./games/lib/bot-fallback');
// Two-player board games that support a best-of-N match (room option `bestOf`)
const MATCH_GAMES = ['chess', 'checkers', 'reversi', 'go9', 'gomoku', 'chinesechess'];
const startupLogPath = path.join(__dirname, 'android-startup.log');

// Language packs
const SERVER_LANGS = {
  zh: require('./lang/server-zh'),
  en: require('./lang/server-en'),
};
function serverT(room, key) {
  const lang = (room && room._lang) || 'zh';
  const pack = SERVER_LANGS[lang] || SERVER_LANGS.zh;
  return pack[key] || key;
}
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
const SLOW_GAMES = new Set(['chess', 'chinesechess', 'go9', 'gomoku', 'checkers', 'reversi', 'connect4', 'battleship',
  'rummikub', 'davinci', 'pool', 'minigolf', 'sheeptile']); // a long think is normal here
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

// LAN room list: public waiting rooms with available slots
app.get('/api/rooms', (req, res) => {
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
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  res.json({ rooms: list });
});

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
  if (!/^(::1|(::ffff:)?127\.)/.test(ip) || !token) return res.status(404).json({ error: 'not found' });
  for (const [roomId, room] of rooms) {
    const info = [...room.players.values()].find((p) => p.resumeToken === token);
    const standIn = info ? null : [...room.bots.entries()].find(([, b]) => b.standIn && b.standIn.resumeToken === token);
    if (!info && !standIn) continue;
    const seat = info ? (info.spectator ? -1 : info.index) : standIn[0];
    const gameMod = gameRegistry[room.game];
    const over = room.phase === 'playing' && room.state && room.state.winner !== null && room.state.winner !== undefined;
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
      checkMahjongRoundEnd(room);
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
      checkMahjongRoundEnd(room);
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
    _lang: lang || 'zh',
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
  room.players.set(ws, { name: 'Player 1', index: 0, avatar: freeAvatar(room), resumeToken: crypto.randomUUID(), disconnectedAt: null });
  rooms.set(roomId, room);
  return { roomId, room };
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
      const idleMs = (SLOW_GAMES.has(room.game) ? IDLE_ASK_SLOW_MS : IDLE_ASK_MS) * factor;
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

// Start a new match on game start, or when the previous match has finished.
function ensureMatch(room, fresh) {
  if (MATCH_GAMES.indexOf(room.game) === -1) { room.match = null; return; }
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
    if (!state || room.phase !== 'playing' || (state.winner !== null && state.winner !== undefined)) return false;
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
  // Mahjong multi-round: ensure tracking fields exist (first game / fresh state)
  if (room.game === 'mahjong-sichuan' || room.game === 'mahjong-cantonese') {
    if (!s.cumulativeScore) s.cumulativeScore = new Array(totalPlayers).fill(0);
    if (s.dealerIndex === undefined) s.dealerIndex = 0;
    if (!s.roundNumber) s.roundNumber = 1;
  }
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

// Mahjong: resolve a winner index to a fan total. Cantonese stores the resolved fan
// (incl. buy-tile bonus) on state.winInfo; Sichuan computes it via calculateScore.
function calculateMahjongScore(state, winnerIndex, gameMod) {
  // 粤麻（含走川麻入口的 cantonese 变体）：直接用 handleMove 里算好的 winInfo.fan。
  // 四川规则会访问 state.deck，而粤麻 state 只有 wall，绝不能用四川的 calculateScore。
  if (state._variants === 'cantonese') {
    if (state.winInfo && typeof state.winInfo.fan === 'number') {
      return { fan: state.winInfo.fan, details: [{ name: state.winInfo.type || '胡', fan: state.winInfo.fan }] };
    }
    return { fan: 1, details: [{ name: '平胡', fan: 1 }] };
  }
  // 四川：优先用游戏模块的 calculateScore
  if (gameMod && gameMod.calculateScore) {
    try { return gameMod.calculateScore(state, winnerIndex); } catch (e) {
      console.error('[mahjong] calculateScore error:', e.message);
    }
  }
  if (state.winInfo && typeof state.winInfo.fan === 'number') {
    return { fan: state.winInfo.fan, details: [{ name: state.winInfo.type || '胡', fan: state.winInfo.fan }] };
  }
  return { fan: 1, details: [{ name: '平胡', fan: 1 }] };
}

// Mahjong multi-round: when a round ends (phase === 'over'), convert each winner's
// fan to points, add to cumulative totals, and broadcast a round_end summary.
// Guarded by state._roundEndBroadcast so it fires once per round.
function endOfRound(room) {
  var state = room.state;
  if (!state || state._roundEndBroadcast) return;
  if (state.phase !== 'over') return;
  state._roundEndBroadcast = true;

  var gameMod = gameRegistry[room.game];
  var playerCount = state.hands.length;
  var roundScores = new Array(playerCount).fill(0);

  // Collect winners. Sichuan uses state.winners[] (may be empty on 荒庄),
  // Cantonese uses state.winner (single index, -1 = 荒庄).
  var winners = [];
  if (state.winners && state.winners.length > 0) {
    for (var wi = 0; wi < state.winners.length; wi++) {
      if (state.winners[wi] >= 0) winners.push(state.winners[wi]);
    }
  } else if (state.winner != null && state.winner >= 0) {
    winners.push(state.winner);
  }

  // Zero-sum settlement: a self-drawn win is paid by every player still in the hand, a win
  // off a discard by the discarder alone. In 血战 players who already won (earlier in
  // winners[]) have left the table and pay nothing for later wins.
  for (var w = 0; w < winners.length; w++) {
    var win = winners[w];
    var fan = calculateMahjongScore(state, win, gameMod).fan;
    var selfDraw = state._variants === 'cantonese'
      ? !(state.winInfo && state.winInfo.from >= 0)
      : !!(state._winSelfDraw && state._winSelfDraw[win]);
    var from = state._variants === 'cantonese'
      ? (state.winInfo ? state.winInfo.from : -1)
      : (state._winFrom && state._winFrom[win] !== undefined ? state._winFrom[win] : state._lastDiscardFrom);
    var payers = [];
    if (!selfDraw && Number.isInteger(from) && from >= 0 && from !== win) payers.push(from);
    else for (var q = 0; q < playerCount; q++) if (q !== win && (winners.indexOf(q) < 0 || winners.indexOf(q) > w)) payers.push(q);
    for (var pi = 0; pi < payers.length; pi++) {
      roundScores[payers[pi]] -= fan;
      roundScores[win] += fan;
    }
  }

  // 流局查花猪/查大叫罚分
  var penaltyResult = null;
  if (gameMod.calculatePenalties) {
    penaltyResult = gameMod.calculatePenalties(state);
    for (var p = 0; p < playerCount; p++) {
      if (penaltyResult.penalties[p]) {
        state._penalties[p] = (state._penalties[p] || 0) + penaltyResult.penalties[p];
      }
    }
  }

  if (!state.cumulativeScore) state.cumulativeScore = new Array(playerCount).fill(0);
  for (var i = 0; i < playerCount; i++) {
    state.cumulativeScore[i] = (state.cumulativeScore[i] || 0) + roundScores[i];
  }
  // 刮风下雨：杠收入累加到累计分 + 本局变动
  if (state._rain && state._gangScore) {
    for (var i2 = 0; i2 < playerCount; i2++) {
      if (state._gangScore[i2]) {
        state.cumulativeScore[i2] += state._gangScore[i2];
        roundScores[i2] += state._gangScore[i2];
      }
    }
  }
  // 流局罚分累加 + 本局变动
  if (state._penalties) {
    for (var i3 = 0; i3 < playerCount; i3++) {
      if (state._penalties[i3]) {
        state.cumulativeScore[i3] += state._penalties[i3];
        roundScores[i3] += state._penalties[i3];
      }
    }
  }

  broadcastRoom(room, {
    type: 'round_end',
    roundScores: roundScores,
    cumulativeScore: state.cumulativeScore.slice(),
    dealerIndex: state.dealerIndex,
    roundNumber: state.roundNumber,
    winners: winners,
    gangScore: state._gangScore ? state._gangScore.slice() : new Array(playerCount).fill(0),
    penalties: penaltyResult ? penaltyResult.details : [],
  });
}

// Detect a finished mahjong round and trigger the one-time settlement broadcast.
function checkMahjongRoundEnd(room) {
  if (!room || !room.state) return;
  if (room.game !== 'mahjong-sichuan' && room.game !== 'mahjong-cantonese') return;
  if (room.state.phase === 'over') endOfRound(room);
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
  // return early and skip endOfRound (bot wins would never add points).
  if ((room.game === 'mahjong-sichuan' || room.game === 'mahjong-cantonese') && state.phase === 'over') {
    endOfRound(room);
    return;
  }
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
      checkMahjongRoundEnd(room);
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

  // Find a bot that still needs to place ships
  var nextBotIdx = null, nextBot = null;
  for (const [idx, bot] of room.bots) {
    if (state.placedCount[idx] < state.shipSizes.length) {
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
      if (/^(电脑|Bot )\d+$/.test(nb.name || '')) nb.name = (room._lang === 'zh' ? '电脑' : 'Bot ') + (i + 1);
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
  bot.name = info.name + (room._lang === 'zh' ? '(电脑)' : ' (AI)');
  bot.avatar = info.avatar;
  bot.botDifficulty = null;
  bot.standIn = { name: info.name, resumeToken };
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
    const info = { name: uniqueRoomName(room, ws, bot.standIn.name), index, avatar: bot.avatar, resumeToken, disconnectedAt: null };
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

// ---- WebSocket Handler ----

wss.on('connection', (ws) => {
  ws._isAlive = true;
  ws.on('pong', () => { ws._isAlive = true; });
  ws.on('error', () => {});
  let currentRoomId = null;
  let currentRoom = null;
  let lastEmoteAt = 0;
  const takeToken = createRateLimiter(Date.now());

  // This socket is about to enter another room: free its seat in the old one first.
  const leaveCurrentRoom = () => {
    const room = currentRoom, roomId = currentRoomId;
    currentRoom = null;
    currentRoomId = null;
    if (!room) return;
    const info = room.players.get(ws);
    if (!info) return;
    if (info._disconnectTimer) clearTimeout(info._disconnectTimer);
    info._disconnectTimer = null;
    info.disconnectedAt = Date.now();
    expireSeat(room, roomId, ws, info, true);
  };

  const onMessage = (raw) => {
    const verdict = takeToken(Date.now());
    if (verdict === 'close') { ws.close(1008, 'rate limit'); return; }
    if (verdict === 'drop') return;
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    const { type, data } = msg;

    // --- create_room ---
    if (type === 'create_room') {
      const { game, lang } = data || {};
      ws._agent = !!(data && data.agent); // an AI client (mcp/): thinks slowly, cannot answer seat_waiting
      if (typeof game !== 'string' || !gameRegistry[game]) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'invalid_game_type') }));
        return;
      }
      if (currentRoom) leaveCurrentRoom();
      const result = createRoom(ws, game, typeof lang === 'string' && lang ? lang : 'zh');
      if (!result) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'create_room_failed') }));
        return;
      }
      currentRoomId = result.roomId;
      currentRoom = rooms.get(result.roomId);
      ws.send(JSON.stringify({
        type: 'room_created',
        roomId: result.roomId,
        game,
        maxPlayers: currentRoom.maxPlayers, minPlayers: minPlayersOf(currentRoom), botNightmare: hasNightmareBot(currentRoom),
        playerIndex: 0,
        players: roomPlayersList(currentRoom),
        phase: currentRoom.phase,
        options: currentRoom.options,
        isPrivate: !!currentRoom.isPrivate,
        resumeToken: currentRoom.players.get(ws).resumeToken,
      }));
      return;
    }

    // --- add_bot ---
    if (type === 'add_bot') {
      if (!currentRoom) return;
      if (ws !== currentRoom.hostWS) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_add_bot') }));
        return;
      }
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_started_add_bot') }));
        return;
      }
      const botMod = botRegistry[currentRoom.game];
      if (!botMod) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_no_ai') }));
        return;
      }
      // Find next available slot
      const occupied = new Set();
      for (const [, info] of currentRoom.players) occupied.add(info.index);
      for (const [idx] of currentRoom.bots) occupied.add(idx);
      let botIndex = -1;
      for (let i = 0; i < currentRoom.maxPlayers; i++) {
        if (!occupied.has(i)) { botIndex = i; break; }
      }
      if (botIndex === -1) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'room_full') }));
        return;
      }
      const bot = botMod.createBot(botIndex);
      bot.name = currentRoom._lang === 'zh' ? '电脑' + (botIndex + 1) : 'Bot ' + (botIndex + 1);
      bot.botDifficulty = null;
      if (!currentRoom.bots) currentRoom.bots = new Map();
      currentRoom.bots.set(botIndex, bot);
      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: currentRoom.phase,
        players: roomPlayersList(currentRoom),
      });
      return;
    }

    // --- remove_bot ---
    if (type === 'remove_bot') {
      if (!currentRoom) return;
      if (ws !== currentRoom.hostWS) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_remove_bot') }));
        return;
      }
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_started_remove_bot') }));
        return;
      }
      const { botIndex } = data || {};
      if (typeof botIndex === 'number' && currentRoom.bots.has(botIndex)) {
        // 只删除,不重排:Map key 就是座位号(真人也占着这些号码),
        // 重排到 0..n-1 会与真人座位编号相撞,导致客户端按索引显示时"电脑消失"。
        currentRoom.bots.delete(botIndex);
      }
      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: currentRoom.phase,
        players: roomPlayersList(currentRoom),
      });
      return;
    }

    // --- set_bot_difficulty ---
    if (type === 'set_bot_difficulty') {
      if (!currentRoom) return;
      if (ws !== currentRoom.hostWS) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_settings') }));
        return;
      }
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_started_no_settings') }));
        return;
      }
      const { playerIndex, difficulty } = data || {};
      if (!Number.isInteger(playerIndex) || !currentRoom.bots || !currentRoom.bots.has(playerIndex)) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'invalid_bot_target') }));
        return;
      }
      if (difficulty !== null && !['easy', 'normal', 'hard', 'nightmare'].includes(difficulty)) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'invalid_bot_difficulty') }));
        return;
      }
      currentRoom.bots.get(playerIndex).botDifficulty = difficulty;
      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: currentRoom.phase,
        players: roomPlayersList(currentRoom),
      });
      return;
    }

    // --- kick_player (host removes a human player from the room) ---
    if (type === 'kick_player') {
      if (!currentRoom) return;
      if (ws !== currentRoom.hostWS) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_kick') }));
        return;
      }
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'kick_disallowed_playing') }));
        return;
      }
      const { playerIndex } = data || {};
      if (typeof playerIndex !== 'number') return;
      let targetWS = null, targetInfo = null;
      for (const [w, info] of currentRoom.players) {
        if (info.index === playerIndex) { targetWS = w; targetInfo = info; break; }
      }
      if (!targetInfo) return; // 不是真人（bot 由 remove_bot 处理）
      // 房主不能踢自己
      let hostIndex = -1;
      for (const [w, info] of currentRoom.players) {
        if (w === currentRoom.hostWS) { hostIndex = info.index; break; }
      }
      if (targetInfo.index === hostIndex) return;
      currentRoom.players.delete(targetWS);
      currentRoom.readyPlayers.delete(playerIndex);
      if (targetWS.readyState === 1) {
        targetWS.send(JSON.stringify({ type: 'kicked', reason: serverT(currentRoom, 'kicked_by_host') }));
        setTimeout(() => { try { targetWS.close(); } catch (e) {} }, 120);
      }
      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: currentRoom.phase,
        players: roomPlayersList(currentRoom),
      });
      return;
    }

    // --- seat_decision (the host's answer to seat_waiting) ---
    if (type === 'seat_decision') {
      const { index, action } = data || {};
      const room = currentRoom;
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
      return;
    }

    // --- page_hidden (the player looks at another app / tab, or is back) ---
    if (type === 'page_hidden') {
      const info = currentRoom && currentRoom.players.get(ws);
      if (info) info.hiddenAt = data && data.hidden ? info.hiddenAt || Date.now() : null;
      return;
    }

    // --- join_room ---
    if (type === 'join_room') {
      const { roomId, resumeToken, lang } = data || {};
      ws._agent = !!(data && data.agent);
      const room = typeof roomId === 'string' ? rooms.get(roomId) : null;
      if (!room) {
        ws.send(JSON.stringify({ type: 'error', code: 'ROOM_NOT_FOUND', message: serverT(currentRoom, 'room_not_found') }));
        return;
      }
      if (currentRoom && currentRoom !== room) leaveCurrentRoom();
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
        // The host's seat may have run out (or been given up) while nobody else was connected to take the role.
        const hostInfo = room.hostWS === oldWs ? info : room.players.get(room.hostWS);
        const newHost = !hostInfo || !!hostInfo._left;
        if (room.hostWS === oldWs || newHost) room.hostWS = ws;
        currentRoomId = roomId;
        currentRoom = room;
        ws.send(JSON.stringify({ type: 'room_joined', roomId, game: room.game, maxPlayers: room.maxPlayers, minPlayers: minPlayersOf(room), botNightmare: hasNightmareBot(room),
          playerIndex: gameSeat(info), players: roomPlayersList(room), state: viewFor(room, gameSeat(info)), match: room.match || null, phase: room.phase,
          spectator: !!info.spectator, spectators: roomSpectatorsList(room),
          options: room.options, isPrivate: !!room.isPrivate, resumeToken: info.resumeToken }));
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
        currentRoomId = roomId;
        currentRoom = room;
        ws.send(JSON.stringify({
          type: 'room_joined',
          roomId,
          game: room.game,
          maxPlayers: room.maxPlayers, minPlayers: minPlayersOf(room), botNightmare: hasNightmareBot(room),
          playerIndex: gameSeat(existing[1]),
          players: roomPlayersList(room),
          spectator: !!existing[1].spectator, spectators: roomSpectatorsList(room),
          state: viewFor(room, gameSeat(existing[1])), match: room.match || null,
          phase: room.phase,
          options: room.options,
          isPrivate: !!room.isPrivate,
          resumeToken: info.resumeToken,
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
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'room_full') }));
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
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'room_full') }));
        return;
      }
      room.players.set(ws, { name: `Player ${idx + 1}`, index: idx, avatar: freeAvatar(room), resumeToken: crypto.randomUUID(), disconnectedAt: null, spectator });
      // Nobody else here: a host who left hands over to the newcomer, one who only dropped keeps the role
      const newHost = hostGone ? pickNewHost(room) : null;
      const hostMoved = !!newHost && (newHost !== ws || hostLeft);
      if (hostMoved) room.hostWS = newHost;
      currentRoomId = roomId;
      currentRoom = room;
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
        resumeToken: room.players.get(ws).resumeToken,
      }));
      sendToRoom(room, {
        type: 'player_joined',
        players: roomPlayersList(room),
        spectators: roomSpectatorsList(room),
        phase: room.phase,
      }, ws);
      if (hostMoved) broadcastHostChanged(room);
      return;
    }

    // --- player_ready ---
    if (type === 'player_ready') {
      if (!currentRoom) return;
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_started') }));
        return;
      }
      const info = currentRoom.players.get(ws);
      if (!info) return;

      if (currentRoom.readyPlayers.has(info.index)) {
        currentRoom.readyPlayers.delete(info.index);
      } else {
        currentRoom.readyPlayers.add(info.index);
      }
      if (currentRoom.readyPlayers.size > 0) {
        currentRoom.phase = 'ready';
      } else {
        currentRoom.phase = 'lobby';
      }

      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: currentRoom.phase,
        players: roomPlayersList(currentRoom),
      });
      return;
    }

    // --- ready_nudge (host taps "remind them": everyone not ready yet gets a prompt; 10 s cooldown) ---
    if (type === 'ready_nudge') {
      if (!currentRoom || ws !== currentRoom.hostWS || currentRoom.phase === 'playing') return;
      const now = Date.now();
      if (currentRoom._readyNudgeAt && now - currentRoom._readyNudgeAt < 10000) return;
      currentRoom._readyNudgeAt = now;
      const host = currentRoom.players.get(ws);
      for (const [client, info] of currentRoom.players) {
        if (client !== ws && !currentRoom.readyPlayers.has(info.index) && client.readyState === 1) {
          client.send(JSON.stringify({ type: 'ready_nudge', by: host ? host.name : '' }));
        }
      }
      return;
    }

    // --- start_game ---
    if (type === 'start_game') {
      if (!currentRoom) return;
      if (ws !== currentRoom.hostWS) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_start') }));
        return;
      }
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_started') }));
        return;
      }
      const gameMod = gameRegistry[currentRoom.game];
      const totalPlayers = currentRoom.players.size + (currentRoom.bots ? currentRoom.bots.size : 0);
      const minPlayers = (gameMod && gameMod.minPlayers) || 2;
      if (totalPlayers > (currentRoom.maxPlayers || totalPlayers)) return;
      if (totalPlayers < minPlayers) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'min_players').replace('%s', minPlayers) }));
        return;
      }
      // Pressing Start is the host saying they are ready; only the others must tap Ready.
      const hostInfo = currentRoom.players.get(ws);
      const allReady = Array.from(currentRoom.players.values())
        .every(p => p === hostInfo || currentRoom.readyPlayers.has(p.index));
      if (allReady && hostInfo) currentRoom.readyPlayers.add(hostInfo.index);
      if (!allReady) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'all_ready_required') }));
        return;
      }

      seatSpectators(currentRoom);
      compactSeats(currentRoom); // seats must be 0..n-1 for initGame
      // return_to_room clears the state; a start from the waiting room needs a fresh one
      if (!currentRoom.state) currentRoom.state = gameMod.createState();
      currentRoom.phase = 'playing';
      rearmOfflineSeats(currentRoom);
      applyRuntimeState(currentRoom, totalPlayers);
      // 麻将首局随机坐庄：不让房主默认当庄先摸牌先出牌
      if (currentRoom.game === 'mahjong-sichuan' || currentRoom.game === 'mahjong-cantonese') {
        currentRoom.state.dealerIndex = Math.floor(Math.random() * totalPlayers);
      }
      if (gameMod && gameMod.initGame) {
        gameMod.initGame(currentRoom.state, totalPlayers);
      }

      ensureMatch(currentRoom, true);
      broadcastGameView(currentRoom, 'game_started');
      scheduleRealtimeGame(currentRoom);
      scheduleBotMove(currentRoom);
      return;
    }

    // --- swap_seat ---
    if (type === 'swap_seat') {
      if (!currentRoom) return;
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_started_no_swap') }));
        return;
      }
      const { fromIndex, toIndex } = data || {};
      const validSeat = (n) => Number.isInteger(n) && n >= 0 && n < currentRoom.maxPlayers;
      if (!validSeat(fromIndex) || !validSeat(toIndex)) return;
      if (fromIndex === toIndex) return;
      // Only the host may rearrange other people's seats; everyone may move their own.
      const swapper = currentRoom.players.get(ws);
      if (ws !== currentRoom.hostWS && !(swapper && (swapper.index === fromIndex || swapper.index === toIndex))) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'swap_own_seat_only') }));
        return;
      }

      const fromPlayer = Array.from(currentRoom.players.entries())
        .find(([, info]) => info.index === fromIndex);
      const toPlayer = Array.from(currentRoom.players.entries())
        .find(([, info]) => info.index === toIndex);

      if (fromPlayer) currentRoom.players.get(fromPlayer[0]).index = toIndex;
      if (toPlayer) currentRoom.players.get(toPlayer[0]).index = fromIndex;

      // Swap bots (rebuilt for their new seat)
      if (currentRoom.bots) {
        const fromBot = currentRoom.bots.get(fromIndex);
        const toBot = currentRoom.bots.get(toIndex);
        currentRoom.bots.delete(fromIndex);
        currentRoom.bots.delete(toIndex);
        if (fromBot) currentRoom.bots.set(toIndex, moveBot(currentRoom, fromBot, toIndex));
        if (toBot) currentRoom.bots.set(fromIndex, moveBot(currentRoom, toBot, fromIndex));
      }

      // Swap ready states
      const fromReady = currentRoom.readyPlayers.has(fromIndex);
      const toReady = currentRoom.readyPlayers.has(toIndex);
      currentRoom.readyPlayers.delete(fromIndex);
      currentRoom.readyPlayers.delete(toIndex);
      if (fromReady) currentRoom.readyPlayers.add(toIndex);
      if (toReady) currentRoom.readyPlayers.add(fromIndex);

      // Transfer host: not needed - hostWS is a socket, not a seat index, so the host follows its player.

      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: currentRoom.phase,
        players: roomPlayersList(currentRoom),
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
      return;
    }

    // --- set_option ---
    if (type === 'set_option') {
      if (!currentRoom) return;
      if (ws !== currentRoom.hostWS) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_settings') }));
        return;
      }
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_started_no_settings') }));
        return;
      }
      const { key, value } = data || {};
      if (typeof key !== 'string' || !key || key === '__proto__' || key === 'constructor' || key === 'prototype') return;
      currentRoom.options[key] = value;
      if (key === 'isPrivate') currentRoom.isPrivate = !!value;
      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: currentRoom.phase,
        players: roomPlayersList(currentRoom),
        options: currentRoom.options,
        isPrivate: !!currentRoom.isPrivate,
      });
      return;
    }

    // --- set_private ---
    if (type === 'set_private') {
      if (!currentRoom) return;
      if (ws !== currentRoom.hostWS) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_settings') }));
        return;
      }
      if (currentRoom.phase === 'playing') {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_started_no_settings') }));
        return;
      }
      const priv = !!(data && data.isPrivate);
      currentRoom.isPrivate = priv;
      currentRoom.options.isPrivate = priv;
      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: currentRoom.phase,
        players: roomPlayersList(currentRoom),
        options: currentRoom.options,
        isPrivate: !!currentRoom.isPrivate,
      });
      return;
    }

    // --- set_name ---
    if (type === 'set_name') {
      if (!currentRoom) return;
      const info = currentRoom.players.get(ws);
      if (!info) return;
      const { name } = data || {};
      const clean = sanitizeText(name);
      if (clean.length > 0 && clean.length <= 8) {
        info.name = uniqueRoomName(currentRoom, ws, clean);
        broadcastRoom(currentRoom, { type: 'room_update', phase: currentRoom.phase, players: roomPlayersList(currentRoom) });
      }
      return;
    }

    // --- set_avatar ---
    if (type === 'set_avatar') {
      if (!currentRoom) return;
      const info = currentRoom.players.get(ws);
      if (!info) return;
      const { avatar } = data || {};
      const cleanAv = sanitizeText(avatar);
      if (cleanAv && cleanAv.length <= 4) {
        info.avatar = cleanAv;
        broadcastRoom(currentRoom, { type: 'room_update', phase: currentRoom.phase, players: roomPlayersList(currentRoom) });
      }
      return;
    }

    // --- spectator_nudge (someone watching tells the table they are waiting; 30 s cooldown) ---
    if (type === 'spectator_nudge') {
      if (!currentRoom) return;
      const info = currentRoom.players.get(ws);
      if (!info || !info.spectator) return;
      const now = Date.now();
      if (info._nudgeAt && now - info._nudgeAt < 30000) return;
      info._nudgeAt = now;
      for (const [client, other] of currentRoom.players) {
        if (client !== ws && !other.spectator && client.readyState === 1) {
          client.send(JSON.stringify({ type: 'spectator_nudge', name: info.name }));
        }
      }
      return;
    }

    // --- emote (quick emoji / short phrase in waiting room or playing; 1 per 1.5 s per connection) ---
    if (type === 'emote') {
      if (!currentRoom) return;
      const info = currentRoom.players.get(ws);
      if (!info) return;
      const id = typeof msg.id === 'string' ? msg.id : (data && typeof data.id === 'string' ? data.id : '');
      if (!EMOTE_IDS.has(id)) return;
      const now = Date.now();
      if (lastEmoteAt && now - lastEmoteAt < EMOTE_COOLDOWN_MS) return;
      lastEmoteAt = now;
      broadcastRoom(currentRoom, {
        type: 'emote',
        seat: gameSeat(info),
        name: info.name,
        id,
      });
      return;
    }

    // --- game_move ---
    if (type === 'game_move') {
      if (!currentRoom) return;
      const gameMod = gameRegistry[currentRoom.game];
      if (!gameMod) return;
      const playerInfo = currentRoom.players.get(ws);
      if (!playerInfo) return;
      if (playerInfo.spectator) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'spectator_wait'), code: 'spectator_wait' }));
        return;
      }
      // After return_to_room / before start there is no state to move on.
      if (currentRoom.phase !== 'playing' || !currentRoom.state) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_not_playing'), code: 'game_not_playing' }));
        return;
      }

      syncAbsentSeats(currentRoom);
      let err;
      try {
        err = gameMod.handleMove(data, currentRoom.state, playerInfo.index);
      } catch (e) {
        console.error(`[${currentRoom.game}] handleMove threw:`, e);
        err = 'g_invalid_action';
      }
      if (err) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, err), code: err }));
        // A non-fatal wrong sudoku entry costs a life: let everyone see it now, not on the next tick.
        if (currentRoom.game === 'sudoku' && err === 'su_wrong') broadcastGameView(currentRoom, 'game_state');
        return;
      }
      if (currentRoom._waitSince) currentRoom._waitSince.delete(playerInfo.index); // they are playing: the wait starts over

      // High-frequency moves (drawguess strokes) broadcast a small delta instead of the full state.
      const delta = gameMod.moveDelta ? gameMod.moveDelta(data, currentRoom.state, playerInfo.index) : null;
      if (delta) {
        broadcastRoom(currentRoom, { type: 'game_delta', delta });
        return;
      }

      skipDisconnectedTurn(currentRoom);

      // Mahjong: settle the round before broadcasting the 'over' game_state so the
      // settlement panel draws with the already-updated cumulativeScore (no stale flash).
      checkMahjongRoundEnd(currentRoom);
      broadcastGameView(currentRoom, 'game_state');
      scheduleBotMove(currentRoom);
      return;
    }

    // --- request_restart (non-host asks the host to start a new game) ---
    if (type === 'request_restart') {
      if (!currentRoom) return;
      if (ws === currentRoom.hostWS) return; // host uses game_restart directly
      const requester = currentRoom.players.get(ws);
      // Tell the host someone wants to restart.
      if (currentRoom.hostWS && currentRoom.hostWS.readyState === 1) {
        currentRoom.hostWS.send(JSON.stringify({
          type: 'restart_requested',
          by: requester ? requester.name : 'Player',
        }));
      }
      return;
    }

    // --- game_restart ---
    if (type === 'game_restart') {
      if (!currentRoom) return;
      if (ws !== currentRoom.hostWS) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_restart') }));
        return;
      }
      const gameMod = gameRegistry[currentRoom.game];
      if (!gameMod) return;
      // Restart is for a game that is (or just was) running; from the lobby the host must use
      // start_game, which enforces ready/min-player checks.
      if (currentRoom.phase !== 'playing' || !currentRoom.state) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'game_not_playing'), code: 'game_not_playing' }));
        return;
      }
      clearAllRoomTimers(currentRoom); // old bot / phase / 24-point timers must not leak into the new game
      const totalPlayers = countSeats(currentRoom);
      const minPlayersR = gameMod.minPlayers || 2;
      if (totalPlayers < minPlayersR) {
        scheduleBotMove(currentRoom);
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'min_players').replace('%s', minPlayersR) }));
        return;
      }

      // Mahjong multi-round: snapshot the previous round's tracking fields
      // before createState() replaces the state object.
      var prevMJ = null;
      if (currentRoom.state && (currentRoom.game === 'mahjong-sichuan' || currentRoom.game === 'mahjong-cantonese')) {
        prevMJ = {
          cumulativeScore: currentRoom.state.cumulativeScore,
          dealerIndex: currentRoom.state.dealerIndex,
          roundNumber: currentRoom.state.roundNumber,
          // Sichuan: state.winners[] (array, empty on 荒庄); Cantonese: state.winner (single index, -1 = 荒庄)
          winners: currentRoom.state.winners,
          winner: currentRoom.state.winner,
        };
      }
      // 大老二：累计分跨局保留（人数变了就重新算）
      var prevBT = null;
      if (currentRoom.state && currentRoom.game === 'bigtwo' && Array.isArray(currentRoom.state.cumulativeScore) &&
          currentRoom.state.cumulativeScore.length === totalPlayers) {
        prevBT = {
          cumulativeScore: currentRoom.state.cumulativeScore,
          roundNumber: (currentRoom.state.roundNumber || 1) + (currentRoom.state.winner != null ? 1 : 0),
        };
      }
      const hadSpectator = Array.from(currentRoom.players.values()).some(info => info.spectator);
      // Texas: chips and dealer carry over between hands (games/texas.js carryOver decides; it starts a
      // fresh session when the session is over). Snapshot seated indices BEFORE seatSpectators() so a
      // newly seated spectator taking a departed player's slot never inherits their old stack (e.g. 0 chips).
      var prevTexas = (currentRoom.game === 'texas' && !hadSpectator) ? currentRoom.state : null;
      var texasSeats = prevTexas
        ? Array.from(currentRoom.players.values(), info => info.index).concat(Array.from(currentRoom.bots.keys())).sort((a, b) => a - b)
        : null;
      seatSpectators(currentRoom); // people who watched this game play the next one
      // 多局比赛：上一局已分出结果、比赛还没结束时交换座位，轮流先手
      if (currentRoom.match && !currentRoom.match.over && currentRoom.state && currentRoom.state.winner != null) {
        swapMatchSeats(currentRoom);
      }
      compactSeats(currentRoom);
      rearmOfflineSeats(currentRoom);
      currentRoom.state = gameMod.createState();
      applyRuntimeState(currentRoom, totalPlayers);
      if (prevTexas) gameMod.carryOver(prevTexas, currentRoom.state, totalPlayers, texasSeats);

      // 麻将多局：庄家/累计分必须在 initGame 之前写回，
      // 因为 initGame 要按 dealerIndex 发牌决定谁先摸（写在后面就永远是 0 号先手）。
      if (prevMJ) {
        const sameTable = !hadSpectator && Array.isArray(prevMJ.cumulativeScore) && prevMJ.cumulativeScore.length === totalPlayers;
        currentRoom.state.cumulativeScore = sameTable ? prevMJ.cumulativeScore : new Array(totalPlayers).fill(0);
        var nextDealer;
        var hadWinner = false;
        if (prevMJ.winners && prevMJ.winners.length > 0 && prevMJ.winners[0] >= 0) {
          nextDealer = prevMJ.winners[0]; // 胡牌者坐庄
          hadWinner = true;
        } else if (prevMJ.winner != null && prevMJ.winner >= 0) {
          nextDealer = prevMJ.winner; // Cantonese 胡牌者坐庄
          hadWinner = true;
        }
        if (!hadWinner || nextDealer >= totalPlayers) {
          nextDealer = ((prevMJ.dealerIndex || 0) + 1) % totalPlayers; // 荒庄或庄家离席时顺时针轮庄
        }
        currentRoom.state.dealerIndex = nextDealer;
        currentRoom.state.roundNumber = sameTable ? ((prevMJ.roundNumber || 1) + 1) : 1;
      }
      if (prevBT) {
        currentRoom.state.cumulativeScore = prevBT.cumulativeScore;
        currentRoom.state.roundNumber = prevBT.roundNumber;
      }

      if (gameMod && gameMod.initGame) {
        gameMod.initGame(currentRoom.state, totalPlayers);
      }

      currentRoom.phase = 'playing';
      ensureMatch(currentRoom, false);

      broadcastGameView(currentRoom, 'game_state');
      scheduleRealtimeGame(currentRoom);
      scheduleBotMove(currentRoom);
      return;
    }

    // --- release_seat (lobby is creating/joining another room: free the seat this browser left behind) ---
    // Without this the old seat (and host role) stays for the whole grace period, but its resume
    // token is about to be overwritten, so nobody could ever come back to it.
    if (type === 'release_seat') {
      const { roomId, resumeToken } = data || {};
      const room = typeof roomId === 'string' && rooms.get(roomId);
      if (!room || typeof resumeToken !== 'string' || !resumeToken) return;
      const seat = Array.from(room.players.entries()).find(([, i]) => i.resumeToken === resumeToken);
      if (!seat || !seat[1].disconnectedAt) return; // still connected somewhere: leave it alone
      if (seat[1]._disconnectTimer) clearTimeout(seat[1]._disconnectTimer);
      expireSeat(room, roomId, seat[0], seat[1], true);
      return;
    }

    // --- leave_room (go back to lobby, with grace period for resume) ---
    if (type === 'leave_room') {
      if (!currentRoom) return;
      const info = currentRoom.players.get(ws);
      if (!info) return;
      // Don't delete immediately: short grace while others wait for this player's move, long one otherwise
      const inGame = isGameRunning(currentRoom) && !info.spectator;
      info.disconnectedAt = Date.now();
      info._left = true; // the socket close that follows must not re-arm this timer
      armSeatTimer(currentRoom, ws, info, inGame && pickNewHost(currentRoom) ? LEAVE_GRACE_MS : LOBBY_GRACE_MS);
      ws.send(JSON.stringify({ type: 'left_room' }));
      announceAbsentSeats(currentRoom);
      // Nothing is running: the others need a host who is there
      if (!inGame && ws === currentRoom.hostWS) {
        const next = pickNewHost(currentRoom);
        if (next) {
          currentRoom.hostWS = next;
          broadcastHostChanged(currentRoom);
          sendToRoom(currentRoom, { type: 'room_update', phase: currentRoom.phase, players: roomPlayersList(currentRoom) }, ws);
        }
      }
      return;
    }

    // --- return_to_room ---
    if (type === 'return_to_room') {
      if (!currentRoom) return;
      // Mid-game only the host may abort the table; anyone may leave once the game is over.
      if (currentRoom.phase === 'playing' && ws !== currentRoom.hostWS && !isGameOver(currentRoom.state)) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'host_only_return_midgame') }));
        return;
      }
      currentRoom.phase = 'lobby';
      currentRoom.readyPlayers = new Set();
      currentRoom.state = null;
      clearAllRoomTimers(currentRoom);
      seatSpectators(currentRoom);
      // Back in the waiting room a stand-in has nothing to keep: free the seat for a person
      for (const [index, bot] of currentRoom.bots) if (bot.standIn) currentRoom.bots.delete(index);
      broadcastRoom(currentRoom, {
        type: 'room_update',
        phase: 'lobby',
        players: roomPlayersList(currentRoom),
        options: currentRoom.options,
      });
      return;
    }

    // --- next_round (24 game multi-round) ---
    if (type === 'next_round') {
      if (!currentRoom) return;
      if (currentRoom.game !== 'twentyfour') return;
      const state = currentRoom.state;
      const playerInfo = currentRoom.players.get(ws);
      if (currentRoom.phase !== 'playing' || !state || !playerInfo) return;
      if (playerInfo.spectator) {
        ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'spectator_wait'), code: 'spectator_wait' }));
        return;
      }
      // Only once the round is really over: stops a click on a running round (or two players
      // clicking together) from skipping rounds.
      if (state.phase !== 'round_end') return;
      let seatedCount = 0;
      for (const [, info] of currentRoom.players) {
        if (!info.spectator) seatedCount++;
      }
      const totalPlayers = seatedCount + (currentRoom.bots ? currentRoom.bots.size : 0);

      if (state.currentRound >= state.maxRounds) {
        state.phase = 'over';
        let bestWins = -1, best = -1;
        for (let i = 0; i < state.roundsWon.length; i++) {
          if (state.roundsWon[i] > bestWins) { bestWins = state.roundsWon[i]; best = i; }
        }
        state.winner = best;
        broadcastGameView(currentRoom, 'game_state');
        return;
      }

      state.currentRound++;
      state.phase = 'playing';
      state.roundWinner = null;
      state.solutions = [];
      state.playerSubmissions = {};
      applyRuntimeState(currentRoom, totalPlayers);
      // Generate new numbers (use the game module's function)
      gameRegistry['twentyfour'].initGame(state, totalPlayers);
      broadcastGameView(currentRoom, 'game_state');
      scheduleBotMove(currentRoom);
      return;
    }
  };

  // Any exception from a message (a game module bug, a malformed payload) must only fail that
  // one message: an uncaught throw in a ws listener would take the whole server down.
  ws.on('message', (raw) => {
    try {
      onMessage(raw);
    } catch (e) {
      console.error('[ws message] handler threw:', e);
      try {
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'error', message: serverT(currentRoom, 'g_invalid_action'), code: 'g_invalid_action' }));
      } catch (e2) { /* socket already gone */ }
    }
  });

  ws.on('close', () => {
    if (currentRoom && currentRoomId) {
      const info = currentRoom.players.get(ws);
      if (!info) return;
      const room = currentRoom;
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

module.exports = { server, getActivePort: () => activePort };
