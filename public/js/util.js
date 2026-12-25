'use strict';
// Small helpers every page script may use. Loaded before all of them.

// Text that goes into an HTML string: names, chat, custom words.
window.escapeHtml = function(v) {
  return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};

// One text written in Chinese and English in the code. js/lang/langs.js replaces these three when it loads
// and adds the other languages.
window._pick = window._pick || function(zh, en) { return window.__ACTIVE_LANG === 'en' && en ? en : zh; };
window._pickAll = window._pickAll || window._pick;
window._fromServer = window._fromServer || function(raw) { return raw; };

// Names or cards in a row: 甲、乙 in Chinese and Japanese, A, B everywhere else
window.listOf = function(items) {
  return items.join(window.__ACTIVE_LANG === 'en' && window.__UI_LANG !== 'ja' ? ', ' : '、');
};

// Pieces and tiles that carry a Chinese character: these readers know the traditional ones
window.traditionalPieces = function() { return /^(zh-Hant|ja|ko)$/.test(window.__UI_LANG); };

// The player asked their system for less motion.
window.reducedMotion = function() {
  if (window.Motion && typeof window.Motion.reduced === 'function') return !!window.Motion.reduced();
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
};
