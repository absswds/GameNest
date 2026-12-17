const test = require('node:test');
const assert = require('node:assert/strict');
const CardUI = require('../public/js/ui/cards.js');

function apply(state, changes) {
  for (const ch of changes) state[ch.index] = ch.selected;
}

test('CardUI.createSwipeTracker: plain tap toggles single card on and off', () => {
  const tracker = CardUI.createSwipeTracker();
  const state = [false, false, false, false];

  const c1 = tracker.start(2, state[2]);
  assert.deepEqual(c1, [{ index: 2, selected: true }]);
  apply(state, c1);
  tracker.end();
  assert.equal(state[2], true);

  const c2 = tracker.start(2, state[2]);
  assert.deepEqual(c2, [{ index: 2, selected: false }]);
  apply(state, c2);
  tracker.end();
  assert.equal(state[2], false);
});

test('CardUI.createSwipeTracker: select run keeps already-selected cards selected and toggles once per gesture', () => {
  const tracker = CardUI.createSwipeTracker();
  const state = [false, false, true, false, false];

  const startChanges = tracker.start(1, state[1]);
  assert.deepEqual(startChanges, [{ index: 1, selected: true }]);
  apply(state, startChanges);

  assert.deepEqual(tracker.moveTo(2, (i) => state[i]), []);
  const c3 = tracker.moveTo(3, (i) => state[i]);
  assert.deepEqual(c3, [{ index: 3, selected: true }]);
  apply(state, c3);

  // Sweeping back over already-visited cards must not untoggle them
  assert.deepEqual(tracker.moveTo(1, (i) => state[i]), []);
  tracker.end();

  assert.deepEqual(state, [false, true, true, true, false]);
});

test('CardUI.createSwipeTracker: deselect run right-to-left', () => {
  const tracker = CardUI.createSwipeTracker();
  const state = [true, false, true, true, true];

  const c4 = tracker.start(4, state[4]);
  assert.deepEqual(c4, [{ index: 4, selected: false }]);
  apply(state, c4);

  const c3 = tracker.moveTo(3, (i) => state[i]);
  assert.deepEqual(c3, [{ index: 3, selected: false }]);
  apply(state, c3);

  assert.deepEqual(tracker.moveTo(1, (i) => state[i]), [{ index: 2, selected: false }]);
  apply(state, [{ index: 2, selected: false }]);

  assert.deepEqual(tracker.moveTo(4, (i) => state[i]), []);
  tracker.end();

  assert.deepEqual(state, [true, false, false, false, false]);
});

test('CardUI.createSwipeTracker: fast-swipe interpolation hits skipped cards in both directions', () => {
  const tracker = CardUI.createSwipeTracker();
  const state = [false, false, false, false, false, false];

  apply(state, tracker.start(1, state[1]));
  const forward = tracker.moveTo(5, (i) => state[i]);
  assert.deepEqual(forward, [
    { index: 2, selected: true },
    { index: 3, selected: true },
    { index: 4, selected: true },
    { index: 5, selected: true },
  ]);
  apply(state, forward);
  tracker.end();
  assert.deepEqual(state, [false, true, true, true, true, true]);

  apply(state, tracker.start(5, state[5]));
  const backward = tracker.moveTo(1, (i) => state[i]);
  assert.deepEqual(backward, [
    { index: 4, selected: false },
    { index: 3, selected: false },
    { index: 2, selected: false },
    { index: 1, selected: false },
  ]);
  apply(state, backward);
  tracker.end();
  assert.deepEqual(state, [false, false, false, false, false, false]);
});

test('CardUI.createSwipeTracker: cancel reverts changes made during gesture and clears active state', () => {
  const tracker = CardUI.createSwipeTracker();
  const state = [false, true, false, false];

  apply(state, tracker.start(0, state[0]));
  const moved = tracker.moveTo(2, (i) => state[i]);
  assert.deepEqual(moved, [{ index: 2, selected: true }]);
  apply(state, moved);

  const reverts = tracker.cancel();
  assert.deepEqual(reverts, [
    { index: 2, selected: false },
    { index: 0, selected: false },
  ]);
  apply(state, reverts);

  assert.equal(tracker.isActive(), false);
  assert.deepEqual(state, [false, true, false, false]);
  assert.deepEqual(tracker.moveTo(3, (i) => state[i]), []);
});

test('CardUI.createSwipeTracker: ignores invalid indices and inactive moveTo calls', () => {
  const tracker = CardUI.createSwipeTracker();
  assert.deepEqual(tracker.moveTo(0, () => false), []);
  assert.deepEqual(tracker.start(-1, false), []);
  assert.equal(tracker.isActive(), false);
  assert.deepEqual(tracker.start(0, false), [{ index: 0, selected: true }]);
  assert.deepEqual(tracker.moveTo(-1, () => false), []);
  tracker.end();
  assert.equal(tracker.isActive(), false);
});
