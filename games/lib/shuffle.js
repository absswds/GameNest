'use strict';
// Fisher-Yates, in place; returns the same array. Pass a copy (arr.slice()) to keep the original order.
module.exports = function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
