'use strict';
// Runs the result screen's text for one seat outside a browser: the real ui/result.js and the real renderer.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const js = (p) => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', p), 'utf8');
// Stands in for any browser object a renderer touches while it loads
const anything = () => new Proxy(function() {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : anything()),
  apply: () => anything(), construct: () => anything(), set: () => true,
});

const cache = {};
function load(game) {
  if (cache[game]) return cache[game];
  const found = {};
  const known = {
    gameRenderers: { set: (id, r) => { found[id] = r; }, get: (id) => found[id] },
    _t: (k) => k, getPlayerName: (i) => 'P' + i, AvatarUI: { html: (a) => a },
    addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    Object, Array, Math, JSON, Date, String, Number, Set, Map, console, performance, Symbol, Promise,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
  };
  ['CardUI', 'CardTable', 'Motion', 'SFX'].forEach((k) => { known[k] = anything(); });
  known.window = known;
  known.document = anything(); known.navigator = {}; known.localStorage = { getItem: () => null, setItem() {} };
  const ctx = vm.createContext(known);
  vm.runInContext(js('util.js'), ctx);
  vm.runInContext(js('ui/result.js'), ctx);
  vm.runInContext(js('renderers/' + game + '.js'), ctx);
  return (cache[game] = { ui: ctx.ResultUI || known.ResultUI, renderer: found[game] || Object.values(found)[0], ctx });
}

function resultFor(game, state, winner, seat, players) {
  const { ui, renderer } = load(game);
  return ui.describe(renderer, state, winner, seat, players || []);
}

module.exports = { resultFor, load };
