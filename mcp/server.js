'use strict';
// GameNest MCP server: lets an AI agent play GameNest as a normal player seat.
// stdout is reserved for the MCP stdio transport; all logs go to stderr.
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const WebSocket = require('ws');
const { McpServer, createMcpHandler, localhostAllowedOrigins, originValidationResponse } = require('@modelcontextprotocol/server');
const { serveStdio } = require('@modelcontextprotocol/server/stdio');
const { z } = require('zod');
const guides = require('./move-guides');
const { svgToStrokes, renderPng, splitStrokesForStream } = require('./draw');
const { isMyTurn, isGameOver, turnHint } = require('./turn');
const { compactState } = require('./compact');
const { toBotState } = require('../bots/lib/bot-state');

const ROOT = path.resolve(__dirname, '..');
const URL_BASE = process.env.GAMENEST_URL || 'ws://localhost:3000';
const log = (...a) => console.error('[gamenest-mcp]', ...a);

// ---------- game metadata ----------
function loadCatalog() {
  try {
    const w = {};
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/js/game-catalog.js'), 'utf8'), { window: w, document: {}, navigator: {} });
    return w.gameCatalog || {};
  } catch (e) { return {}; }
}
function stripHtml(s) {
  return String(s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&') // last, so that &amp;lt; stays the text &lt;
    .replace(/\s+/g, ' ')
    .trim();
}
function loadTutorialsEn() {
  try {
    let picked = null;
    const w = { _pickAll: (_zh, en) => { picked = en; return en; } };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/js/tutorials.js'), 'utf8'), { window: w, document: {}, navigator: {} });
    if (typeof w.showGameTutorial === 'function') w.showGameTutorial('__mcp_extract__');
    return picked || {};
  } catch (e) { return {}; }
}
let tutorialsEnCache = null;
function getTutorialsEn() {
  if (!tutorialsEnCache) tutorialsEnCache = loadTutorialsEn();
  return tutorialsEnCache;
}
function formatRules(entry) {
  if (!entry || !Array.isArray(entry.sections)) return null;
  return entry.sections
    .map((s) => {
      const h = stripHtml(s && s.h);
      const p = stripHtml(s && s.p);
      return h ? h + ': ' + p : p;
    })
    .filter(Boolean)
    .join('\n\n');
}
function listGames() {
  const catalog = loadCatalog();
  return fs.readdirSync(path.join(ROOT, 'games'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => f.replace(/\.js$/, ''))
    .map((id) => {
      const mod = gameMod(id);
      // games/ also holds word lists, question banks and the like
      if (!mod || typeof mod.createState !== 'function' || typeof mod.handleMove !== 'function') return null;
      const c = catalog[id] || {};
      return {
        id, name: c.name || id,
        minPlayers: mod.minPlayers || 2, maxPlayers: mod.maxPlayers || c.maxPlayers || 2,
        hasBot: fs.existsSync(path.join(ROOT, 'bots', id + '.js')),
        realtime: !!mod.realtime,
      };
    })
    .filter(Boolean);
}
const gameMod = (id) => { try { return require(path.join(ROOT, 'games', id)); } catch (e) { return null; } };

// ---------- session (one WebSocket per process) ----------
const S = {
  ws: null, roomId: null, game: null, mySeat: null, resumeToken: null,
  phase: null, players: [], options: {}, match: null, state: null,
  seq: 0,            // increments on every state broadcast
  lastError: null,   // {seq, message, code, at}
  leaving: false, reconnecting: false, lent: false,
  // drawguess canvas change tracking (for stage guesser wait_for_turn and stroke group IDs)
  canvasVersion: 0, lastSeenCanvas: 0, lastSeenCanvasHadStrokes: false,
  lastSeenRound: null, lastCanvasFingerprint: '0', nextGroupId: 1,
  // what wait_for_turn already told the agent, so calling it again blocks instead of repeating itself
  roundEndSeen: null, correctSeen: 0,
};
const listeners = new Set();
const notify = () => { for (const f of Array.from(listeners)) f(); };
const resetCanvasTracking = () => {
  S.canvasVersion = 0; S.lastSeenCanvas = 0; S.lastSeenCanvasHadStrokes = false;
  S.lastSeenRound = null; S.lastCanvasFingerprint = '0'; S.nextGroupId = 1;
  S.roundEndSeen = null; S.correctSeen = 0;
};
const resetRoom = () => {
  S.match = null; S.roomId = null; S.resumeToken = null; S.state = null; S.phase = null; S.mySeat = null; S.game = null;
  resetCanvasTracking();
};
const strokesOf = (st) => (st && (st.strokes || (st.myTask && st.myTask.strokes))) || [];
function canvasFingerprint(strokes) {
  if (!Array.isArray(strokes) || strokes.length === 0) return '0';
  const first = strokes[0], last = strokes[strokes.length - 1];
  const lp = last && Array.isArray(last.pts) && last.pts.length ? last.pts[last.pts.length - 1] : null;
  return strokes.length + ':' + ((first && first.g) || '') + ':' + ((last && last.g) || '') + ':' + (last && last.pts ? last.pts.length : 0) + ':' + (lp ? lp.x + ',' + lp.y : '');
}
function maxGroupId(strokes) {
  let m = 0;
  for (const s of strokes || []) {
    if (s && Number.isInteger(s.g) && s.g > m) m = s.g;
  }
  return m;
}

function connect() {
  if (S.ws && S.ws.readyState === WebSocket.OPEN) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL_BASE);
    const t = setTimeout(() => { try { ws.terminate(); } catch (e) { /* ignore */ } reject(new Error('connect timeout: ' + URL_BASE)); }, 8000);
    ws.on('open', () => { clearTimeout(t); S.ws = ws; resolve(); });
    ws.on('error', (e) => { clearTimeout(t); log('ws error', e.message); reject(new Error('cannot connect to ' + URL_BASE + ': ' + e.message)); });
    ws.on('message', (raw) => { let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; } onMessage(m); });
    ws.on('close', () => {
      if (S.ws === ws) S.ws = null;
      if (S.roomId && S.resumeToken && !S.leaving) autoResume();
    });
  });
}

