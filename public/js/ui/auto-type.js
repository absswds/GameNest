// AutoType.want(input, key) — "it is your turn to type": put the cursor in the input and get the phone keyboard up.
// Phone browsers open the keyboard only from inside a touch, so a plain focus() after a broadcast does nothing
// there. When that happens the box pulses, and the next tap anywhere that is not a button opens the keyboard.
// Once per key: a player who closes the keyboard on purpose is left alone.
// opts.tapOnly: never open it by itself (something worth watching is on screen), just wait for the tap.
(function () {
  'use strict';

  var CONTROL = 'a,button,input,select,textarea,label,summary,[role="button"],[role="dialog"],[contenteditable],[data-no-type]';
  var MOVE_PX = 10;
  var armed = null; // { input, placeholder }
  var lastKeys = typeof WeakMap === 'function' ? new WeakMap() : null;
  var startX = 0, startY = 0, moved = false;

  function isTouch() {
    return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  // The visual viewport shrinks when a phone keyboard is open
  function keyboardUp() {
    var vv = window.visualViewport;
    return !!vv && vv.scale <= 1.01 && window.innerHeight - vv.height > 120;
  }

  function usable(input) {
    return !!input && input.isConnected !== false && !input.disabled && input.getClientRects().length > 0;
  }

  function focus(input) {
    try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
  }

  function disarm() {
    if (!armed) return;
    armed.input.classList.remove('gn-type-cue');
    if (armed.input.placeholder === armed.cue) armed.input.placeholder = armed.placeholder;
    armed.input.removeEventListener('focus', onFocus);
    document.removeEventListener('touchstart', onStart, true);
    document.removeEventListener('touchmove', onMove, true);
    document.removeEventListener('touchend', onEnd, true);
    armed = null;
  }

  function onFocus() { disarm(); }

  function onStart(e) {
    var t = e.touches && e.touches[0];
    moved = !t || e.touches.length > 1;
    if (t) { startX = t.clientX; startY = t.clientY; }
  }

  function onMove(e) {
    var t = e.touches && e.touches[0];
    if (t && Math.abs(t.clientX - startX) + Math.abs(t.clientY - startY) > MOVE_PX) moved = true;
  }

  function onEnd(e) {
    if (!armed || moved) return;
    var input = armed.input;
    if (!usable(input)) { disarm(); return; }
    if (e.target && e.target.closest && e.target.closest(CONTROL)) return; // that tap means something else
    if (e.cancelable) e.preventDefault(); // or the click that follows takes the focus away again
    disarm();
    if (document.activeElement === input) input.blur(); // focused without a keyboard: focusing again opens it
    focus(input);
  }

  function showCue() {
    if (!armed.cue || armed.input.placeholder === armed.cue) return;
    armed.placeholder = armed.input.placeholder;
    armed.input.placeholder = armed.cue;
  }

  function arm(input) {
    disarm();
    if (!usable(input)) return;
    armed = { input: input, placeholder: '', cue: typeof window._t === 'function' ? window._t('tap_to_type') : '' };
    showCue();
    input.classList.add('gn-type-cue');
    if (document.activeElement !== input) input.addEventListener('focus', onFocus);
    document.addEventListener('touchstart', onStart, { capture: true, passive: true });
    document.addEventListener('touchmove', onMove, { capture: true, passive: true });
    document.addEventListener('touchend', onEnd, { capture: true, passive: false });
  }

  function want(input, key, opts) {
    if (!input || !lastKeys) return;
    if (lastKeys.get(input) === key) {
      if (armed && armed.input === input) showCue(); // the renderer may have written its own placeholder again
      return;
    }
    lastKeys.set(input, key);
    var tapOnly = !!(opts && opts.tapOnly);
    if (!isTouch()) { focus(input); return; }
    if (tapOnly) { arm(input); return; }
    focus(input);
    if (window.GameNestNative) return; // the app's WebView opens the keyboard without a touch
    setTimeout(function () {
      if (usable(input) && !keyboardUp() && lastKeys.get(input) === key) arm(input);
    }, 450);
  }

  // The turn to type is over: forget the key, so the next turn asks again
  function done(input) {
    if (!input || !lastKeys) return;
    lastKeys.delete(input);
    if (armed && armed.input === input) disarm();
  }

  window.AutoType = { want: want, done: done };
})();
