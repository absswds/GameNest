// The Android build's Node has no ICU: String.prototype.normalize returns the text unchanged there.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fold } = require('../games/lib/word-langs');

test('a missing Spanish accent still counts when normalize() does nothing', (t) => {
  t.mock.method(String.prototype, 'normalize', function () { return String(this); });
  assert.equal(fold('Camión'), fold('Camion'));
  assert.equal(fold('árbol pingüino niño'), 'arbol pinguino nino');
});