// Reconnect with the resume token (same mechanism as public/js/room-client.js).
async function autoResume() {
  if (S.reconnecting) return;
  S.reconnecting = true;
  for (let i = 0; i < 10 && !S.leaving && S.roomId; i++) {
    await new Promise((r) => setTimeout(r, 1000 * Math.min(i + 1, 5)));
    try {
      await connect();
      S.ws.send(JSON.stringify({ type: 'join_room', data: { roomId: S.roomId, resumeToken: S.resumeToken, lang: 'en', agent: true } }));
      log('resumed room', S.roomId);
      break;
    } catch (e) { log('resume attempt failed', e.message); }
  }
  S.reconnecting = false;
}

function applyRoomInfo(m) {
  if (m.roomId) S.roomId = m.roomId;
  if (m.game) S.game = m.game;
  if (typeof m.playerIndex === 'number') S.mySeat = m.playerIndex;
  if (m.resumeToken) S.resumeToken = m.resumeToken;
  if (m.phase) S.phase = m.phase;
  if (m.players) S.players = m.players;
  if (m.options) S.options = m.options;
  if ('match' in m) S.match = m.match;
  if ('state' in m && m.state) {
    S.state = m.state;
    if (S.game === 'drawguess') {
      const st = m.state;
      const strokes = strokesOf(st);
      const fp = canvasFingerprint(strokes);
      const roundKey = (st.round || 0) + ':' + (st.drawerIndex !== undefined ? st.drawerIndex : '') + ':' + (st.mode || '') + ':' + (st.phase || '');
      if (roundKey !== S.lastSeenRound) {
        S.lastSeenRound = roundKey;
        S.canvasVersion = strokes.length > 0 ? 1 : 0;
        S.lastSeenCanvas = 0;
        S.lastSeenCanvasHadStrokes = false;
        S.lastCanvasFingerprint = fp;
        S.nextGroupId = Math.max(1, maxGroupId(strokes) + 1);
      } else if (fp !== S.lastCanvasFingerprint) {
        S.canvasVersion++;
        S.lastCanvasFingerprint = fp;
        const mg = maxGroupId(strokes);
        if (mg >= S.nextGroupId) S.nextGroupId = mg + 1;
      }
    }
    S.seq++;
  }
}

// drawguess strokes arrive as deltas on the current canvas instead of a full game_state
function applyDelta(d) {
  const task = S.state && S.state.myTask;
  if (!d || !task || !Array.isArray(task.strokes)) return;
  if (d.op === 'stroke' && d.stroke) {
    task.strokes.push(d.stroke);
    if (Number.isInteger(d.stroke.g) && d.stroke.g >= S.nextGroupId) S.nextGroupId = d.stroke.g + 1;
  } else if (d.op === 'trim') task.strokes.length = Math.min(task.strokes.length, d.n || 0);
  S.canvasVersion++;
  S.lastCanvasFingerprint = canvasFingerprint(task.strokes);
  S.seq++;
}

function onMessage(m) {
  switch (m.type) {
    case 'room_created': S.match = null; applyRoomInfo(m); break; // fresh room: drop the previous room's match
    case 'game_started': applyRoomInfo(m); S.phase = 'playing'; break;
    case 'game_state': applyRoomInfo(m); if (m.state) S.phase = 'playing'; break;
    case 'game_delta': applyDelta(m.delta); break;
    case 'player_index_updated': S.mySeat = m.playerIndex; break;
    case 'left_room': case 'kicked': resetRoom(); break;
    case 'seat_lent': S.lent = true; break; // the host let a bot play our seat
    case 'room_joined': S.lent = false; applyRoomInfo(m); break;
    case 'error': S.lastError = { seq: S.seq, message: m.message, code: m.code || null, at: Date.now() }; break;
    default: applyRoomInfo(m);
  }
  if ((m.type === 'room_update' && m.phase === 'lobby') || m.type === 'game_changed') {
    S.state = null;
    resetCanvasTracking();
  }
  notify();
}

async function connectAndSend(type, data) {
  await connect();
  S.ws.send(JSON.stringify({ type, data: data || {} }));
}

// Send and wait for the first reaction: server error, predicate true (default: new state), or timeout.
async function sendAndWait(type, data, pred, ms) {
  await connect();
  S.lastError = null; // an old error must not outlive the next action
  const errBefore = S.lastError;
  const seqBefore = S.seq;
  return new Promise((resolve) => {
    const done = (r) => { clearTimeout(t); listeners.delete(fn); resolve(r); };
    const fn = () => {
      if (S.lastError && S.lastError !== errBefore) return done({ ok: false, error: S.lastError.message, code: S.lastError.code });
      if (pred ? pred() : S.seq !== seqBefore) done({ ok: true });
    };
    const t = setTimeout(() => done({ ok: true, unconfirmed: true }), ms || 2000);
    listeners.add(fn);
    S.ws.send(JSON.stringify({ type, data: data || {} }));
  });
}

// Wait until the roster shows the new name, so create/join do not answer with "Player 1"
function setName(name) {
  const n = name || 'Claude';
  return sendAndWait('set_name', { name: n }, () => S.players.some((p) => p.index === S.mySeat && p.name === n), 1000);
}

