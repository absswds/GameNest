// Screenshot every game's board mid-game (room + bots, started) for visual review.
// Usage: node scripts/shot-boards.js [baseUrl] [outDir] [game ...]
//   needs playwright-core (npm i playwright-core in any folder on NODE_PATH) and a running server.
// Env N_BOTS = number of AI players to add instead of the per-game default (e.g. 5 for a full table).
// Env UI_LANG = zh-Hant, en, ja, ko, es ... (public/js/lang/langs.js) instead of zh; the result line then says how far the page is wider than the screen.
// Env CHROME = path to chrome.exe (defaults to the Playwright chromium under %LOCALAPPDATA%).
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const base = process.argv[2] || 'http://localhost:3000';
const out = path.resolve(process.argv[3] || 'shots');
const only = process.argv.slice(4);
const GAMES = only.length ? only : ['tictactoe', 'gomoku', 'go9', 'reversi', 'connect4', 'checkers', 'chess', 'chinesechess', 'jungle', 'wallrace',
  'battleship', 'flightchess', 'monopoly', 'davinci', 'rummikub', 'uno', 'doudizhu', 'bigtwo', 'texas', 'hearts', 'oldmaid',
  'liarsbar', 'exploding-kittens', 'mahjong-sichuan', 'mahjong-cantonese', 'sanguo', 'werewolf', 'numberbomb', 'twentyfour',
  'snakebattle', 'suikabattle', '2048', 'sudoku', 'minesweeper', 'sheeptile', 'drawguess', 'truthdare',
  'paodekuai', 'guandan', 'blackjack', 'liarsdice', 'undercover', 'mole', 'codewords', 'quizrace', 'reflexparty', 'airhockey', 'pool', 'minigolf', 'bubblegulp', 'charades'];
const BOTS = { wallrace: 2, mole: 6, codewords: 5, doudizhu: 2, hearts: 3, 'mahjong-sichuan': 3, 'mahjong-cantonese': 3, sanguo: 4, werewolf: 5, monopoly: 2, texas: 3, bigtwo: 3, uno: 2, liarsbar: 3, flightchess: 3, rummikub: 2, paodekuai: 2, guandan: 3, blackjack: 3, liarsdice: 3, undercover: 5, quizrace: 2, reflexparty: 2, bubblegulp: 3 };
const SOLO = ['2048', 'sudoku', 'minesweeper', 'numberbomb', 'twentyfour', 'suikabattle', 'sheeptile'];
// Env SIZES = "tab:1024x768,tab2:1180x820" overrides the default desk 1280x800 + phone 390x844
const SIZES = process.env.SIZES
  ? process.env.SIZES.split(',').map((s) => { const [tag, wh] = s.split(':'); const [w, h] = wh.split('x').map(Number); return [tag, { width: w, height: h }]; })
  : [['desk', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]];
const CHROME = process.env.CHROME || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium-1248/chrome-win64/chrome.exe');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ executablePath: CHROME });
  for (const game of GAMES) {
    for (const [tag, vp] of SIZES) {
      const page = await b.newPage({ viewport: vp, locale: 'zh-CN' });
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      try {
        await page.goto(base + '/');
        if (process.env.UI_LANG) {
          await page.evaluate((id) => window._switchLang(id), process.env.UI_LANG).catch(() => {});
          await page.waitForTimeout(600);
        }
        // create the room over the lobby's own protocol, then let game.html resume it
        await page.evaluate(async ({ game, base }) => {
          const ws = new WebSocket(base.replace(/^http/, 'ws'));
          const msg = await new Promise((res, rej) => {
            ws.onopen = () => ws.send(JSON.stringify({ type: 'create_room', data: { game, lang: window.__UI_LANG } }));
            ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'room_created') res(m); if (m.type === 'error') rej(new Error(m.message)); };
            setTimeout(() => rej(new Error('create timeout')), 5000);
          });
          GNSession.set({ roomId: msg.roomId, playerIndex: msg.playerIndex, game: msg.game, resumeToken: msg.resumeToken });
          ws.close();
        }, { game, base });
        await page.goto(base + '/game.html');
        await page.waitForTimeout(1200);
        const nBots = SOLO.includes(game) ? 0 : (+process.env.N_BOTS || BOTS[game] || 1);
        for (let i = 0; i < nBots; i++) {
          const bot = page.locator('[data-add-bot], #addBotBtn:visible').first();
          if (await bot.isVisible().catch(() => false)) { await bot.click(); await page.waitForTimeout(350); }
        }
        const ready = page.locator('#readyBtn');
        if (await ready.isVisible().catch(() => false)) {
          const txt = await ready.textContent();
          if (!/取消|Unready/.test(txt || '')) await ready.click();
          await page.waitForTimeout(300);
        }
        const start = page.locator('#startGameBtn');
        if (await start.isVisible().catch(() => false)) await start.click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(game === 'werewolf' || game === 'sanguo' ? 3500 : 2500);
        await page.screenshot({ path: path.join(out, `${game}-${tag}.png`), fullPage: true });
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        console.log(game, tag, errs.length ? 'ERR ' + errs[0] : 'ok', wide > 0 ? `${wide}px too wide` : '');
      } catch (e) {
        console.log(game, tag, 'FAIL', e.message);
      }
      await page.close();
    }
  }
  await b.close();
})();
