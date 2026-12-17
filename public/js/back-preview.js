// public/js/back-preview.js
// Android back and browser back on the room/game page. Each back does one step:
// close an open bottom sheet, else leave fullscreen, else confirm mid-game leave, else leave the room.
// The app asks __gnBackLeaves when a back gesture starts: if this back would leave the page, it shows
// the lobby behind the shrinking table while the finger moves (PageTransitions.kt).
// In regular browsers (no window.GameNestNative), pushes one history entry and routes popstate through __gnBack.
(function() {
  'use strict';

  var browserBackBound = false;

  function openSheetBackdrop() {
    var list = document.querySelectorAll('.ui-sheet-backdrop');
    for (var i = 0; i < list.length; i++) {
      if (!list[i].hidden) return list[i];
    }
    return null;
  }

  function needsConfirm() {
    return typeof window.__gnLeaveNeedsConfirm === 'function' && !!window.__gnLeaveNeedsConfirm();
  }

  // Called by MainActivity when the back gesture starts
  window.__gnBackLeaves = function() {
    return !openSheetBackdrop() && !document.body.classList.contains('gn-fs') && !needsConfirm();
  };

  // Called by MainActivity when the gesture commits, or by browser popstate. Returns what it did:
  // 'sheet' | 'fullscreen' | 'confirm' | 'left' | 'none' ('none' makes the app load the lobby itself).
  window.__gnBack = function() {
    var backdrop = openSheetBackdrop();
    if (backdrop) {
      var btn = backdrop.querySelector('.ui-sheet-close');
      if (btn) btn.click();
      return 'sheet';
    }
    if (typeof window.__gnExitFullscreen === 'function' && window.__gnExitFullscreen()) {
      return 'fullscreen';
    }
    if (needsConfirm() && typeof window.__gnConfirmLeave === 'function') {
      window.__gnConfirmLeave();
      return 'confirm';
    }
    if (typeof window.doLeaveRoom === 'function') {
      window.doLeaveRoom();
      return 'left';
    }
    return 'none';
  };

  // Browser back (desktop/mobile browsers outside the Android WebView): catch Back via a room history entry.
  window.__gnInitBrowserBack = function() {
    if (browserBackBound) return;
    if (window.GameNestNative) return;
    if (!window.history || typeof window.history.pushState !== 'function') return;
    browserBackBound = true;
    if (!(window.history.state && window.history.state.gn === 'room')) {
      try {
        window.history.pushState({ gn: 'room' }, '');
      } catch (e) {
        return;
      }
    }
    window.addEventListener('popstate', function() {
      if (window.GameNestNative) return;
      if (typeof window.__gnIsLeaving === 'function' && window.__gnIsLeaving()) return;
      var step = typeof window.__gnBack === 'function' ? window.__gnBack() : 'none';
      if (step === 'sheet' || step === 'fullscreen' || step === 'confirm') {
        try {
          window.history.pushState({ gn: 'room' }, '');
        } catch (e) {}
      }
    });
  };
})();
