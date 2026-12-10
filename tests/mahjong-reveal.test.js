const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('../games/mahjong-sichuan'); // router: Sichuan or Cantonese by _options

// While playing, a client sees only its own tiles; once the round is over every
// hand is shown, so the 3D table can lay all hands down face up.
for (const mode of ['sichuan', 'cantonese']) {
  test(mode + ': other hands hidden during play, shown when the round is over', () => {
    const s = game.createState();
    s._options = { mahjongMode: mode };
    game.initGame(s, 4);

    const hasFaces = (h) => Array.isArray(h) && h.length > 0 && h.every(t => t && t.k !== undefined);
    const playing = game.playerView(s, 0);
    assert.ok(hasFaces(playing.hands[0]), 'own hand visible');
    assert.ok(!hasFaces(playing.hands[1]), 'other hand hidden while playing');

    s.phase = 'over';
    const over = game.playerView(s, 0);
    for (let i = 0; i < 4; i++) {
      assert.ok(hasFaces(over.hands[i]), 'hand ' + i + ' shown after the round');
      assert.equal(over.hands[i].length, s.hands[i].length);
    }
  });
}
