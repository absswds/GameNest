#!/usr/bin/env node
'use strict';
// One person in a real browser against one MCP agent (plus bots when a game needs more seats), every game to the end.
//   NODE_PATH=<dir with playwright-core> CHROME=<browser binary> node scripts/play-mcp-browser.js <outDir> [game ...]
// Env: LIM = seconds per game (default 150), SPEED = server clock (default 3, realtime games always 1), JOBS (default 3),
//      THEME = dark | light also lists text that is too faint on its background (a board drawn behind it can fool this),
//      SIZE = phone (default) | side | desk, FS = 1 also takes snakebattle and bubblegulp fullscreen,
//      SKEW = ms the page clock runs ahead of the frame clock (try 8), SET = extra room options, e.g. SET=tttThree=true,c4Bomb=true.
// The browser joins with the room code typed into the lobby, taps Ready, then plays the moves its game's bot
// suggests for its own view; the MCP seat uses wait_for_turn -> suggest_move -> make_move.
// "table width / top jumps": the table changed its width, or its canvas moved up or down, in the middle of a game.
// Prints one line per game and writes <game>-1..4.png (early, middle, late, result) plus report.json.
// Games without a bot (drawguess, minesweeper, suikabattle, truthdare) only get the opening: play those by hand.
const path = require('path');
const fs = require('fs');
const net = require('net');
const { spawn } = require('child_process');
const { chromium } = require('playwright-core');
const { toBotState } = require('../bots/lib/bot-state');
const ROOT = path.resolve(__dirname, '..');
const mcpRequire = require('module').createRequire(path.join(ROOT, 'mcp', 'package.json'));
const { Client } = mcpRequire('@modelcontextprotocol/client');
const { StdioClientTransport } = mcpRequire('@modelcontextprotocol/client/stdio');

// Runs in the page: text whose contrast with the nearest background colour is below 2.2
function faintText() {
  const nums = (c) => (c.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const bad = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement, r = e.getBoundingClientRect();
    if (!n.textContent.trim() || !r.width || !r.height || getComputedStyle(e).webkitTextFillColor === 'rgba(0, 0, 0, 0)' || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const layers = []; let faded = false;
    for (let a = e; a; a = a.parentElement) {
      const cs = getComputedStyle(a), grad = cs.backgroundImage.match(/rgba?\([^)]+\)/);
      if (+cs.opacity < 0.75) faded = true;
      const c = nums(grad ? grad[0] : cs.backgroundColor), al = c.length > 3 ? c[3] : 1;
      if (al > 0) layers.push([c, al]);
      if (al === 1) break;
    }
    if (faded) continue;
    let bg = [255, 255, 255];
    layers.reverse().forEach(([c, al]) => { bg = bg.map((v, i) => v * (1 - al) + c[i] * al); });
    const x = lum(nums(getComputedStyle(e).color)), y = lum(bg), k = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    if (k < 2.2) bad.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className.baseVal ?? e.className).split(' ').join('.')) + ' "' + n.textContent.trim().slice(0, 12) + '"');
  }
  return bad;
}

const [out, ...only] = process.argv.slice(2);
if (!out) { console.error('usage: node scripts/play-mcp-browser.js <outDir> [game ...]'); process.exit(1); }
const LIM = Number(process.env.LIM || 150) * 1000, SPEED = Number(process.env.SPEED || 3), JOBS = Number(process.env.JOBS || 3);
const VIEW = { phone: [390, 844], side: [844, 390], desk: [1280, 800] }[process.env.SIZE || 'phone'];
// Seats beyond the two players under test, and short options
const BOTS = { wallrace: 1, mole: 4, codewords: 2, doudizhu: 1, bigtwo: 2, guandan: 2, hearts: 2, sanguo: 2, undercover: 3, werewolf: 5, 'mahjong-sichuan': 2, 'mahjong-cantonese': 2 };
const OPTS = { blackjack: { rounds: 5 }, minigolf: { holes: 3 }, doudizhu: { totalRounds: 1 }, bubblegulp: { minutes: 2 }, guandan: { gdLength: 4 }, quizrace: { questionCount: 10, timePerQuestion: 10 } };
const SET = Object.fromEntries((process.env.SET || '').split(',').filter(Boolean).map((kv) => {
  const [k, v = 'true'] = kv.split('=');
  return [k, v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? Number(v) : v];
}));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const games = fs.readdirSync(path.join(ROOT, 'games')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3))
  .filter((g) => { const m = require(path.join(ROOT, 'games', g)); return m.createState && m.handleMove; })
  .filter((g) => !only.length || only.includes(g));
