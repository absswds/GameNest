// Plays games with random taps in a real browser and reports every element.animate() call:
// how often it ran, whether it finished, and whether its element was still on the page at the end
// (a renderer that rebuilds its HTML mid-animation cuts it short, which fake-DOM tests cannot see).
// NODE_PATH=<dir with playwright-core> CHROME=<browser binary> node scripts/anim-audit.js <url> <outDir> <game> [game ...]
// Env: LIM = seconds per game (default 60).
'use strict';
const { chromium } = require('playwright-core');
const fs = require('fs');

const [base, out, ...games] = process.argv.slice(2);
if (!base || !out || !games.length) {
  console.error('usage: node scripts/anim-audit.js <url> <outDir> <game> [game ...]');
  process.exit(1);
}
const BOTS = { undercover: 5, werewolf: 7, chess: 1, chinesechess: 1, checkers: 1, reversi: 1, gomoku: 1, go9: 1 };
const LIM = Number(process.env.LIM || 60) * 1000;
fs.mkdirSync(out, { recursive: true });

// Runs in the page before any game script.
function recordAnimations() {
  window.__anims = {};
  const original = Element.prototype.animate;
  Element.prototype.animate = function (frames, opt) {
    const anim = original.call(this, frames, opt);
    const o = typeof opt === 'number' ? { duration: opt } : (opt || {});
    if (o.iterations === Infinity) return anim;
    const ms = (o.duration || 0) + (o.delay || 0);
    const cls = typeof this.className === 'string' ? this.className : '';
    const name = (cls || this.id || this.tagName).split(' ').slice(0, 2).join('.');
    const rec = window.__anims[name] = window.__anims[name] || { runs: 0, ms: 0, finished: 0, cancelled: 0, kept: 0 };
    rec.runs++;
    rec.ms = Math.max(rec.ms, ms);
    setTimeout(() => { if (this.isConnected) rec.kept++; }, Math.max(0, ms - 40));
    anim.finished.then(() => { rec.finished++; }, () => { rec.cancelled++; });
    return anim;
  };
}

async function openRoom(page, game) {
  await page.goto(base + '/');
  await page.evaluate(async ({ game, base }) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws'));
    const msg = await new Promise((resolve) => {
      ws.onopen = () => ws.send(JSON.stringify({ type: 'create_room', data: { game, lang: 'zh', options: {} } }));
      ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'room_created') resolve(m); };
    });
    GNSession.set({ roomId: msg.roomId, playerIndex: msg.playerIndex, game: msg.game, resumeToken: msg.resumeToken });
    ws.close();
  }, { game, base });
  await page.goto(base + '/game.html');
  await page.waitForTimeout(1000);
  for (let i = 0; i < (BOTS[game] || 3); i++) {
    await page.locator('[data-add-bot]').first().click();
    await page.waitForTimeout(250);
  }
  await page.locator('#startGameBtn').click();
  await page.waitForTimeout(1500);
}

// Marks one random enabled control with data-tap; returns 'over', true or false.
// A dialog on top (trade, end of a hand) is tapped first, or the game behind it would never move on.
function pickControl() {
  document.querySelectorAll('[data-tap]').forEach((e) => e.removeAttribute('data-tap'));
  const board = document.getElementById('boardArea') || document.body;
  let area = board;
  for (let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); e && e !== document.body; e = e.parentElement) {
    if (getComputedStyle(e).position === 'fixed' && !e.contains(board) && !board.contains(e)) { area = e; break; }
  }
  if (area !== board && /再来一局/.test(area.textContent)) return 'over';
  const skip = /fullscreen|全屏|规则|记录|返回|查看局面|查看棋局/i;
  const list = [...area.querySelectorAll('button,[data-vote-seat],.pc-card,[onclick]')]
    .filter((e) => e.getClientRects().length && !e.disabled && !skip.test(e.textContent + e.className + (e.title || '')));
  if (!list.length) return false;
  list[Math.floor(Math.random() * list.length)].setAttribute('data-tap', '1');
  return true;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  for (const game of games) {
    const ctx = await browser.newContext({ locale: 'zh-CN', viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = new Set();
    page.on('pageerror', (e) => errors.add(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/vibrate|favicon/.test(m.text())) errors.add(m.text()); });
    await page.addInitScript(recordAnimations);
    await openRoom(page, game);
    const t0 = Date.now();
    let taps = 0, over = false, shots = 0;
    while (Date.now() - t0 < LIM) {
      const picked = await page.evaluate(pickControl);
      if (picked === 'over') { over = true; break; }
      if (picked) {
        const box = await page.locator('[data-tap]').first().boundingBox({ timeout: 300 }).catch(() => null);
        if (box && box.y > 0 && box.y < 800) {
          await page.touchscreen.tap(box.x + Math.min(9, box.width / 2), box.y + Math.min(12, box.height / 2));
          taps++;
        }
      }
      await page.waitForTimeout(220);
      if (shots < 3 && Date.now() - t0 > (shots + 1) * LIM / 4) await page.screenshot({ path: `${out}/${game}-${shots++}.png` });
    }
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${game}-end.png` });
    const { anims, leftover } = await page.evaluate(() => ({
      anims: window.__anims,
      leftover: document.querySelectorAll('.bj-fly-chip,.tx-fly-chip').length
    }));
    console.log(`\n${game}: ${taps} taps, ${over ? 'finished' : 'still running'}, leftover chips ${leftover}, ${errors.size ? 'ERRORS ' + [...errors].slice(0, 3).join(' | ') : 'no errors'}`);
    for (const [name, r] of Object.entries(anims)) {
      console.log(`  ${name}: ${r.runs}x ${r.ms}ms, finished ${r.finished}, cancelled ${r.cancelled}, element kept ${r.kept}`);
    }
    await ctx.close();
  }
  await browser.close();
})();
