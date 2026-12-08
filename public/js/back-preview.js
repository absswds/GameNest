// public/js/back-preview.js
// Android predictive back on the room/game page. MainActivity's OnBackPressedCallback forwards
// the system back gesture here: start/progress/cancel drive a finger-following preview
// (page shrinks toward the swipe edge), and commit runs one step of "back":
// close an open bottom sheet, else leave fullscreen, else leave the room.
// Desktop and phone browsers never call these, so nothing changes there.
(function() {
  'use strict';

  var root = document.documentElement;
  var MAX_SCALE_DROP = 0.1;  // shrink to 90% at full progress (Material predictive back)
  var MAX_SHIFT_PX = 8;      // and slide 8px toward the swiped edge
  var active = false;

  function reduced() {
    if (window.Motion && typeof window.Motion.reduced === 'function') return window.Motion.reduced();
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function openSheetBackdrop() {
    var list = document.querySelectorAll('.ui-sheet-backdrop');
    for (var i = 0; i < list.length; i++) {
      if (!list[i].hidden) return list[i];
    }
    return null;
  }

  function apply(progress, edge) {
    var p = Math.max(0, Math.min(1, progress));
    var dir = edge === 'right' ? -1 : 1;
    root.style.transformOrigin = '50% 50%';
    root.style.transform = 'translateX(' + (dir * MAX_SHIFT_PX * p).toFixed(1) + 'px) scale(' + (1 - MAX_SCALE_DROP * p).toFixed(4) + ')';
    root.style.borderRadius = Math.round(28 * p) + 'px';
    root.style.overflow = 'hidden';
  }

  function clear(animate) {
    if (!active) return;
    active = false;
    var done = function() {
      root.style.transform = '';
      root.style.transformOrigin = '';
      root.style.borderRadius = '';
      root.style.overflow = '';
      root.style.transition = '';
    };
    if (animate && !reduced()) {
      root.style.transition = 'transform 200ms cubic-bezier(.2,.8,.2,1), border-radius 200ms cubic-bezier(.2,.8,.2,1)';
      root.style.transform = 'translateX(0) scale(1)';
      root.style.borderRadius = '0px';
      setTimeout(done, 220);
    } else {
      done();
    }
  }

  // Called by MainActivity: phase is 'start' | 'progress' | 'cancel'; edge is 'left' | 'right'.
  window.__gnBackPreview = function(phase, progress, edge) {
    if (phase === 'cancel') { clear(true); return; }
    // Only preview a step that actually leaves the page; closing a sheet or fullscreen stays here.
    if (openSheetBackdrop() || document.body.classList.contains('gn-fs') || reduced()) return;
    if (phase === 'start') { active = true; root.style.transition = ''; }
    if (active) apply(progress || 0, edge);
  };

  // Called by MainActivity when the gesture commits. Returns what it did:
  // 'sheet' | 'fullscreen' | 'left' | 'none' ('none' makes the app load the lobby itself).
  window.__gnBack = function() {
    var backdrop = openSheetBackdrop();
    if (backdrop) {
      clear(true);
      var btn = backdrop.querySelector('.ui-sheet-close');
      if (btn) btn.click();
      return 'sheet';
    }
    if (typeof window.__gnExitFullscreen === 'function' && window.__gnExitFullscreen()) {
      clear(true);
      return 'fullscreen';
    }
    if (typeof window.doLeaveRoom === 'function') {
      window.doLeaveRoom();
      return 'left';
    }
    clear(false);
    return 'none';
  };
})();
