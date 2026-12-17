const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function cellStub(i) {
  const set = new Set();
  return {
    dataset: { cell: String(i) }, innerHTML: '', disabled: false,
    classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) },
    get className() { return [...set].join(' '); },
    set className(v) { set.clear(); v.split(/\s+/).filter(Boolean).forEach((c) => set.add(c)); },
  };
}

test('tictactoe: cells are only marked as the winning line once someone has won', () => {
  const cells = Array.from({ length: 9 }, (_, i) => cellStub(i));
  const win = {};
  const document = {
    querySelectorAll: () => cells,
    querySelector: (sel) => cells[Number(/data-cell="(\d)"/.exec(sel)[1])],
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/renderers/tictactoe.js'), 'utf8'), { window: win, document });
  const r = win.gameRenderers.get('tictactoe');
  const marked = () => cells.filter((c) => c.classList.contains('win-cell')).map((c) => Number(c.dataset.cell)).join();

  r.render({ board: Array(9).fill(null), currentPlayer: 0 }, null, 0, null);
  assert.equal(marked(), '', 'nothing is highlighted on an empty board');
  r.render({ board: [0, 0, 0, 1, 1, null, null, null, null], currentPlayer: 0 }, null, 0, 0);
  assert.equal(marked(), '0,1,2');
});
