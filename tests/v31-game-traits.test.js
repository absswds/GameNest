// The client's per-game table (TRAITS in game-catalog.js) and the game / bot modules must tell the same story.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'public/js/game-catalog.js'), 'utf8'), sandbox);
const { gameCatalog } = sandbox.window;
const games = gameCatalog.list();

test('every lobby game has a module, and the table agrees with it', () => {
  for (const g of games) {
    const mod = require(path.join(root, 'games', g.id));
    const t = gameCatalog.traits(g.id);
    assert.equal(g.maxPlayers, mod.maxPlayers, g.id + ' maxPlayers');
    assert.equal(!!t.solo, mod.minPlayers === 1, g.id + ' solo');
    assert.equal(t.stage === 'match', !!mod.match, g.id + ' match');
    if (mod.match) assert.equal(mod.maxPlayers, 2, g.id + ' match needs two seats');
  }
});

test('a game offers difficulty levels exactly when its bot reads them', () => {
  for (const g of games) {
    const file = path.join(root, 'bots', g.id + '.js');
    const reads = fs.existsSync(file) && /getDifficulty|pickFor|isHard|isEasy|getDepth|isNightmare|_options\.difficulty/.test(fs.readFileSync(file, 'utf8'));
    if (gameCatalog.traits(g.id).levels) assert.ok(reads, g.id + ' offers levels its bot ignores');
    if (reads && g.supportsAI) assert.ok(gameCatalog.traits(g.id).levels, g.id + ' hides the levels of its bot');
  }
});

test('the table names no unknown game', () => {
  for (const g of gameCatalog.newGames()) assert.ok(g.name, g.id);
  assert.deepEqual({ ...gameCatalog.traits('constructor') }, {});
});