fs.mkdirSync(out, { recursive: true });

function freePort() {
  return new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}

// Runs in the page: keep the last state, the socket errors and the result dialog.
function watch() {
  window.__errors = [];
  const WS = window.WebSocket;
  window.WebSocket = function (...a) {
    const ws = new WS(...a);
    ws.addEventListener('message', (e) => { try { const m = JSON.parse(e.data); if (m.type === 'error') window.__errors.push(m.message); } catch (_) { /* not JSON */ } });
    return ws;
  };
  window.WebSocket.prototype = WS.prototype;
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  document.addEventListener('DOMContentLoaded', () => {
    const t = setInterval(() => {
      const g = window.gameRenderers;
      if (!g || g.__watched) return;
      g.__watched = true; clearInterval(t);
      const get = g.get.bind(g);
      g.get = (k) => {
        const r = get(k);
        if (r && !r.__watched) { r.__watched = true; const f = r.render; r.render = function (s, c, i, w) { window.__state = s; window.__seat = i; return f.call(this, s, c, i, w); }; }
        return r;
      };
    }, 5);
  });
}

// {} means "draw" in turn games such as uno, but "still thinking" in games where everyone moves at once
const isMove = (mod, move) => !!move && (Object.keys(move).length > 0 || (!mod.realtime && !mod.getPendingActors));
const isOver = (s) => !!s && ((s.winner !== null && s.winner !== undefined) || ['over', 'finished', 'gameover'].includes(s.phase) || s.gameOver === true);