// ---------- derived info ----------
function actorInfo() {
  const st = S.state;
  if (!st || S.phase !== 'playing') return { currentActor: null, pendingActors: null, isMyTurn: false, over: false };
  const gm = S.game && gameMod(S.game);
  let actor = st.currentPlayer;
  try { if (gm && gm.getCurrentActor) actor = gm.getCurrentActor(st); } catch (e) { /* ignore */ }
  let pending = null;
  try { if (gm && gm.getPendingActors) pending = gm.getPendingActors(st); } catch (e) { /* ignore */ }
  const over = isGameOver(st);
  const mine = !over && isMyTurn(S.game, st, S.mySeat);
  return { currentActor: Number.isInteger(actor) ? actor : null, pendingActors: pending, isMyTurn: mine, over };
}
function snapshot(includeState, full) {
  const a = actorInfo();
  const out = {
    connected: !!(S.ws && S.ws.readyState === WebSocket.OPEN),
    roomId: S.roomId, game: S.game, mySeat: S.mySeat, phase: S.phase,
    isHost: !!S.players.find((p) => p.index === S.mySeat && p.isHost),
    players: S.players, options: S.options, match: S.match,
    seq: S.seq, currentActor: a.currentActor, pendingActors: a.pendingActors,
    isMyTurn: a.isMyTurn, gameOver: a.over,
    winner: S.state ? (S.state.winner === undefined ? null : S.state.winner) : null,
    lastError: S.lastError ? S.lastError.message : null,
  };
  if (includeState) out.state = full ? S.state : compactState(S.game, S.state);
  return out;
}
function isStageGuesserWaiting() {
  const st = S.state;
  if (S.game !== 'drawguess' || S.phase !== 'playing' || !st || isGameOver(st)) return false;
  if (st.mode !== 'stage' || st.phase !== 'playing') return false;
  if (S.mySeat === st.drawerIndex) return false;
  if ((st.myTask && st.myTask.correct) || (st.correct && st.correct[S.mySeat])) return false;
  return true;
}
function isRoundEndState() {
  const st = S.state;
  return !!st && (st.phase === 'round_end' || st.phase === 'round_result');
}
const roundKeyOf = (st) => (st.round || 0) + ':' + (st.drawerIndex === undefined ? '' : st.drawerIndex);
const correctCount = (st) => Object.keys((st && st.correct) || {}).length;
// "It is my turn" but there is nothing to do yet: a drawer whose picture is up and is waiting for guesses,
// or a turtle soup host (typed questions) with no question to answer.
function isActorWaiting() {
  const st = S.state;
  if (!st || S.phase !== 'playing' || st.phase === undefined) return false;
  if (S.game === 'drawguess' && st.mode === 'stage' && st.phase === 'playing' && S.mySeat === st.drawerIndex) {
    return canvasStrokes().length > 0 && correctCount(st) <= S.correctSeen;
  }
  if (S.game === 'turtlesoup' && st.phase === 'ask' && st.host === S.mySeat && st.talkMode === 'chat') {
    return !(st.feed || []).some((it) => it && it.kind === 'q' && !it.a);
  }
  return false;
}

// Whisper mode drawings are plain stroke arrays inside the task or the revealed chain
function whisperStrokes(step) {
  const st = S.state;
  if (!st || st.mode !== 'whisper') return null;
  if (step !== undefined) {
    const c = st.chain && st.chain[step] && st.chain[step].content;
    if (!Array.isArray(c)) throw new Error('chain step ' + step + ' has no drawing you can see (drawings of other players are visible in the reveal phase; state.chain lists the steps)');
    return c;
  }
  const prev = st.myTask && st.myTask.prevContent;
  if (Array.isArray(prev)) return prev;
  const drawn = (st.chain || []).filter((c) => c && Array.isArray(c.content));
  return drawn.length ? drawn[drawn.length - 1].content : [];
}
const imageBlock = (strokes, opts) => ({ type: 'image', data: renderPng(strokes, 2, opts).toString('base64'), mimeType: 'image/png' });

function canDrawNow() {
  const t = S.state && S.state.myTask;
  return S.game === 'drawguess' && !!t && (!!t.canDraw || t.type === 'draw');
}
function drawError() {
  const st = S.state;
  if (S.game !== 'drawguess' || !st) return 'drawing only works in a running drawguess game';
  if (st.phase === 'choosing' && st.myTask && st.myTask.type === 'choose') return 'pick your word first: make_move({"type":"choose_word","index":0}), then draw';
  return 'not the drawer right now (phase ' + st.phase + '): call wait_for_turn';
}

function canvasHasUnseen() {
  if (S.canvasVersion === S.lastSeenCanvas) return false;
  return canvasStrokes().length > 0 || S.lastSeenCanvasHadStrokes;
}

// ---------- MCP ----------
const stateOutputSchema = z.looseObject({
  connected: z.boolean(),
  roomId: z.string().nullable(),
  game: z.string().nullable(),
  mySeat: z.number().int().nullable(),
  phase: z.string().nullable(),
  isHost: z.boolean(),
  players: z.any(),
  options: z.any(),
  match: z.any(),
  seq: z.number().int(),
  currentActor: z.number().int().nullable(),
  pendingActors: z.array(z.any()).nullish(),
  isMyTurn: z.boolean(),
  gameOver: z.boolean(),
  winner: z.any(),
  lastError: z.string().nullable(),
  reason: z.enum(['my_turn', 'game_over', 'round_end', 'canvas_changed', 'timeout']).optional(),
  hint: z.string().optional(),
  state: z.any(),
});
const canvasStrokes = () => strokesOf(S.state);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ensureUnlent = async () => {
  if (S.lent && S.roomId) await sendAndWait('join_room', { roomId: S.roomId, resumeToken: S.resumeToken, lang: 'en', agent: true }, () => !S.lent, 3000);
};
const SERVER_INSTRUCTIONS = [
  'GameNest lets you play LAN multiplayer games as one normal player seat over WebSocket.',
  'Typical loop: (1) list_games to see available game ids; (2) create_room (host) or join_room(roomId) to join humans; (3) optionally add_bot / set_option, then ready and start_game (host); (4) call get_rules(game) once for plain-text rules and move format; (5) loop wait_for_turn -> inspect state (call get_state with full:true if a compacted field was trimmed) -> make_move(move, expectSeq) until gameOver.',
  'Use suggest_move to get a legal move from the built-in bot on your visible view (returns null if unsupported or the bot fails).',
  'wait_for_turn returns reason: my_turn (including acknowledgement/vote phases — follow hint), canvas_changed (drawguess guesser: includes the canvas PNG image block), round_end (twentyfour: call next_round; drawguess: wait for the next round), game_over, or timeout.',
  'In Draw & Guess (drawguess; room option mode "stage" = live guessing, "whisper" = draw/guess chain): as drawer use draw(svg) (streams strokes and returns the updated canvas PNG), check with get_canvas(grid:true), and fix with undo_stroke/clear_canvas; as guesser call wait_for_turn to get canvas PNG updates and guess with make_move({"type":"stage_guess","text":"..."}).',
  'When make_move is rejected, read the returned error and help line (in drawguess, wrong:true only means your guess was wrong — try again).',
].join(' ');
const needRoom = () => { if (!S.roomId) throw new Error('not in a room: call create_room or join_room first'); };
const roomAction = (type, label, mk) => async (args) => {
  needRoom();
  const r = await sendAndWait(type, mk ? mk(args) : {}, null, 1500);
  if (!r.ok) throw new Error(r.error);
  return Object.assign({ done: label }, snapshot(false));
};

