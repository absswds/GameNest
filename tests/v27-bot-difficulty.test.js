// 回归: 每个机器人单独难度设置、隔离 state._options、权限/非法值校验、换座/踢人补位/比赛换座/重开/回房后难度跟随、server.js 全量 getMove 审计。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const PORT = 3197;
const ROOT = path.resolve(__dirname, '..');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const c = { ws, msgs: [], last: {} };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    c.msgs.push(m);
    c.last[m.type] = m;
  });
  c.send = (o) => ws.send(JSON.stringify(o));
  c.open = new Promise((r) => ws.on('open', r));
  return c;
}

function waitForMsg(c, pred, fromIdx = 0, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const timer = setInterval(() => {
      for (let i = fromIdx; i < c.msgs.length; i++) {
        if (pred(c.msgs[i])) {
          clearInterval(timer);
          resolve(c.msgs[i]);
          return;
        }
      }
      if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error('timed out waiting for message'));
      }
    }, 30);
  });
}

function readSpyLog(logPath) {
  if (!fs.existsSync(logPath)) return [];
  return fs.readFileSync(logPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

async function startSpyServer(logPath) {
  const spyBootstrap = [
    "const fs = require('fs');",
    "const logPath = process.env.BOT_SPY_LOG;",
    "for (const name of ['snakebattle', 'gomoku']) {",
    "  const mod = require('./bots/' + name);",
    "  const origCreate = mod.createBot;",
    "  mod.createBot = (seat) => {",
    "    const bot = origCreate(seat);",
    "    const origGet = bot.getMove.bind(bot);",
    "    bot.getMove = (state, idx) => {",
    "      fs.appendFileSync(logPath, JSON.stringify({",
    "        kind: 'getMove',",
    "        game: name,",
    "        seat,",
    "        idx: idx === undefined ? null : idx,",
    "        diff: state && state._options ? state._options.difficulty : null",
    "      }) + '\\n');",
    "      return origGet(state, idx);",
    "    };",
    "    return bot;",
    "  };",
    "}",
    "const sbGame = require('./games/snakebattle');",
    "const origTick = sbGame.tick;",
    "sbGame.tick = (state) => {",
    "  fs.appendFileSync(logPath, JSON.stringify({",
    "    kind: 'tick',",
    "    diff: state && state._options ? state._options.difficulty : null",
    "  }) + '\\n');",
    "  return origTick(state);",
    "};",
    "require('./server.js');",
  ].join('\n');

  const srv = spawn(process.execPath, ['-e', spyBootstrap], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), BOT_SPY_LOG: logPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  srv.stderr.on('data', (d) => { err += d; });
  await new Promise((res, rej) => {
    const t = setInterval(() => {
      const w = new WebSocket(`ws://127.0.0.1:${PORT}`);
      w.on('open', () => { w.close(); clearInterval(t); res(); });
      w.on('error', () => {});
    }, 120);
    setTimeout(() => { clearInterval(t); rej(new Error('server not listening: ' + err.slice(-200))); }, 8000);
  });
  return srv;
}

test('per-bot difficulty overrides reach getMove without mutating room.state._options', async () => {
  const logPath = path.join(os.tmpdir(), `gn-bot-diff-${process.pid}-${Date.now()}.jsonl`);
  const srv = await startSpyServer(logPath);
  try {
    const host = client();
    const guest = client();
    await Promise.all([host.open, guest.open]);

    host.send({ type: 'create_room', data: { game: 'snakebattle', lang: 'en' } });
    const created = await waitForMsg(host, (m) => m.type === 'room_created');
    const roomId = created.roomId;

    guest.send({ type: 'join_room', data: { roomId } });
    await waitForMsg(guest, (m) => m.type === 'room_joined');

    host.send({ type: 'set_option', data: { key: 'difficulty', value: 'easy' } });
    host.send({ type: 'add_bot' }); // seat 2
    host.send({ type: 'add_bot' }); // seat 3
    await delay(120);

    host.send({ type: 'set_bot_difficulty', data: { playerIndex: 2, difficulty: 'hard' } });
    const upd = await waitForMsg(
      guest,
      (m) => m.type === 'room_update' && m.players.some((p) => p.index === 2 && p.botDifficulty === 'hard')
    );
    const bot2 = upd.players.find((p) => p.index === 2);
    const bot3 = upd.players.find((p) => p.index === 3);
    assert.equal(bot2.isBot, true);
    assert.equal(bot2.botDifficulty, 'hard');
    assert.equal(bot3.isBot, true);
    assert.equal(bot3.botDifficulty, null);

    host.send({ type: 'player_ready' });
    guest.send({ type: 'player_ready' });
    await delay(80);
    host.send({ type: 'start_game' });
    await waitForMsg(host, (m) => m.type === 'game_started');
    await delay(600);

    const entries = readSpyLog(logPath);
    const seat2Moves = entries.filter((e) => e.kind === 'getMove' && e.game === 'snakebattle' && e.seat === 2);
    const seat3Moves = entries.filter((e) => e.kind === 'getMove' && e.game === 'snakebattle' && e.seat === 3);
    const ticks = entries.filter((e) => e.kind === 'tick');
    assert.ok(seat2Moves.length >= 1, 'seat 2 bot getMove should be called');
    assert.ok(seat3Moves.length >= 1, 'seat 3 bot getMove should be called');
    assert.ok(ticks.length >= 1, 'realtime ticks should run');
    assert.ok(seat2Moves.every((e) => e.diff === 'hard'), 'seat 2 should always receive hard');
    assert.ok(seat3Moves.every((e) => e.diff === 'easy'), 'seat 3 (null) should receive room difficulty easy');
    assert.ok(ticks.every((e) => e.diff === 'easy'), 'room.state._options.difficulty must remain easy');

    host.ws.close();
    guest.ws.close();
  } finally {
    srv.kill();
    try { fs.unlinkSync(logPath); } catch (e) {}
  }
});

test('set_bot_difficulty rejects non-host, playing phase, human target, and invalid values', async () => {
  const logPath = path.join(os.tmpdir(), `gn-bot-diff-err-${process.pid}-${Date.now()}.jsonl`);
  const srv = await startSpyServer(logPath);
  let exited = false;
  srv.on('exit', () => { exited = true; });
  try {
    const host = client();
    const guest = client();
    await Promise.all([host.open, guest.open]);

    host.send({ type: 'create_room', data: { game: 'snakebattle', lang: 'en' } });
    const created = await waitForMsg(host, (m) => m.type === 'room_created');
    const roomId = created.roomId;

    guest.send({ type: 'join_room', data: { roomId } });
    await waitForMsg(guest, (m) => m.type === 'room_joined');
    host.send({ type: 'add_bot' }); // seat 2
    await delay(100);

    // Non-host attempt
    const gStart = guest.msgs.length;
    guest.send({ type: 'set_bot_difficulty', data: { playerIndex: 2, difficulty: 'hard' } });
    const gErr = await waitForMsg(guest, (m) => m.type === 'error', gStart);
    assert.match(gErr.message, /host/i);

    // Target is human (0) or missing seat (99), and invalid difficulty values
    const invalidCases = [
      { playerIndex: 0, difficulty: 'hard' },
      { playerIndex: 1, difficulty: 'easy' },
      { playerIndex: 99, difficulty: 'hard' },
      { playerIndex: 2, difficulty: 'impossible' },
      { playerIndex: 2, difficulty: '' },
      { playerIndex: 2, difficulty: 123 },
      null,
    ];
    for (const payload of invalidCases) {
      const hStart = host.msgs.length;
      host.send({ type: 'set_bot_difficulty', data: payload });
      await waitForMsg(host, (m) => m.type === 'error', hStart);
    }

    // Valid change before start, then confirm seat 2 is 'normal'
    const hBefore = host.msgs.length;
    host.send({ type: 'set_bot_difficulty', data: { playerIndex: 2, difficulty: 'normal' } });
    const hUpd = await waitForMsg(host, (m) => m.type === 'room_update', hBefore);
    assert.equal(hUpd.players.find((p) => p.index === 2).botDifficulty, 'normal');

    // Start game, then reject set_bot_difficulty during playing phase
    host.send({ type: 'player_ready' });
    guest.send({ type: 'player_ready' });
    await delay(80);
    host.send({ type: 'start_game' });
    await waitForMsg(host, (m) => m.type === 'game_started');

    const playingStart = host.msgs.length;
    host.send({ type: 'set_bot_difficulty', data: { playerIndex: 2, difficulty: 'hard' } });
    const playingErr = await waitForMsg(host, (m) => m.type === 'error', playingStart);
    assert.match(playingErr.message, /started/i);

    // Return to room and confirm botDifficulty stayed 'normal'
    const retStart = host.msgs.length;
    host.send({ type: 'return_to_room' });
    const retUpd = await waitForMsg(host, (m) => m.type === 'room_update', retStart);
    assert.equal(retUpd.players.find((p) => p.index === 2).botDifficulty, 'normal');

    // Server still alive and serving
    const probe = client();
    await probe.open;
    assert.equal(exited, false);
    probe.ws.close();
    host.ws.close();
    guest.ws.close();
  } finally {
    srv.kill();
    try { fs.unlinkSync(logPath); } catch (e) {}
  }
});

test('botDifficulty follows the bot across swap_seat, remove/compact, restart, return_to_room, and swapMatchSeats', { timeout: 45000 }, async () => {
  const logPath = path.join(os.tmpdir(), `gn-bot-diff-move-${process.pid}-${Date.now()}.jsonl`);
  const srv = await startSpyServer(logPath);
  try {
    // Part A: 4-seat room — swap_seat, kick/remove gap + add_bot default null, compactSeats, restart, return_to_room
    const host = client();
    const guest = client();
    await Promise.all([host.open, guest.open]);

    host.send({ type: 'create_room', data: { game: 'snakebattle', lang: 'en' } });
    const created = await waitForMsg(host, (m) => m.type === 'room_created');
    const roomId = created.roomId;
    guest.send({ type: 'join_room', data: { roomId } });
    await waitForMsg(guest, (m) => m.type === 'room_joined');

    host.send({ type: 'set_option', data: { key: 'difficulty', value: 'normal' } });
    host.send({ type: 'add_bot' }); // seat 2
    host.send({ type: 'add_bot' }); // seat 3
    await delay(100);
    host.send({ type: 'set_bot_difficulty', data: { playerIndex: 2, difficulty: 'hard' } });
    host.send({ type: 'set_bot_difficulty', data: { playerIndex: 3, difficulty: 'easy' } });
    await delay(100);

    // Swap bot seats 2 <-> 3
    let idx = host.msgs.length;
    host.send({ type: 'swap_seat', data: { fromIndex: 2, toIndex: 3 } });
    let upd = await waitForMsg(host, (m) => m.type === 'room_update', idx);
    assert.equal(upd.players.find((p) => p.index === 2).botDifficulty, 'easy');
    assert.equal(upd.players.find((p) => p.index === 3).botDifficulty, 'hard');

    // Kick human at seat 1 -> add_bot fills seat 1 with default null, others keep theirs
    idx = host.msgs.length;
    host.send({ type: 'kick_player', data: { playerIndex: 1 } });
    await waitForMsg(host, (m) => m.type === 'room_update', idx);
    idx = host.msgs.length;
    host.send({ type: 'add_bot' });
    upd = await waitForMsg(host, (m) => m.type === 'room_update', idx);
    assert.equal(upd.players.find((p) => p.index === 1).botDifficulty, null);
    assert.equal(upd.players.find((p) => p.index === 2).botDifficulty, 'easy');
    assert.equal(upd.players.find((p) => p.index === 3).botDifficulty, 'hard');

    // Remove middle bot at seat 1 leaving a gap, then start_game -> compactSeats shifts 2->1 ('easy'), 3->2 ('hard')
    idx = host.msgs.length;
    host.send({ type: 'remove_bot', data: { botIndex: 1 } });
    await waitForMsg(host, (m) => m.type === 'room_update', idx);

    fs.writeFileSync(logPath, '');
    idx = host.msgs.length;
    host.send({ type: 'start_game' });
    const started = await waitForMsg(host, (m) => m.type === 'game_started', idx);
    assert.equal(started.players.find((p) => p.index === 1).botDifficulty, 'easy');
    assert.equal(started.players.find((p) => p.index === 2).botDifficulty, 'hard');
    await delay(350);
    let entries = readSpyLog(logPath).filter((e) => e.kind === 'getMove' && e.game === 'snakebattle');
    assert.ok(entries.some((e) => e.seat === 1 && e.diff === 'easy'), 'compacted seat 1 should get easy');
    assert.ok(entries.some((e) => e.seat === 2 && e.diff === 'hard'), 'compacted seat 2 should get hard');

    // game_restart (play again) preserves per-bot difficulty
    fs.writeFileSync(logPath, '');
    idx = host.msgs.length;
    host.send({ type: 'game_restart' });
    const restarted = await waitForMsg(host, (m) => m.type === 'game_state', idx);
    assert.equal(restarted.players.find((p) => p.index === 1).botDifficulty, 'easy');
    assert.equal(restarted.players.find((p) => p.index === 2).botDifficulty, 'hard');
    await delay(350);
    entries = readSpyLog(logPath).filter((e) => e.kind === 'getMove' && e.game === 'snakebattle');
    assert.ok(entries.some((e) => e.seat === 1 && e.diff === 'easy'), 'after restart seat 1 keeps easy');
    assert.ok(entries.some((e) => e.seat === 2 && e.diff === 'hard'), 'after restart seat 2 keeps hard');

    // return_to_room preserves per-bot difficulty in lobby
    idx = host.msgs.length;
    host.send({ type: 'return_to_room' });
    upd = await waitForMsg(host, (m) => m.type === 'room_update', idx);
    assert.equal(upd.players.find((p) => p.index === 1).botDifficulty, 'easy');
    assert.equal(upd.players.find((p) => p.index === 2).botDifficulty, 'hard');
    host.ws.close();
    guest.ws.close();

    // Part B: 2-player match game (gomoku bestOf: 3) -> swapMatchSeats swaps bot from seat 1 to seat 0 with its difficulty
    const mHost = client();
    await mHost.open;
    mHost.send({ type: 'create_room', data: { game: 'gomoku', lang: 'en' } });
    await waitForMsg(mHost, (m) => m.type === 'room_created');
    mHost.send({ type: 'set_option', data: { key: 'bestOf', value: 3 } });
    mHost.send({ type: 'set_option', data: { key: 'difficulty', value: 'easy' } });
    mHost.send({ type: 'add_bot' }); // seat 1
    mHost.send({ type: 'set_bot_difficulty', data: { playerIndex: 1, difficulty: 'hard' } });
    await delay(100);

    fs.writeFileSync(logPath, '');
    let mIdx = mHost.msgs.length;
    mHost.send({ type: 'start_game' });
    let gs = await waitForMsg(mHost, (m) => m.type === 'game_started', mIdx);

    // Play harmless spaced edge cells so hard bot finishes game 1 quickly
    const edgeMoves = [];
    for (let r = 0; r < 15; r += 2) {
      for (let c = 0; c < 15; c += 2) edgeMoves.push({ row: r, col: c });
    }
    let moveCursor = 0;
    while (gs.state.winner === null || gs.state.winner === undefined) {
      if (gs.yourTurn) {
        while (moveCursor < edgeMoves.length) {
          const mv = edgeMoves[moveCursor++];
          if (gs.state.board[mv.row][mv.col] === null) {
            mIdx = mHost.msgs.length;
            mHost.send({ type: 'game_move', data: mv });
            break;
          }
        }
      }
      gs = await waitForMsg(mHost, (m) => m.type === 'game_state', mIdx, 10000);
      mIdx = mHost.msgs.indexOf(gs) + 1;
    }

    const g1BotMoves = readSpyLog(logPath).filter((e) => e.kind === 'getMove' && e.game === 'gomoku');
    assert.ok(g1BotMoves.length >= 1 && g1BotMoves.every((e) => e.seat === 1 && e.diff === 'hard'));

    // Next game in match: swapMatchSeats swaps human 0->1 and bot 1->0
    fs.writeFileSync(logPath, '');
    mIdx = mHost.msgs.length;
    mHost.send({ type: 'game_restart' });
    const swappedIdxMsg = await waitForMsg(mHost, (m) => m.type === 'player_index_updated', mIdx);
    assert.equal(swappedIdxMsg.playerIndex, 1);
    const nextGame = await waitForMsg(mHost, (m) => m.type === 'game_state', mIdx);
    const swappedBot = nextGame.players.find((p) => p.isBot);
    assert.equal(swappedBot.index, 0);
    assert.equal(swappedBot.botDifficulty, 'hard');

    // Bot is now seat 0 and moves first: verify getMove sees seat 0 with 'hard'
    await waitForMsg(mHost, (m) => m.type === 'game_state' && m.state && m.state.moveHistory && m.state.moveHistory.length >= 1, mIdx, 8000);
    const g2BotMoves = readSpyLog(logPath).filter((e) => e.kind === 'getMove' && e.game === 'gomoku');
    assert.ok(g2BotMoves.some((e) => e.seat === 0 && e.diff === 'hard'), 'swapped match bot at seat 0 should keep hard');

    mHost.ws.close();
  } finally {
    srv.kill();
    try { fs.unlinkSync(logPath); } catch (e) {}
  }
});

test('every bot.getMove call in server.js goes through stateForBot', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const lines = src.split('\n');
  const getMoveLines = [];
  for (let i = 0; i < lines.length; i++) {
    if (/\.getMove\(/.test(lines[i])) {
      getMoveLines.push({ line: i + 1, text: lines[i] });
    }
  }
  assert.ok(getMoveLines.length >= 5, 'expected at least 5 getMove call sites in server.js');
  for (const item of getMoveLines) {
    assert.match(item.text, /\.getMove\(stateForBot\(/, `line ${item.line} must pass stateForBot(...) to getMove: ${item.text}`);
  }
  assert.equal(/\.getMove\(\s*(room\.)?state\b/.test(src), false, 'must not pass raw state directly to getMove');
});
