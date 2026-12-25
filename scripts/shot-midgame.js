// Screenshot a game in the middle of play: the real module and bots play N moves offline, then the seat-0
// view is handed to the real renderer in the page. Good for late-game layouts that shot-boards.js never reaches.
// Usage: node scripts/shot-midgame.js <baseUrl> <outDir> <game> <players> <moves[,moves...]>
//   needs playwright-core on NODE_PATH, a running server, and env CHROME (same as shot-boards.js). Env SIZES and UI_LANG (ja, ko, es ...) too.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const [base, outDir, game, nArg, movesArg] = process.argv.slice(2);
const n = +nArg;
const UI_LANG = process.env.UI_LANG;
const stops = String(movesArg || '20').split(',').map(Number);
const mod = require('../games/' + game);
const makeBot = require('../bots/' + game).createBot;
const sizes = (process.env.SIZES || 'desk:1280x800,phone:375x812,side:812x375').split(',')
  .map((s) => { const [tag, wh] = s.split(':'); const [width, height] = wh.split('x').map(Number); return [tag, { width, height }]; });

function play(limit) {
  const state = mod.createState();
  state._options = {};
  if (UI_LANG) Object.assign(state, { _lang: /^zh/.test(UI_LANG) ? 'zh' : 'en', _wordLang: UI_LANG });
  if (mod.initGame) mod.initGame(state, n);
  const bots = Array.from({ length: n }, (_, i) => makeBot(i));
  let moves = 0;
  // stop on seat 0's turn, so the buttons and hints of an active turn are on screen
  while (state.winner == null && moves < limit + 60) {
    const pending = mod.getPendingActors ? mod.getPendingActors(state) : null;
    const actor = pending && pending.length ? pending[0] : mod.getCurrentActor ? mod.getCurrentActor(state) : state.currentPlayer;
    if (moves >= limit && actor === 0) break;
    const move = bots[actor].getMove(state);
    if (mod.handleMove(move, state, actor)) break;
    moves++;
  }
  return { view: mod.playerView ? mod.playerView(state, 0) : state, winner: state.winner, moves };
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch({ executablePath: process.env.CHROME });
  for (const stop of stops) {
    const { view, winner, moves } = play(stop);
    for (const [tag, viewport] of sizes) {
      const page = await b.newPage({ viewport, locale: 'zh-CN' });
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      if (UI_LANG) {
        await page.addInitScript((id) => {
          localStorage.setItem('gn_ui_lang', id);
          localStorage.setItem('lang', /^zh/.test(id) ? 'zh' : 'en');
        }, UI_LANG);
      }
      await page.goto(base + '/');
      await page.evaluate(async ({ game, base }) => {
        const ws = new WebSocket(base.replace(/^http/, 'ws'));
        const msg = await new Promise((res) => {
          ws.onopen = () => ws.send(JSON.stringify({ type: 'create_room', data: { game, lang: window.__UI_LANG } }));
          ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'room_created') res(m); };
        });
        GNSession.set({ roomId: msg.roomId, playerIndex: msg.playerIndex, game: msg.game, resumeToken: msg.resumeToken });
        ws.close();
      }, { game, base });
      await page.goto(base + '/game.html');
      await page.waitForTimeout(1200);
      for (let i = 1; i < n; i++) { await page.locator('[data-add-bot]').first().click(); await page.waitForTimeout(300); }
      await page.locator('#startGameBtn').click().catch(() => {});
      await page.waitForTimeout(1500);
      await page.evaluate(({ game, view, winner }) => {
        const r = window.gameRenderers.get(game), c = document.getElementById('boardArea');
        const real = r.render;
        c.innerHTML = '';
        r.init(c);
        real.call(r, view, c, 0, winner);
        r.render = () => {}; // later broadcasts of the live room must not paint over this view
      }, { game, view, winner });
      await page.waitForTimeout(700);
      const file = path.join(outDir, game + '-' + n + 'p-' + stop + '-' + tag + '.png');
      await page.screenshot({ path: file, fullPage: true });
      const over = await page.evaluate(() => ({ w: document.documentElement.scrollWidth - innerWidth, h: document.documentElement.scrollHeight }));
      console.log(path.basename(file), 'moves', moves, 'winner', winner, 'h', over.h, over.w > 0 ? 'H-OVERFLOW ' + over.w : '', errs.length ? 'ERR ' + errs[0] : '');
      await page.close();
    }
  }
  await b.close();
})();