// The remaining room messages the browser client can send (drawguess strokes/guesses go through make_move).
const EXTRA = ['swap_seat', 'kick_player', 'set_avatar', 'set_name'];

function createServer() {
  const server = new McpServer({ name: 'gamenest', version: '1.0.0' }, { instructions: SERVER_INSTRUCTIONS });
  const text = (o) => ({ content: [{ type: 'text', text: typeof o === 'string' ? o : JSON.stringify(o) }] });
  const tool = (name, cfg, fn) => {
    const config = {
      title: cfg.title,
      description: cfg.description,
      inputSchema: cfg.inputSchema || {},
      annotations: Object.assign({ openWorldHint: false }, cfg.annotations),
    };
    if (cfg.outputSchema) config.outputSchema = cfg.outputSchema;
    return server.registerTool(name, config, async (args) => {
      try {
        // A bot was put on our seat while we were thinking: any new call takes it back first
        await ensureUnlent();
        const res = await fn(args || {});
        const out = text(res);
        if (cfg.outputSchema) out.structuredContent = res;
        return out;
      } catch (e) { return { isError: true, content: [{ type: 'text', text: String((e && e.message) || e) }] }; }
    });
  };

  tool('list_games', {
    title: 'List Games',
    description: 'List available games: id, name, min/max players, whether a built-in bot exists. 列出可玩的游戏。',
    annotations: { readOnlyHint: true },
  }, async () => listGames());

  tool('get_rules', {
    title: 'Get Rules',
    description: 'Get the move JSON format, plain-text English rules (when available), and notes for a game. 获取某游戏的规则与出招格式。',
    inputSchema: { game: z.string() },
    annotations: { readOnlyHint: true, idempotentHint: true },
  }, async ({ game }) => {
    if (!guides[game]) throw new Error('unknown game: ' + game);
    const out = {
      game,
      moveGuide: guides[game],
      note: 'Inspect get_state().state for exact fields; suggest_move gives a legal move from the built-in bot.',
    };
    const rules = formatRules(getTutorialsEn()[game]);
    if (rules) out.rules = rules;
    return out;
  });

  tool('create_room', {
    title: 'Create Room',
    description: 'Create a room for a game and become the host (seat 0). 创建房间。',
    inputSchema: { game: z.string(), name: z.string().max(8).optional() },
  }, async ({ game, name }) => {
    S.leaving = false;
    const r = await sendAndWait('create_room', { game, lang: 'en', agent: true }, () => !!S.roomId && S.game === game, 3000);
    if (!r.ok || r.unconfirmed) throw new Error(r.error || 'create_room failed (no response)');
    await setName(name);
    return snapshot(false);
  });

  tool('join_room', {
    title: 'Join Room',
    description: 'Join an existing room by room id (shown in the browser). 加入房间。',
    inputSchema: { roomId: z.string(), name: z.string().max(8).optional() },
  }, async ({ roomId, name }) => {
    S.leaving = false;
    const id = roomId.toUpperCase();
    const r = await sendAndWait('join_room', { roomId: id, lang: 'en', agent: true }, () => S.roomId === id, 3000);
    if (!r.ok || r.unconfirmed) throw new Error(r.error || 'join_room failed (no response)');
    await setName(name);
    return snapshot(false);
  });

  tool('add_bot', {
    title: 'Add Bot',
    description: 'Host only, before start: add a built-in bot to the next free seat. 添加电脑玩家。',
  }, roomAction('add_bot', 'add_bot'));

  tool('remove_bot', {
    title: 'Remove Bot',
    description: 'Host only, before start: remove the bot at a seat. 移除电脑。',
    inputSchema: { seat: z.number().int() },
    annotations: { destructiveHint: true },
  }, roomAction('remove_bot', 'remove_bot', ({ seat }) => ({ botIndex: seat })));

  tool('set_option', {
    title: 'Set Room Option',
    description: 'Host only, before start: set a room option (e.g. key bestOf, value 3). 设置房间选项。',
    inputSchema: { key: z.string(), value: z.any() },
    annotations: { idempotentHint: true },
  }, roomAction('set_option', 'set_option', ({ key, value }) => ({ key, value })));

  tool('ready', {
    title: 'Toggle Ready',
    description: 'Toggle my ready flag. Every human must be ready before start_game. 准备/取消准备。',
  }, roomAction('player_ready', 'ready toggled'));

  tool('start_game', {
    title: 'Start Game',
    description: 'Host only: start the game (all humans ready, enough seats). 开始游戏。',
  }, async () => {
    needRoom();
    const r = await sendAndWait('start_game', {}, () => S.phase === 'playing' && !!S.state, 3000);
    if (!r.ok) throw new Error(r.error);
    return snapshot(true);
  });

  tool('get_state', {
    title: 'Get Game State',
    description: 'Latest game state as seen by my seat (compacted by default to trim long histories, shot frames, strokes, and undo snapshots; pass full:true for the untouched view), plus mySeat, currentActor, isMyTurn, winner, players, seq. 获取当前局面。',
    inputSchema: { full: z.boolean().optional() },
    outputSchema: stateOutputSchema,
    annotations: { readOnlyHint: true, idempotentHint: true },
  }, async ({ full }) => snapshot(true, !!full));

  server.registerTool('wait_for_turn', {
    title: 'Wait for Turn',
    description: 'Block until it is my turn, the game ends, a round ends, timeout (default 60s, max 120s), or (drawguess stage guesser) the drawing changes and settles for 1.5s (max 8s). reason is my_turn | canvas_changed | game_over | round_end | timeout. When reason is canvas_changed, an image block with the canvas PNG is also attached. 等待轮到我/画布更新/游戏结束。',
    inputSchema: { timeoutSec: z.number().min(1).max(120).optional() },
    outputSchema: stateOutputSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => {
    try {
      await ensureUnlent();
      const timeoutSec = args && args.timeoutSec;
      const ms = Math.min(timeoutSec || 60, 120) * 1000;
      const directReason = () => {
        if (!S.roomId) return 'timeout';
        const a = actorInfo();
        if (a.over) return 'game_over';
        // drawguess moves on by itself, so report a round end once and then block until the next round
        if (isRoundEndState()) return S.game === 'drawguess' && S.roundEndSeen === roundKeyOf(S.state) ? null : 'round_end';
        if (isStageGuesserWaiting() || isActorWaiting()) return null;
        if (a.isMyTurn) return 'my_turn';
        return null;
      };
      let reason = directReason();
      if (!reason) {
        reason = await new Promise((resolve) => {
          let settled = false;
          let settleTimer = null;
          let maxChangeTimer = null;
          let lastVer = S.canvasVersion;
          const finish = (r) => {
            if (settled) return;
            settled = true;
            clearTimeout(overallTimer);
            if (settleTimer) clearTimeout(settleTimer);
            if (maxChangeTimer) clearTimeout(maxChangeTimer);
            listeners.delete(onNotify);
            resolve(r);
          };
          const checkCanvas = () => {
            if (!isStageGuesserWaiting()) {
              if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
              if (maxChangeTimer) { clearTimeout(maxChangeTimer); maxChangeTimer = null; }
              lastVer = S.canvasVersion;
              return;
            }
            if (!canvasHasUnseen()) return;
            if (settleTimer && S.canvasVersion === lastVer) return;
            lastVer = S.canvasVersion;
            if (settleTimer) clearTimeout(settleTimer);
            settleTimer = setTimeout(() => finish('canvas_changed'), 1500);
            if (!maxChangeTimer) maxChangeTimer = setTimeout(() => finish('canvas_changed'), 8000);
          };
          const onNotify = () => {
            const r = directReason();
            if (r) { finish(r); return; }
            checkCanvas();
          };
          const overallTimer = setTimeout(() => finish('timeout'), ms);
          listeners.add(onNotify);
          // Start timers immediately if unseen strokes are already on the canvas (e.g. joined mid-round)
          checkCanvas();
        });
      }
      const snap = snapshot(true);
      snap.reason = reason;
      if (S.state && S.game === 'drawguess') {
        if (reason === 'round_end') S.roundEndSeen = roundKeyOf(S.state);
        S.correctSeen = correctCount(S.state);
      }
      if (reason === 'round_end') {
        snap.hint = S.game === 'drawguess'
          ? 'Round ended: wait a few seconds for the next round to start automatically, then call wait_for_turn.'
          : 'Round finished: call next_round to start the next one.';
      } else if (reason === 'my_turn') {
        const h = turnHint(S.game, S.state, S.mySeat);
        if (h) snap.hint = h;
        const prev = S.state && S.state.myTask && S.state.myTask.prevContent;
        if (S.game === 'drawguess' && Array.isArray(prev)) {
          return { content: [{ type: 'text', text: JSON.stringify(snap) }, imageBlock(prev)], structuredContent: snap };
        }
      } else if (reason === 'timeout' && isStageGuesserWaiting()) {
        snap.hint = 'No new strokes yet. You may guess at any time with make_move({"type":"stage_guess","text":"..."}), or call wait_for_turn again.';
      } else if (reason === 'timeout' && isActorWaiting()) {
        snap.hint = 'Nothing new to act on yet: call wait_for_turn again.';
      } else if (reason === 'canvas_changed') {
        const strokes = canvasStrokes();
        S.lastSeenCanvas = S.canvasVersion;
        S.lastSeenCanvasHadStrokes = strokes.length > 0;
        snap.hint = 'Drawing updated: inspect the attached canvas PNG and guess with make_move({"type":"stage_guess","text":"..."}), or call wait_for_turn to watch more.';
        return {
          content: [{ type: 'text', text: JSON.stringify(snap) }, imageBlock(strokes)],
          structuredContent: snap,
        };
      }
      return { content: [{ type: 'text', text: JSON.stringify(snap) }], structuredContent: snap };
    } catch (e) { return { isError: true, content: [{ type: 'text', text: String((e && e.message) || e) }] }; }
  });

  tool('make_move', {
    title: 'Make Move',
    description: 'Send a game move object (see get_rules). Optional expectSeq (seq from get_state) rejects stale moves. 出招。',
    inputSchema: { move: z.record(z.string(), z.any()), expectSeq: z.number().int().optional() },
  }, async ({ move, expectSeq }) => {
    needRoom();
    if (typeof expectSeq === 'number' && expectSeq !== S.seq) {
      return { ok: false, stale: true, error: 'state changed since seq ' + expectSeq, help: 'Call get_state() to get the latest state and seq before retrying.', seq: S.seq };
    }
    const r = await sendAndWait('game_move', move, null, 2000);
    const a = actorInfo();
    if (!r.ok && S.game === 'drawguess' && r.code === 'dg_wrong_try_again') {
      return {
        ok: false,
        wrong: true,
        code: r.code,
        error: 'Wrong guess — try again! (Not a system error.)',
        seq: S.seq,
        isMyTurn: a.isMyTurn,
        gameOver: a.over,
      };
    }
    const out = Object.assign({}, r, { seq: S.seq, isMyTurn: a.isMyTurn, gameOver: a.over });
    if (!r.ok && S.game && guides[S.game]) out.help = guides[S.game];
    return out;
  });

  // ---------- drawguess: see and draw the canvas ----------
  server.registerTool('get_canvas', {
    title: 'Get Drawing Canvas',
    description: 'drawguess only: the drawing you are allowed to see as a PNG image (280x280 coordinates, shown at 2x) plus stroke count. Stage mode: the live canvas. Whisper mode: the drawing you have to guess, or with step:n the drawing at state.chain[n] (reveal phase). Pass grid:true to draw light 40-unit grid lines and coordinate labels (AI image only; players never see them). 查看画布（可选 grid:true 显示坐标网格）。',
    inputSchema: { grid: z.boolean().optional(), step: z.number().int().min(0).optional() },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  }, async (args) => {
    try {
      await ensureUnlent();
      if (S.game !== 'drawguess') throw new Error('get_canvas only works in drawguess');
      const grid = !!(args && args.grid);
      let strokes = whisperStrokes(args && args.step);
      if (!strokes) {
        strokes = canvasStrokes();
        S.lastSeenCanvas = S.canvasVersion;
        S.lastSeenCanvasHadStrokes = strokes.length > 0;
      }
      return { content: [
        imageBlock(strokes, { grid }),
        { type: 'text', text: JSON.stringify({ strokes: strokes.length, grid, phase: S.state && S.state.phase }) },
      ] };
    } catch (e) { return { isError: true, content: [{ type: 'text', text: String((e && e.message) || e) }] }; }
  });

  server.registerTool('draw', {
    title: 'Draw on Canvas',
    description:
      'drawguess, drawer only: draw an SVG on the 280x280 canvas (streams progressively to players, max 140 segments per call within ~8s; returns the updated canvas PNG + strokesSent). ' +
      'In whisper mode one call is your whole drawing: it is submitted at once and cannot be edited. ' +
      'How to draw well: (1) Plan first by listing each part with coordinates before calling draw. ' +
      '(2) Draw large and centred on the 280x280 canvas (roughly x/y 30-250). ' +
      '(3) Draw the main outline first, then add telling details. ' +
      '(4) Use distinct colours (stroke="#hex" or named colour) and sensible stroke-width. ' +
      '(5) Never write letters or numbers. ' +
      '(6) Check the returned image and fix mistakes with undo_stroke (removes whole strokes) or clear_canvas. ' +
      'Supported: line, rect, circle, ellipse, polyline, polygon, path (M L H V C S Q T A Z). Outlines only (no transform, no fills; fill-only shapes are outlined). ' +
      'Example (simple house with a sun): <svg viewBox="0 0 280 280"><rect x="60" y="130" width="140" height="110" stroke="#6d4c41" stroke-width="6"/><polygon points="45,130 130,60 215,130" stroke="#e53935" stroke-width="6"/><rect x="112" y="180" width="36" height="60" stroke="#8d6e63" stroke-width="5"/><rect x="78" y="150" width="28" height="28" stroke="#1e88e5" stroke-width="4"/><rect x="154" y="150" width="28" height="28" stroke="#1e88e5" stroke-width="4"/><circle cx="228" cy="58" r="24" stroke="#fb8c00" stroke-width="5"/><line x1="228" y1="22" x2="228" y2="10" stroke="#fdd835" stroke-width="4"/><line x1="258" y1="58" x2="270" y2="58" stroke="#fdd835" stroke-width="4"/><line x1="205" y1="81" x2="196" y2="90" stroke="#fdd835" stroke-width="4"/><line x1="251" y1="81" x2="260" y2="90" stroke="#fdd835" stroke-width="4"/><line x1="20" y1="240" x2="260" y2="240" stroke="#43a047" stroke-width="5"/></svg> ' +
      '画家专用：先规划各部位坐标，再在 280x280 画布上居中画大、先轮廓后细节、用颜色区分、不写字不写数字，画完看返回图片并用 undo_stroke 修改。',
    inputSchema: { svg: z.string().max(20000) },
    annotations: { openWorldHint: false },
  }, async (args) => {
    try {
      await ensureUnlent();
      needRoom();
      const st = S.state;
      if (!canDrawNow()) throw new Error(drawError());
      const rawStrokes = svgToStrokes(args && args.svg);
      if (st.mode === 'whisper') {
        if (rawStrokes.length > 140) throw new Error('too many strokes (' + rawStrokes.length + ', max 140): simplify the SVG');
        const r = await sendAndWait('game_move', { type: 'submit', content: rawStrokes }, null, 2000);
        if (!r.ok) throw new Error(r.error);
        return { content: [
          { type: 'text', text: JSON.stringify({ ok: true, submitted: true, strokesSent: rawStrokes.length, hint: 'Drawing submitted. Call wait_for_turn.' }) },
          imageBlock(rawStrokes),
        ] };
      }
      const existing = canvasStrokes();
      const budget = Math.min(140, Math.max(0, 6000 - existing.length));
      if (budget === 0) throw new Error('canvas is full (6000 segment limit reached): call clear_canvas or undo_stroke first');
      if (rawStrokes.length > budget) {
        throw new Error('too many strokes (' + rawStrokes.length + ') for remaining segment budget (' + budget + ', max 140/call and 6000/round): simplify the SVG or split into smaller draw calls');
      }
      const roundAtStart = st.round;
      const startGroupId = Math.max(S.nextGroupId || 1, maxGroupId(existing) + 1);
      const segments = splitStrokesForStream(rawStrokes, budget, startGroupId);
      S.nextGroupId = startGroupId + rawStrokes.length;
      const sentGroups = new Set();
      let segmentsSent = 0;
      let stopped = null;
      let error = null;
      for (const seg of segments) {
        const cur = S.state;
        if (!cur || S.game !== 'drawguess' || cur.round !== roundAtStart || cur.phase !== 'playing' || !cur.myTask || !cur.myTask.canDraw) {
          stopped = 'round_ended';
          break;
        }
        const t0 = Date.now();
        const r = await sendAndWait('game_move', { type: 'stage_stroke', stroke: seg }, null, 1000);
        if (!r.ok) {
          if (r.code === 'dg_round_ended' || r.code === 'dg_cannot_draw_now' || r.code === 'g_game_over' || r.code === 'dg_canvas_full') {
            stopped = r.code;
          }
          error = r.error;
          break;
        }
        sentGroups.add(seg.g);
        segmentsSent++;
        // Pace <= ~18 msg/s (< 20 msg/s) so humans see strokes appear smoothly and call finishes within ~8s.
        const waitMs = 55 - (Date.now() - t0);
        if (waitMs > 0) await sleep(waitMs);
      }
      const after = canvasStrokes();
      S.lastSeenCanvas = S.canvasVersion;
      S.lastSeenCanvasHadStrokes = after.length > 0;
      const summary = {
        ok: !error,
        strokesSent: sentGroups.size,
        segmentsSent,
        hint: stopped
          ? 'Drawing stopped early (' + stopped + ').'
          : error
            ? 'Drawing stopped on error; check the attached image.'
            : 'Check the attached canvas image; fix mistakes with undo_stroke(count) or clear_canvas, or add more detail with draw.',
      };
      if (stopped) summary.stopped = stopped;
      if (error) summary.error = error;
      return { content: [
        { type: 'text', text: JSON.stringify(summary) },
        imageBlock(after),
      ] };
    } catch (e) { return { isError: true, content: [{ type: 'text', text: String((e && e.message) || e) }] }; }
  });

  const drawerMove = async (move) => {
    needRoom();
    const st = S.state;
    if (S.game !== 'drawguess' || !st || !st.myTask || !st.myTask.canDraw) throw new Error(drawError());
    const r = await sendAndWait('game_move', move, null, 1500);
    return Object.assign({}, r, { strokesLeft: canvasStrokes().length });
  };

  tool('undo_stroke', {
    title: 'Undo Canvas Stroke',
    description: 'drawguess, drawer only: remove the last count whole strokes (default 1, removing every streamed segment belonging to each stroke) so everyone sees the fix. 撤销最近几整笔。',
    inputSchema: { count: z.number().int().min(1).max(60).optional() },
  }, async ({ count }) => {
    needRoom();
    const st = S.state;
    if (S.game !== 'drawguess' || !st || !st.myTask || !st.myTask.canDraw) throw new Error(drawError());
    const want = Math.min(count || 1, 60);
    let undone = 0;
    for (let i = 0; i < want; i++) {
      if (canvasStrokes().length === 0) break;
      // Omit count so games/drawguess.js removes the whole trailing stroke group `g`.
      const r = await sendAndWait('game_move', { type: 'stage_undo' }, null, 1500);
      if (!r.ok) return { ok: false, undone, error: r.error, strokesLeft: canvasStrokes().length };
      undone++;
    }
    return { ok: true, undone, strokesLeft: canvasStrokes().length };
  });

  tool('clear_canvas', {
    title: 'Clear Canvas',
    description: 'drawguess, drawer only: wipe the whole canvas. 清空画布。',
    annotations: { destructiveHint: true },
  }, async () => drawerMove({ type: 'stage_clear' }));

  tool('suggest_move', {
    title: 'Suggest Move',
    description: 'Run the project built-in bot on my current view to propose a move (null if unsupported or it fails). 让内置电脑给出建议。',
    annotations: { readOnlyHint: true },
  }, async () => {
    needRoom();
    if (!S.state) return { move: null, reason: 'no state yet' };
    if (S.game === 'sudoku') return { move: sudokuHint(S.state), seq: S.seq };
    let botMod;
    try { botMod = require(path.join(ROOT, 'bots', S.game)); } catch (e) { return { move: null, reason: 'no bot for ' + S.game }; }
    try {
      const bot = botMod.createBot(S.mySeat);
      const view = toBotState(S.game, JSON.parse(JSON.stringify(S.state)), S.mySeat);
      let move = bot.getMove(view, S.mySeat);
      // Timed bots (quizrace) return {} while "thinking"; a few back-to-back calls make them answer now
      for (let i = 0; i < 4 && move && typeof move === 'object' && !Object.keys(move).length; i++) move = bot.getMove(view, S.mySeat);
      return { move: move === undefined ? null : move, seq: S.seq };
    } catch (e) { return { move: null, reason: 'bot failed: ' + e.message }; }
  });

  tool('restart', {
    title: 'Restart Game',
    description: 'Host: restart the game after it ends; non-host: ask the host to restart. 重新开始。',
  }, async () => {
    needRoom();
    const isHost = snapshot(false).isHost;
    const r = await sendAndWait(isHost ? 'game_restart' : 'request_restart', {}, isHost ? null : () => true, 2500);
    if (!r.ok) throw new Error(r.error);
    return snapshot(true);
  });

  tool('next_round', {
    title: 'Next Round',
    description: 'Advance to the next round (twentyfour only). 24点下一轮。',
  }, async () => {
    needRoom();
    const r = await sendAndWait('next_round', {}, null, 2000);
    if (!r.ok) throw new Error(r.error);
    return snapshot(true);
  });

  tool('return_to_room', {
    title: 'Return to Room',
    description: 'Go back to the room lobby after a game. 回到房间大厅。',
  }, roomAction('return_to_room', 'return_to_room'));

  tool('change_game', {
    title: 'Change Game',
    description: 'Host: switch the room to another game, everybody stays seated (drops a running game). Others: vote for it. 房主换游戏 / 其他人投票。',
    inputSchema: { game: z.string() },
  }, async ({ game }) => {
    needRoom();
    const isHost = snapshot(false).isHost;
    const r = await sendAndWait(isHost ? 'change_game' : 'vote_game', { game }, isHost ? () => S.game === game && !S.state : () => true, 2500);
    if (!r.ok) throw new Error(r.error);
    return Object.assign(isHost ? {} : { voted: game }, snapshot(false));
  });

  tool('send_message', {
    title: 'Send Room Message',
    description: 'Send another room message: swap_seat {fromIndex, toIndex}, kick_player {playerIndex} (host, before start), set_avatar {avatar: a01-a20 or one emoji}, set_name {name}. 换座、踢人、改头像/名字。',
    inputSchema: { type: z.enum(EXTRA), data: z.record(z.string(), z.any()).optional() },
  }, async ({ type, data }) => {
    needRoom();
    const r = await sendAndWait(type, data || {}, () => false, 800);
    if (!r.ok) throw new Error(r.error);
    return Object.assign({ sent: type }, snapshot(false));
  });

  tool('leave_room', {
    title: 'Leave Room',
    description: 'Leave the current room and give up the seat. 离开房间。',
    annotations: { destructiveHint: true },
  }, async () => {
    S.leaving = true;
    if (S.ws && S.ws.readyState === WebSocket.OPEN) await sendAndWait('leave_room', {}, () => !S.roomId, 1500);
    resetRoom();
    return { left: true };
  });

  return server;
}

// Sudoku's bot reads the hidden solution, so solve the visible board instead.
function sudokuHint(v) {
  if (!Array.isArray(v.board)) return null;
  const g = v.board.map((row) => row.map((c) => (c && c.value) || 0));
  const ok = (r, c, n) => {
    for (let i = 0; i < 9; i++) if (g[r][i] === n || g[i][c] === n) return false;
    const br = r - r % 3, bc = c - c % 3;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (g[br + i][bc + j] === n) return false;
    return true;
  };
  const blanks = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (!g[r][c]) blanks.push([r, c]);
  const solve = (k) => {
    if (k === blanks.length) return true;
    const [r, c] = blanks[k];
    for (let n = 1; n <= 9; n++) if (ok(r, c, n)) { g[r][c] = n; if (solve(k + 1)) return true; }
    g[r][c] = 0; return false;
  };
  if (!blanks.length || !solve(0)) return null;
  const [r, c] = blanks[0];
  return { type: 'fill', row: r, col: c, val: g[r][c] };
}

// Transport: stdio by default (Claude, Cursor, Codex, Gemini CLI... all spawn it as a subprocess).
// `--http[=port]` or MCP_HTTP_PORT serves the same tools over Streamable HTTP at /mcp for any other MCP client
// or a remote agent. Bound to 127.0.0.1 unless MCP_HTTP_HOST says otherwise; there is no auth, so keep it local.
const httpArg = process.argv.find((a) => a === '--http' || a.startsWith('--http='));
const httpPort = httpArg ? Number(httpArg.split('=')[1] || process.env.MCP_HTTP_PORT || 3333) : Number(process.env.MCP_HTTP_PORT || 0);

async function startHttp(port) {
  // Node 18 has no global Web Crypto by default; the SDK's HTTP transport calls crypto.randomUUID().
  if (!globalThis.crypto) globalThis.crypto = require('crypto').webcrypto;
  const host = process.env.MCP_HTTP_HOST || '127.0.0.1';
  const mcpHandler = createMcpHandler(() => createServer(), {
    onerror: (e) => log('http error', e.message),
  });
  const srv = http.createServer(async (req, res) => {
    if (!req.url || !req.url.startsWith('/mcp')) { res.writeHead(404).end(); return; }
    try {
      let url;
      try { url = new URL(req.url, 'http://' + (req.headers.host || host + ':' + port)); }
      catch (e) { url = new URL(req.url, 'http://' + host + ':' + port); }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) { for (const x of v) headers.append(k, x); }
        else if (v !== undefined) headers.set(k, v);
      }
      let body;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        body = Buffer.concat(chunks);
      }
      const ac = new AbortController();
      res.on('close', () => { if (!res.writableFinished) ac.abort(); });
      const webReq = new Request(url, { method: req.method, headers, body, signal: ac.signal });
      const webRes = originValidationResponse(webReq, localhostAllowedOrigins()) || await mcpHandler.fetch(webReq);
      const outHeaders = {};
      webRes.headers.forEach((v, k) => { outHeaders[k] = v; });
      res.writeHead(webRes.status, webRes.statusText, outHeaders);
      if (!webRes.body) { res.end(); return; }
      const reader = webRes.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.length) res.write(value);
        }
      } finally {
        reader.releaseLock();
        res.end();
      }
    } catch (e) {
      log('http error', e.message);
      if (!res.headersSent) res.writeHead(500).end();
      else if (!res.writableEnded) res.end();
    }
  });
  await new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, host, () => {
      srv.off('error', reject);
      log('Streamable HTTP on http://' + host + ':' + port + '/mcp');
      resolve();
    });
  });
  return mcpHandler;
}

(async () => {
  if (httpPort) await startHttp(httpPort);
  else serveStdio(() => createServer(), { onerror: (e) => log('stdio error', e.message) });
  log('ready, GAMENEST_URL=' + URL_BASE);
})().catch((e) => { log('fatal', e); process.exit(1); });
process.on('SIGTERM', () => process.exit(0));
