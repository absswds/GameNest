// Balance check for The Mole: how often the crew wins, bots only.
//   node scripts/sim-mole-balance.js [--n=300] [--difficulty=hard]
// Per table size, role set and difficulty: crew wins, and how the games ended.
const mole = require('../games/mole');
const bot = require('../bots/mole');
const ONLY = (process.argv.find((a) => a.startsWith('--difficulty=')) || '').slice(13);
const N = Number((process.argv.find((a) => a.startsWith('--n=')) || '').slice(4)) || 300;
for (const setup of ['few', 'more', 'all']) for (const n of [5, 7, 10]) for (const difficulty of ONLY ? [ONLY] : ['easy', 'normal', 'hard']) {
  let crew = 0; const ends = {};
  for (let g = 0; g < N; g++) {
    const s = mole.createState(); s._options = { moleSetup: setup, difficulty, thinkTime: 0 };
    mole.initGame(s, n);
    const bots = Array.from({ length: n }, (_, i) => bot.createBot(i));
    for (let k = 0; s.winner === null && k < 2000; k++) {
      const p = mole.getPendingActors(s)[0];
      const err = mole.handleMove(bots[p].getMove({ ...mole.playerView(s, p), _options: s._options }), s, p);
      if (err) throw new Error(s.phase + ' ' + err);
    }
    if (s.winner === -2) crew++;
    const key = (s.winner === -2 ? 'crew:' : 'moles:') + s.endReason;
    ends[key] = (ends[key] || 0) + 1;
  }
  console.log(setup.padEnd(5), String(n).padStart(2), difficulty.padEnd(7), 'crew', (100 * crew / N).toFixed(0).padStart(3) + '%', JSON.stringify(ends));
}