async function play(browser, game) {
  const mod = require(path.join(ROOT, 'games', game));
  const res = { game, result: '', browserMoves: 0, mcpMoves: 0, browserRefused: [], mcpRefused: [], pageErrors: [], notes: [], shots: [], table: {} };
  const port = await freePort(), url = 'http://127.0.0.1:' + port;
  const srv = spawn(process.execPath, ['-r', path.join(__dirname, 'sim-full-games.js'), 'server.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), SIM_FULL_CHILD: '1', SIM_SPEED: String(mod.realtime ? 1 : SPEED), SIM_SEED: '7' }, stdio: ['ignore', 'ignore', 'pipe'] });
  srv.stderr.on('data', (d) => { const s = String(d); if (/error|throw/i.test(s)) res.notes.push('server: ' + s.slice(0, 200)); });
  const client = new Client({ name: 'playtest', version: '1.0.0' });
  const ctx = await browser.newContext({ locale: 'zh-CN', viewport: { width: VIEW[0], height: VIEW[1] }, hasTouch: VIEW[0] < 1000, isMobile: VIEW[0] < 1000, colorScheme: process.env.THEME || 'light' });
  const page = await ctx.newPage();
  const faint = new Set();
  const faintTimer = process.env.THEME && setInterval(() => page.evaluate(faintText).then((l) => l.forEach((x) => faint.add(x))).catch(() => {}), 700);
  page.on('pageerror', (e) => res.pageErrors.push(e.message + ' ' + (String(e.stack).match(/js\/[\w./-]+:\d+/g) || []).slice(0, 4).join(' < ')));
  page.on('console', (m) => { if (m.type() === 'error') res.pageErrors.push('console: ' + m.text().slice(0, 200)); });
  const shot = async (n) => { const f = game + '-' + n + '.png'; await page.screenshot({ path: path.join(out, f), fullPage: n === 'tall' }); res.shots.push(f); };
  let stop = false;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(url); break; } catch (e) { await sleep(100); } }
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(ROOT, 'mcp', 'server.js')], env: { ...process.env, GAMENEST_URL: 'ws://127.0.0.1:' + port } }));
    const call = async (name, args) => {
      const r = await client.callTool({ name, arguments: args || {} });
      if (r.isError) throw new Error('mcp ' + name + ': ' + r.content[0].text);
      return JSON.parse(r.content[0].text);
    };
    const room = await call('create_room', { game, name: 'Claude' });

    // The way a person joins: type the code in the lobby
    await page.addInitScript(watch);
    // SKEW=8: performance.now() runs ahead of the frame timestamp, as it sometimes does for real. Every
    // animation then starts at a negative time, which must not throw (a throw ends the frame loop for good).
    if (process.env.SKEW) await page.addInitScript((ms) => { const now = performance.now.bind(performance); performance.now = () => now() + ms; }, Number(process.env.SKEW));
    await page.goto(url + '/');
    await page.locator('#roomCodeInput').fill(room.roomId);
    await page.locator('#joinBtn').click();
    await page.waitForURL(/game\.html/, { timeout: 8000 });
    await page.locator('#readyBtn').click({ timeout: 8000 });
    for (let i = 0; i < (BOTS[game] || 0); i++) await call('add_bot');
    for (const [key, value] of Object.entries({ ...OPTS[game], ...SET })) await call('set_option', { key, value });
    await call('ready');
    const first = await call('start_game');
    if (first.phase !== 'playing') throw new Error('did not start: ' + JSON.stringify(first).slice(0, 200));
    await page.waitForFunction(() => window.__state, null, { timeout: 8000 });
    // Tables made for fullscreen wait behind a card; the others have a button (FS=1)
    await page.locator('.fs-launch-card').click({ timeout: /^(texas|doudizhu|sanguo|pool|mahjong)/.test(game) ? 8000 : 300 }).catch(() => {});
    if (process.env.FS) await page.locator('#fsEnterBtn').click({ timeout: 1000 }).catch(() => {});

    let botMod = null;
    try { botMod = require(path.join(ROOT, 'bots', game)); } catch (e) { res.notes.push('no bot'); }
    const t0 = Date.now(), end = t0 + LIM;

    const mcpLoop = (async () => {
      while (!stop && Date.now() < end) {
        const s = await call('wait_for_turn', { timeoutSec: 3 });
        if (s.reason === 'game_over') return;
        if (s.reason === 'round_end') { await call('next_round').catch(() => {}); continue; }
        if (s.reason !== 'my_turn') continue;
        const { move } = await call('suggest_move');
        if (!isMove(mod, move)) { await sleep(200); continue; }
        const r = await call('make_move', { move, expectSeq: s.seq });
        if (r.ok) res.mcpMoves++; else if (!r.stale) { res.mcpRefused.push(r.error + ' ' + JSON.stringify(move).slice(0, 80)); await sleep(300); }
      }
    })().catch((e) => { if (!stop) res.notes.push(e.message.slice(0, 200)); });

    let bot = null, n = 1, last = '', lastAt = 0, over = false;
    const at = [2500, LIM * 0.12, LIM * 0.4];
    while (Date.now() < end) {
      if (n <= 3 && Date.now() - t0 > at[n - 1]) await shot(n++);
      const v = await page.evaluate(() => ({ s: JSON.parse(JSON.stringify(window.__state)), seat: window.__seat, errors: window.__errors.splice(0), over: document.scrollingElement.scrollHeight - innerHeight, table: (() => {
        const root = document.querySelector('#boardArea > :not(style)'), cv = [...document.querySelectorAll('#boardArea canvas')].filter((c) => c.offsetParent).sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0];
        return root && { width: root.offsetWidth, top: cv && Math.round(cv.getBoundingClientRect().top + scrollY) };
      })() }));
      if (v.table && Date.now() - t0 > 2500 && !isOver(v.s)) for (const k of ['width', 'top']) if (v.table[k] !== undefined) (res.table[k] = res.table[k] || new Set()).add(v.table[k]);
      if (v.over > (res.over || 12)) { res.over = v.over; if (!res.shots.includes(game + '-tall.png') || v.over > 60) await shot('tall').catch(() => {}); }
      v.errors.forEach((e) => res.browserRefused.push(e + ' ' + last.slice(0, 80)));
      if (isOver(v.s)) { over = true; break; }
      if (botMod) {
        bot = bot || botMod.createBot(v.seat);
        let move = null;
        const actor = mod.getCurrentActor ? mod.getCurrentActor(v.s) : v.s.currentPlayer;
        // nobody's turn (-1): both place ships, or everyone races
        const mine = mod.realtime || (mod.getPendingActors ? (mod.getPendingActors(v.s) || []).includes(v.seat) : !(actor >= 0) || actor === v.seat);
        if (mine) { try { const view = toBotState(game, v.s, v.seat); for (let i = 0; i < 5 && !isMove(mod, move); i++) move = bot.getMove(view, v.seat); } catch (e) { res.notes.push('bot on browser view: ' + e.message); botMod = null; } }
        const key = JSON.stringify(move);
        if (isMove(mod, move) && (mod.realtime || key !== last || Date.now() - lastAt > 2500)) {
          last = key; lastAt = Date.now(); res.browserMoves++;
          await page.evaluate((m) => window.makeGameMove(m), move);
        }
      }
      await sleep(mod.realtime ? 60 : 250);
    }
    // some tables show the result only after the last shot has rolled out; pool first replays every shot this script rushed through
    if (over) await page.waitForFunction(() => { const r = document.getElementById('resultText'); return r && r.offsetParent !== null; }, null, { timeout: game === 'pool' ? 300000 : 20000 }).catch(() => {});
    await sleep(over ? 1200 : 0);
    await shot(4);
    res.seconds = Math.round((Date.now() - t0) / 1000);
    const dialog = await page.evaluate(() => { const r = document.getElementById('resultText'); return r && r.offsetParent !== null ? r.textContent.trim() : ''; });
    const mcpEnd = await call('get_state');
    res.result = over ? 'finished' : 'time up';
    res.dialog = dialog;
    if (over && !mcpEnd.gameOver) res.notes.push('browser says over, MCP does not');
    stop = true;
    await mcpLoop;
  } catch (e) { res.result = 'FAILED'; res.notes.push(e.message.split('\n')[0].slice(0, 300)); await shot('fail').catch(() => {}); }
  stop = true;
  await ctx.close().catch(() => {});
  await client.close().catch(() => {});
  srv.kill();
  if (faintTimer) { clearInterval(faintTimer); const seen = new Set(); res.faint = [...faint].filter((x) => { const k = x.split(' "')[0]; return !seen.has(k) && seen.add(k); }); if (res.faint.length) res.notes.push('faint: ' + res.faint.slice(0, 12).join(', ')); }
  return res;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  const queue = games.slice(), all = [];
  const uniq = (a) => [...new Set(a)].slice(0, 3).join(' / ');
  await Promise.all(Array.from({ length: JOBS }, async () => {
    while (queue.length) {
      const r = await play(browser, queue.shift());
      all.push(r);
      fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(all, null, 1));
      const bad = [r.browserRefused.length && 'page refused ' + r.browserRefused.length + ': ' + uniq(r.browserRefused), r.mcpRefused.length && 'mcp refused ' + r.mcpRefused.length + ': ' + uniq(r.mcpRefused),
        ...Object.entries(r.table).map(([k, set]) => { const l = [...set], lo = Math.min(...l), hi = Math.max(...l); return hi - lo > 12 && `table ${k} jumps between ${lo} and ${hi}`; }),
        r.over && 'page ' + r.over + 'px taller than the screen',
        r.pageErrors.length && 'page errors: ' + uniq(r.pageErrors), r.notes.length && 'notes: ' + uniq(r.notes)].filter(Boolean).join(' | ');
      console.log(`${r.game.padEnd(18)} ${r.result.padEnd(9)} ${String(r.seconds || 0).padStart(4)}s page ${r.browserMoves} mcp ${r.mcpMoves} "${r.dialog || ''}" ${bad}`);
    }
  }));
  await browser.close();
  process.exit(0);
})();
