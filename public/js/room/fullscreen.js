'use strict';
// Fullscreen and, on a phone, turning the game sideways.
// `room` is the live view of the room that room-client.js makes (roomView).
window.RoomParts = window.RoomParts || {};
window.RoomParts.fullscreen = function(room) {
  var enterBtn = document.getElementById('fsEnterBtn'), exitBtn = document.getElementById('fsExitBtn');
  // 安卓走 WebAppBridge；普通浏览器退化到 Screen Orientation API（多数需已全屏，失败静默）。
  let on = false;

  function available() {
    var eff = typeof window._effectiveGameKey === 'function' ? window._effectiveGameKey() : room.game;
    return !!(room.traits().fullscreen || room.traits(eff).fullscreen);
  }

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  // These draw their own upright fullscreen layout, so fullscreen follows the phone instead of
  // turning it sideways.
  const FS_ANY_WAY_UP = ['pool'];

  function setSideways(want) {
    try {
      var native = window.GameNestNative;
      if (want && FS_ANY_WAY_UP.indexOf(room.game) !== -1) {
        if (native && native.setImmersive) native.setImmersive(true);
        return;
      }
      if (native && native.setImmersiveLandscape) {
        native.setImmersiveLandscape(!!want);
      } else if (window.screen && screen.orientation) {
        if (want && screen.orientation.lock) screen.orientation.lock('landscape').catch(function() {});
        else if (!want && screen.orientation.unlock) screen.orientation.unlock();
      }
    } catch (e) { /* 桌面浏览器不支持，静默降级 */ }
  }

  function enter() {
    if (on || room.phase !== 'playing' || !available()) return;
    on = true;
    document.body.classList.add('gn-fs');

    var hasNative = !!(window.GameNestNative && window.GameNestNative.setImmersiveLandscape);
    if (hasNative) {
      setSideways(true);
    } else {
      var elDoc = document.documentElement;
      var req = elDoc && (elDoc.requestFullscreen || elDoc.webkitRequestFullscreen);
      if (typeof req === 'function') {
        try {
          var p = req.call(elDoc);
          if (p && typeof p.then === 'function') {
            p.then(function() {
              if (on) setSideways(true);
            }, function() {
              if (on) setSideways(true);
            });
          } else {
            setSideways(true);
          }
        } catch (e) {
          setSideways(true);
        }
      } else {
        setSideways(true);
      }
    }

    sync();
    window.dispatchEvent(new CustomEvent('gn:fullscreen', { detail: { on: true } }));
    requestAnimationFrame(function() {
      window.dispatchEvent(new Event('resize'));
    });
  }

  function exit() {
    if (!on) return;
    on = false;
    document.body.classList.remove('gn-fs');
    setSideways(false);
    if (getFullscreenElement()) {
      try {
        var ex = document.exitFullscreen || document.webkitExitFullscreen;
        if (typeof ex === 'function') {
          var p = ex.call(document);
          if (p && typeof p.catch === 'function') p.catch(function() {});
        }
      } catch (e) {}
    }
    sync();
    window.dispatchEvent(new CustomEvent('gn:fullscreen', { detail: { on: false } }));
    requestAnimationFrame(function() {
      window.dispatchEvent(new Event('resize'));
    });
  }

  // Android back (public/js/back-preview.js): leave fullscreen first, before leaving the room.
  window.__gnExitFullscreen = function() {
    if (!on) return false;
    exit();
    return true;
  };

  function onFullscreenChange() {
    if (on && !getFullscreenElement()) {
      exit();
    }
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  var fsLaunchCard = null;
  // The "tap to play fullscreen" card over the board, and the button in the top bar
  function sync() {
    var stage = document.getElementById('gameStage');
    if (enterBtn) enterBtn.style.display = room.phase === 'playing' && available() ? '' : 'none';
    var show = room.phase === 'playing' && available() && !on && room.traits().fullscreen !== 'button';
    if (show && !fsLaunchCard) {
      fsLaunchCard = document.createElement('button');
      fsLaunchCard.type = 'button';
      fsLaunchCard.className = 'fs-launch-card';
      fsLaunchCard.innerHTML = '<span class="fs-launch-icon" aria-hidden="true"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg></span><span class="fs-launch-text"></span>';
      fsLaunchCard.addEventListener('click', enter);
    }
    if (fsLaunchCard) {
      fsLaunchCard.querySelector('.fs-launch-text').textContent = _t('ui_fs_tap_to_play');
      if (show && fsLaunchCard.parentNode !== stage) stage.appendChild(fsLaunchCard);
      fsLaunchCard.hidden = !show;
    }
    stage.classList.toggle('fs-gated', show);
    room.syncEmotes();
  }

  function autoLandscape() {
    if (room.spectating || !room.traits().autoLandscape) return;
    if (window.GameNestNative && window.GameNestNative.setImmersiveLandscape) enter();
  }

  // Leaving the table: also hands back the phone orientation when fullscreen was off already
  function leave() {
    exit();
    setSideways(false);
  }

  if (enterBtn) enterBtn.addEventListener('click', enter);
  if (exitBtn) exitBtn.addEventListener('click', exit);

  return { exit: exit, leave: leave, sync: sync, autoLandscape: autoLandscape };
};
