// Bubble Gulp renderer: canvas arena with multi-cell interpolation by id,
// mass-weighted camera + spread zoom, pellets, floating left touch joystick,
// bottom-right split/eject touch buttons, mouse steering, and Arrow/Space/W keys.
(function () {
  var DEFAULT_W = 2000;
  var DEFAULT_H = 2000;
  var DEFAULT_TICK_MS = 33;
  var SEND_MS = 50;
  var EJECT_SEND_MS = 125;
  var SPLIT_SEND_MS = 380;
  var POP_MS = 380;
  var SHAKE_MS = 260;
  var JOY_HINT_MS = 3000;
  var EAT_RATIO = 0.85;

  // Matches .player-tag.p0..p3 in style.css, extended cleanly to 8 seats.
  var PLAYER_COLORS = [
    '#1a1a1a',
    '#c8a45c',
    '#d4695a',
    '#5a9e6f',
    '#3b82f6',
    '#9b59b6',
    '#14b8a6',
    '#e67e22',
  ];
  var FOOD_COLORS = [
    '#ef5350',
    '#42a5f5',
    '#66bb6a',
    '#ffa726',
    '#ab47bc',
    '#26a69a',
    '#ec407a',
    '#ffca28',
  ];

  var KEY_MAP = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  };

  var containerEl = null;
  var wrapEl = null;
  var canvas = null;
  var ctx = null;
  var joystick = null;
  var actionsEl = null;
  var splitBtn = null;
  var ejectBtn = null;
  var joyHintEl = null;
  var joyHintTimer = null;
  var joyHintDone = false;
  var ejectRepeatTimer = null;
  var rafId = null;

  var cssW = 0;
  var cssH = 0;
  var dpr = 1;
  var sideways = false;
  var lastFs = false;

  var me = null;
  var prevSnap = null;
  var curSnap = null;
  var curAt = 0;

  var camX = DEFAULT_W / 2;
  var camY = DEFAULT_H / 2;
  var camZoom = 1;
  var camInit = false;
  var camAt = 0;

  var eatPops = [];
  var shakeUntil = 0;
  var shakeStrength = 0;
  var minimapBox = { x: 0, y: 0, w: 0, h: 0 };

  function bubbleRelation(myMinR, myMaxR, otherR, eatRatio) {
    if (!(myMaxR > 0) || !(otherR > 0)) return null;
    var ratio = eatRatio == null ? EAT_RATIO : eatRatio;
    if (myMinR < otherR * ratio) return 'threat';
    if (otherR < myMaxR * ratio) return 'edible';
    return null;
  }

  function computeMinimapLayout(w, h, arenaW, arenaH, touch, out) {
    var box = out || { x: 0, y: 0, w: 0, h: 0 };
    var size = Math.round(Math.max(56, Math.min(88, Math.min(w, h) * 0.19)));
    var aspect = (arenaH > 0 && arenaW > 0) ? (arenaH / arenaW) : 1;
    var mh = Math.round(size * aspect);
    box.w = size;
    box.h = mh;
    box.x = 12;
    box.y = touch ? Math.max(6, Math.min(48, h - mh - 6)) : Math.max(6, h - mh - 12);
    return box;
  }

  // Input states
  var touchDir = { x: 0, y: 0, active: false };
  var mouseDir = { active: false, clientX: 0, clientY: 0, pointerId: null };
  var keysDown = new Set();
  var lastSentDir = { x: 0, y: 0 };
  var lastSentAt = 0;
  var lastSplitAt = 0;
  var lastEjectAt = 0;
  var sendTimer = null;

  function tr(key, fallback) {
    if (typeof window._t === 'function') {
      var v = window._t(key);
      if (v && v !== key) return v;
    }
    return fallback || key;
  }

  var reduced = window.reducedMotion;

  function isDark() {
    return document.documentElement && document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function isFullscreen() {
    return !!(document.body && document.body.classList.contains('gn-fs'));
  }

  function isTouchLike() {
    if (wrapEl && wrapEl.classList.contains('show-touch')) return true;
    if ('ontouchstart' in window || (navigator && navigator.maxTouchPoints > 0)) return true;
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    return window.innerWidth <= 960 || window.innerHeight <= 540;
  }

  function playerName(idx) {
    if (typeof window.getPlayerName === 'function') return window.getPlayerName(idx);
    if (window.gamePlayers && window.gamePlayers[idx] && window.gamePlayers[idx].name) {
      return window.gamePlayers[idx].name;
    }
    return tr('player', 'Player') + ' ' + (idx + 1);
  }

  function installStyles() {
    if (typeof window.injectStylesOnce !== 'function') return;
    window.injectStylesOnce('bg-styles',
      '.bg-wrap{position:relative;display:flex;justify-content:center;align-items:center;width:100%;max-width:100%;' +
        'border-radius:18px;overflow:hidden;box-shadow:var(--ge-shadow-lift,0 10px 28px rgba(0,0,0,0.14));' +
        'touch-action:none;user-select:none;-webkit-user-select:none}' +
      '.bg-wrap.sideways{border-radius:14px}' +
      'body.gn-fs #boardArea{width:100%;height:100%;min-height:0;display:flex;align-items:center;justify-content:center}' +
      'body.gn-fs .bg-wrap{width:100%;height:100%;border-radius:0;box-shadow:none}' +
      '.bg-canvas{display:block;touch-action:none;user-select:none;-webkit-user-select:none;' +
        '-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:crosshair}' +
      '@media(hover:hover){.bg-canvas:hover{filter:brightness(1.01)}}' +
      '.bg-actions{position:absolute;right:max(14px,env(safe-area-inset-right,0px));' +
        'bottom:max(14px,env(safe-area-inset-bottom,0px));display:none;align-items:flex-end;gap:12px;' +
        'z-index:16;pointer-events:none;touch-action:none}' +
      '.bg-wrap.show-touch .bg-actions{display:flex}' +
      '@media(pointer:coarse),(hover:none),(max-width:960px),(max-height:540px){.bg-actions{display:flex}}' +
      'body.gn-fs .bg-actions{right:max(16px,env(safe-area-inset-right,0px));' +
        'bottom:max(16px,env(safe-area-inset-bottom,0px))}' +
      '.bg-actions.is-hidden{display:none !important}' +
      '.bg-act-btn{pointer-events:auto;min-width:68px;min-height:68px;width:68px;height:68px;border-radius:50%;' +
        'border:1.5px solid rgba(28,27,25,0.22);background:rgba(255,253,248,0.58);color:#1c1b19;' +
        'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
        'box-shadow:0 4px 14px rgba(0,0,0,0.16);' +
        'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:0;margin:0;' +
        'cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;' +
        '-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;' +
        'transition:transform 90ms ease,opacity 140ms ease,background-color 140ms ease}' +
      '.bg-act-btn svg{width:28px;height:28px;display:block;pointer-events:none}' +
      '.bg-act-btn span{font-size:10px;font-weight:800;line-height:1;letter-spacing:0.02em;pointer-events:none}' +
      '.bg-act-btn.is-pressed{transform:scale(0.91);background:rgba(255,253,248,0.82)}' +
      '.bg-act-btn.is-dim{opacity:0.45}' +
      ':root[data-theme="dark"] .bg-act-btn{background:rgba(24,26,31,0.62);border-color:rgba(255,255,255,0.24);' +
        'color:#f5f5f7;box-shadow:0 4px 16px rgba(0,0,0,0.38)}' +
      ':root[data-theme="dark"] .bg-act-btn.is-pressed{background:rgba(42,46,56,0.85)}' +
      '@keyframes bg-joy-pulse{0%,100%{transform:scale(1);opacity:0.46}50%{transform:scale(1.06);opacity:0.68}}' +
      '.bg-joy-hint{position:absolute;left:max(18px,env(safe-area-inset-left,0px));' +
        'bottom:max(18px,env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;align-items:center;gap:6px;' +
        'pointer-events:none;z-index:11;opacity:0.9;transition:opacity 240ms ease}' +
      '.bg-joy-hint.is-gone{opacity:0}' +
      '.bg-joy-hint-ring{width:112px;height:112px;border-radius:50%;box-sizing:border-box;' +
        'border:1.5px dashed rgba(28,27,25,0.36);background:rgba(255,253,248,0.18);' +
        'display:flex;align-items:center;justify-content:center;animation:bg-joy-pulse 1.6s ease-in-out infinite}' +
      '.bg-joy-hint-dot{width:42px;height:42px;border-radius:50%;background:rgba(255,253,248,0.42);' +
        'border:1.5px solid rgba(185,149,79,0.55)}' +
      '.bg-joy-hint-text{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;' +
        'background:rgba(255,253,248,0.75);color:#5d5850;box-shadow:0 1px 4px rgba(0,0,0,0.08)}' +
      ':root[data-theme="dark"] .bg-joy-hint-ring{border-color:rgba(255,255,255,0.34);background:rgba(24,26,31,0.22)}' +
      ':root[data-theme="dark"] .bg-joy-hint-dot{background:rgba(245,245,247,0.32)}' +
      ':root[data-theme="dark"] .bg-joy-hint-text{background:rgba(24,26,31,0.75);color:#a0a4ad}' +
      '@media(prefers-reduced-motion:reduce){' +
        '.bg-joy-hint,.bg-joy-hint-ring,.bg-act-btn{animation:none !important;transition:none !important}' +
        '.bg-joy-hint-ring{opacity:0.5}' +
      '}' +
      '#gameStage:has(.bg-wrap) .player-tag.p4 .dot{background:#3b82f6}' +
      '#gameStage:has(.bg-wrap) .player-tag.p5 .dot{background:#9b59b6}' +
      '#gameStage:has(.bg-wrap) .player-tag.p6 .dot{background:#14b8a6}' +
      '#gameStage:has(.bg-wrap) .player-tag.p7 .dot{background:#e67e22}'
    );
  }

  function hideJoyHint() {
    joyHintDone = true;
    if (joyHintTimer) {
      clearTimeout(joyHintTimer);
      joyHintTimer = null;
    }
    if (joyHintEl) {
      joyHintEl.classList.add('is-gone');
    }
  }

  function maybeStartJoyHint() {
    if (joyHintDone || !joyHintEl || me === null || !curSnap || curSnap.winner !== null) return;
    if (!isTouchLike()) {
      joyHintEl.classList.add('is-gone');
      return;
    }
    joyHintEl.classList.remove('is-gone');
    if (!joyHintTimer) {
      joyHintTimer = setTimeout(hideJoyHint, JOY_HINT_MS);
    }
  }

  function resize() {
    if (!canvas || !containerEl || !document.body.contains(containerEl)) return;
    var fs = isFullscreen();
    var nextSideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var wrapBox = containerEl.closest && containerEl.closest('.board-wrap');
    var fitEl = (nextSideways && wrapBox) || containerEl;
    var fit = window.boardFit ? window.boardFit(fitEl) : { w: window.innerWidth - 24, h: window.innerHeight - 200 };

    var w, h;
    if (fs && wrapBox) {
      var rect = wrapBox.getBoundingClientRect();
      w = Math.max(260, Math.floor(rect.width || window.innerWidth));
      h = Math.max(200, Math.floor(rect.height || window.innerHeight));
    } else {
      w = Math.max(260, Math.floor(fit.w));
      var portrait = window.innerHeight > window.innerWidth;
      var actions = document.getElementById('gameActions');
      var below = portrait && actions && actions.offsetParent ? actions.getBoundingClientRect().height + 16 : 0;
      h = Math.max(220, Math.floor(Math.min(fit.h, (nextSideways || portrait) ? fit.h - below : Math.max(320, w * 0.72))));
    }

    var nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    var nextW = Math.round(w * nextDpr);
    var nextH = Math.round(h * nextDpr);

    sideways = nextSideways;
    lastFs = fs;
    if (wrapEl) wrapEl.classList.toggle('sideways', sideways);

    if (cssW === w && cssH === h && dpr === nextDpr && canvas.width === nextW && canvas.height === nextH) {
      return;
    }

    cssW = w;
    cssH = h;
    dpr = nextDpr;
    canvas.width = nextW; // setting width clears canvas; redraw right below
    canvas.height = nextH;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    draw(performance.now());
  }

  function snapshot(state) {
    var arena = state.arena || { w: DEFAULT_W, h: DEFAULT_H };
    var players = (state.players || []).map(function (p) {
      var rawCells = Array.isArray(p.cells) ? p.cells : (p.r > 0 ? [{ id: 1, x: p.x, y: p.y, r: p.r, mass: p.mass }] : []);
      var cells = rawCells.map(function (c, ci) {
        var r = c.r || 0;
        return {
          id: c.id != null ? c.id : ci + 1,
          x: c.x || 0,
          y: c.y || 0,
          r: r,
          mass: c.mass != null ? c.mass : r * r,
        };
      });
      return {
        cells: cells,
        mass: p.mass || 0,
        best: p.best || 0,
        eats: p.eats || 0,
        alive: !!p.alive,
        respawnTicks: p.respawnTicks || 0,
        shieldTicks: p.shieldTicks || 0,
      };
    });
    return {
      tick: state.tick || 0,
      tickMs: state.tickMs || DEFAULT_TICK_MS,
      timeLimitTicks: state.timeLimitTicks || 5400,
      w: arena.w || DEFAULT_W,
      h: arena.h || DEFAULT_H,
      food: Array.isArray(state.food) ? state.food : [],
      pellets: Array.isArray(state.pellets) ? state.pellets : [],
      players: players,
      winner: state.winner == null ? null : state.winner,
      winners: Array.isArray(state.winners) ? state.winners.slice() : null,
    };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function canPlay() {
    return me !== null && curSnap && curSnap.winner === null &&
      curSnap.players[me] && curSnap.players[me].alive;
  }

  function canSplitNow() {
    if (!canPlay()) return false;
    var cells = curSnap.players[me].cells;
    if (!cells || cells.length >= 8) return false;
    for (var i = 0; i < cells.length; i++) {
      if ((cells[i].mass || cells[i].r * cells[i].r) >= 800) return true;
    }
    return false;
  }

  function canEjectNow() {
    if (!canPlay()) return false;
    var cells = curSnap.players[me].cells;
    if (!cells) return false;
    for (var i = 0; i < cells.length; i++) {
      if ((cells[i].mass || cells[i].r * cells[i].r) >= 472) return true;
    }
    return false;
  }

  function syncActionButtons() {
    if (!actionsEl) return;
    var visible = me !== null && curSnap && curSnap.winner === null;
    actionsEl.classList.toggle('is-hidden', !visible);
    if (splitBtn) splitBtn.classList.toggle('is-dim', !canSplitNow());
    if (ejectBtn) ejectBtn.classList.toggle('is-dim', !canEjectNow());
  }

  function sendSplit() {
    if (!canPlay() || typeof window.makeGameMove !== 'function') return;
    var now = performance.now();
    if (now - lastSplitAt < SPLIT_SEND_MS) return;
    lastSplitAt = now;
    if (canSplitNow()) {
      if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('whoosh');
      if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
        try { window.GNHaptics.play('tick'); } catch (_) {}
      }
    }
    window.makeGameMove({ type: 'split' });
  }

  function sendEject() {
    if (!canPlay() || typeof window.makeGameMove !== 'function') return;
    var now = performance.now();
    if (now - lastEjectAt < EJECT_SEND_MS) return;
    lastEjectAt = now;
    window.makeGameMove({ type: 'eject' });
  }

  function interpolatedCells(idx, now) {
    var cur = curSnap.players[idx];
    if (!cur || !cur.alive || !cur.cells.length) return [];
    var prev = prevSnap && prevSnap.players[idx];
    var prevMap = null;
    if (prev && prev.alive && prev.cells.length) {
      prevMap = new Map();
      for (var pi = 0; pi < prev.cells.length; pi++) {
        prevMap.set(prev.cells[pi].id, prev.cells[pi]);
      }
    }
    var tickMs = curSnap.tickMs || DEFAULT_TICK_MS;
    var t = Math.min(1, Math.max(0, (now - curAt) / tickMs));
    var out = [];
    for (var ci = 0; ci < cur.cells.length; ci++) {
      var c = cur.cells[ci];
      var pc = prevMap ? prevMap.get(c.id) : null;
      if (pc && Math.hypot(c.x - pc.x, c.y - pc.y) <= 220) {
        out.push({
          id: c.id,
          x: lerp(pc.x, c.x, t),
          y: lerp(pc.y, c.y, t),
          r: lerp(pc.r, c.r, t),
          mass: c.mass,
          shieldTicks: cur.shieldTicks,
        });
      } else {
        out.push({
          id: c.id,
          x: c.x,
          y: c.y,
          r: c.r,
          mass: c.mass,
          shieldTicks: cur.shieldTicks,
        });
      }
    }
    return out;
  }

  function cellsSummary(cells) {
    if (!cells || !cells.length) return null;
    var totalMass = 0;
    var sx = 0;
    var sy = 0;
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      var m = c.mass || (c.r * c.r) || 1;
      totalMass += m;
      sx += c.x * m;
      sy += c.y * m;
    }
    var cx = sx / totalMass;
    var cy = sy / totalMass;
    var maxSpan = 0;
    for (var j = 0; j < cells.length; j++) {
      var cell = cells[j];
      var span = Math.hypot(cell.x - cx, cell.y - cy) + cell.r;
      if (span > maxSpan) maxSpan = span;
    }
    return { x: cx, y: cy, totalMass: totalMass, totalR: Math.sqrt(totalMass), maxSpan: maxSpan };
  }

  function currentPlayerScreenPos() {
    if (me === null || !curSnap || !curSnap.players[me]) {
      return { x: cssW * 0.5, y: cssH * 0.5 };
    }
    var sum = cellsSummary(interpolatedCells(me, performance.now()));
    if (!sum) return { x: cssW * 0.5, y: cssH * 0.5 };
    return {
      x: (sum.x - camX) * camZoom + cssW * 0.5,
      y: (sum.y - camY) * camZoom + cssH * 0.5,
    };
  }

  function desiredDir() {
    if (!canPlay()) return { x: 0, y: 0 };
    if (touchDir.active) return { x: touchDir.x, y: touchDir.y };
    if (mouseDir.active && canvas) {
      var rect = canvas.getBoundingClientRect();
      var sx = mouseDir.clientX - rect.left;
      var sy = mouseDir.clientY - rect.top;
      var pos = currentPlayerScreenPos();
      var dx = sx - pos.x;
      var dy = sy - pos.y;
      var d = Math.hypot(dx, dy);
      if (d < 10) return { x: 0, y: 0 };
      return { x: dx / d, y: dy / d };
    }
    var kx = (keysDown.has('right') ? 1 : 0) - (keysDown.has('left') ? 1 : 0);
    var ky = (keysDown.has('down') ? 1 : 0) - (keysDown.has('up') ? 1 : 0);
    if (kx !== 0 || ky !== 0) {
      var kl = Math.hypot(kx, ky);
      return { x: kx / kl, y: ky / kl };
    }
    return { x: 0, y: 0 };
  }

  function sendDir(force) {
    if (!curSnap || curSnap.winner !== null || me === null) return;
    if (typeof window.makeGameMove !== 'function') return;
    var d = desiredDir();
    var rx = Math.round(d.x * 1000) / 1000;
    var ry = Math.round(d.y * 1000) / 1000;
    var diff = Math.hypot(rx - lastSentDir.x, ry - lastSentDir.y);
    var isZero = rx === 0 && ry === 0;
    var wasZero = lastSentDir.x === 0 && lastSentDir.y === 0;
    if (!force && isZero && wasZero) return;

    var now = performance.now();
    var wait = SEND_MS - (now - lastSentAt);
    if (!force && wait > 0 && !(isZero && !wasZero) && diff < 0.2) {
      if (!sendTimer) {
        sendTimer = setTimeout(function () {
          sendTimer = null;
          sendDir(false);
        }, wait);
      }
      return;
    }
    if (!force && diff < 0.02 && !mouseDir.active) return;

    if (sendTimer) {
      clearTimeout(sendTimer);
      sendTimer = null;
    }
    lastSentAt = now;
    lastSentDir = { x: rx, y: ry };
    window.makeGameMove({ type: 'dir', x: rx, y: ry });
  }

  // Share of the remaining distance to cover in dt ms, for a camera tuned as `at60` per frame at 60 Hz.
  function cameraShare(at60, dt) {
    return 1 - Math.pow(1 - at60, dt * 60 / 1000);
  }

  function updateCamera(now) {
    if (!curSnap) return;
    var dt = Math.max(0, Math.min(100, now - camAt));
    camAt = now;
    var targetX = curSnap.w * 0.5;
    var targetY = curSnap.h * 0.5;
    var targetR = 20;
    var maxSpan = 20;

    if (me !== null && curSnap.players[me]) {
      var sum = cellsSummary(interpolatedCells(me, now));
      if (sum) {
        targetX = sum.x;
        targetY = sum.y;
        targetR = sum.totalR;
        maxSpan = sum.maxSpan;
      } else if (camInit) {
        targetX = camX;
        targetY = camY;
        targetR = 24;
        maxSpan = 24;
      }
    } else {
      // Spectator: follow the largest living player's mass-weighted centre.
      var bestSum = null;
      for (var i = 0; i < curSnap.players.length; i++) {
        var plSum = cellsSummary(interpolatedCells(i, now));
        if (plSum && (!bestSum || plSum.totalMass > bestSum.totalMass)) bestSum = plSum;
      }
      if (bestSum) {
        targetX = bestSum.x;
        targetY = bestSum.y;
        targetR = bestSum.totalR;
        maxSpan = bestSum.maxSpan;
      }
    }

    var minDim = Math.min(cssW, cssH);
    var baseScale = minDim / 520;
    var sizeZoom = baseScale * Math.pow(20 / Math.max(20, targetR), 0.35);
    var spreadZoom = (minDim * 0.42) / Math.max(70, maxSpan + 35);
    var targetZoom = Math.max(0.22, Math.min(2.2, Math.min(sizeZoom, spreadZoom)));

    if (!camInit || reduced()) {
      camX = targetX;
      camY = targetY;
      camZoom = targetZoom;
      camInit = true;
    } else {
      camX += (targetX - camX) * cameraShare(0.25, dt);
      camY += (targetY - camY) * cameraShare(0.25, dt);
      camZoom += (targetZoom - camZoom) * cameraShare(0.08, dt);
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawArena(now, dark) {
    var halfW = (cssW * 0.5) / camZoom;
    var halfH = (cssH * 0.5) / camZoom;
    var left = camX - halfW;
    var right = camX + halfW;
    var top = camY - halfH;
    var bottom = camY + halfH;

    // Out-of-bounds surround
    ctx.fillStyle = dark ? '#0d1016' : '#dfe6ee';
    ctx.fillRect(left - 20, top - 20, halfW * 2 + 40, halfH * 2 + 40);

    // Arena surface
    ctx.fillStyle = dark ? '#161b24' : '#f8fafc';
    ctx.fillRect(0, 0, curSnap.w, curSnap.h);

    // Grid lines (clipped to arena & visible viewport)
    var step = 100;
    var gx0 = Math.max(0, Math.floor(left / step) * step);
    var gx1 = Math.min(curSnap.w, Math.ceil(right / step) * step);
    var gy0 = Math.max(0, Math.floor(top / step) * step);
    var gy1 = Math.min(curSnap.h, Math.ceil(bottom / step) * step);

    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(28,27,25,0.06)';
    ctx.lineWidth = Math.max(1, 1 / camZoom);
    ctx.beginPath();
    for (var gx = gx0; gx <= gx1; gx += step) {
      ctx.moveTo(gx, gy0);
      ctx.lineTo(gx, gy1);
    }
    for (var gy = gy0; gy <= gy1; gy += step) {
      ctx.moveTo(gx0, gy);
      ctx.lineTo(gx1, gy);
    }
    ctx.stroke();

    // Arena border
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.28)' : 'rgba(28,27,25,0.28)';
    ctx.lineWidth = Math.max(3, 4 / camZoom);
    ctx.strokeRect(0, 0, curSnap.w, curSnap.h);

    // Food dots inside visible viewport
    var food = curSnap.food;
    var pad = 20;
    for (var fi = 0; fi < food.length - 1; fi += 2) {
      var fx = food[fi];
      var fy = food[fi + 1];
      if (fx < left - pad || fx > right + pad || fy < top - pad || fy > bottom + pad) continue;
      var ci = ((fx * 73856093) ^ (fy * 19349663)) & 7;
      ctx.fillStyle = FOOD_COLORS[ci];
      ctx.beginPath();
      ctx.arc(fx, fy, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ejected pellets (flat [x0, y0, owner0, ...]) drawn in the shooter's colour
    var pellets = curSnap.pellets;
    for (var pli = 0; pli < pellets.length - 2; pli += 3) {
      var px = pellets[pli];
      var py = pellets[pli + 1];
      if (px < left - pad || px > right + pad || py < top - pad || py > bottom + pad) continue;
      var owner = pellets[pli + 2] || 0;
      var pSeat = owner % PLAYER_COLORS.length;
      ctx.fillStyle = (dark && pSeat === 0) ? '#2d333d' : PLAYER_COLORS[pSeat];
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = (dark && pSeat === 0) ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = Math.max(1.2, 1.5 / camZoom);
      ctx.stroke();
    }

    // Eat pop rings (skipped under prefers-reduced-motion)
    if (!reduced() && eatPops.length > 0) {
      var nextPops = [];
      for (var pi = 0; pi < eatPops.length; pi++) {
        var pop = eatPops[pi];
        var pt = Math.max(0, (now - pop.start) / POP_MS);
        if (pt >= 1) continue;
        nextPops.push(pop);
        ctx.save();
        ctx.globalAlpha = (1 - pt) * 0.65;
        ctx.strokeStyle = pop.color;
        ctx.lineWidth = Math.max(2, 3 / camZoom);
        ctx.beginPath();
        ctx.arc(pop.x, pop.y, pop.r * (0.85 + 0.55 * pt), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      eatPops = nextPops;
    } else if (reduced()) {
      eatPops = [];
    }
  }

  function drawBubbles(now, dark) {
    var list = [];
    var myMinR = Infinity;
    var myMaxR = 0;
    var myShield = !!(me !== null && curSnap.players[me] && curSnap.players[me].shieldTicks > 0);
    for (var i = 0; i < curSnap.players.length; i++) {
      var cells = interpolatedCells(i, now);
      if (!cells.length) continue;
      var big = cells[0];
      for (var ci = 1; ci < cells.length; ci++) {
        if (cells[ci].r > big.r || (cells[ci].r === big.r && cells[ci].id < big.id)) {
          big = cells[ci];
        }
      }
      for (var j = 0; j < cells.length; j++) {
        var cell = cells[j];
        if (cell.r > 0) {
          if (i === me) {
            if (cell.r < myMinR) myMinR = cell.r;
            if (cell.r > myMaxR) myMaxR = cell.r;
          }
          list.push({ idx: i, c: cell, isBiggest: cell.id === big.id });
        }
      }
    }
    // Smaller cells drawn first so larger cells visibly engulf them.
    list.sort(function (a, b) { return a.c.r - b.c.r; });

    for (var k = 0; k < list.length; k++) {
      var idx = list[k].idx;
      var b = list[k].c;
      var isBiggest = list[k].isBiggest;
      var color = PLAYER_COLORS[idx % PLAYER_COLORS.length];
      var isSelf = idx === me;

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.beginPath();
      ctx.arc(b.x + 2, b.y + 4, b.r, 0, Math.PI * 2);
      ctx.fill();

      // Body
      ctx.fillStyle = (dark && idx % PLAYER_COLORS.length === 0) ? '#2d333d' : color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle top-left shine
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.28, b.y - b.r * 0.28, b.r * 0.36, 0, Math.PI * 2);
      ctx.fill();

      // Crisp border
      ctx.strokeStyle = isSelf ? '#fff5bf' : (dark && idx % PLAYER_COLORS.length === 0 ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.45)');
      ctx.lineWidth = Math.max(1.8, (isSelf ? 3.5 : 2) / camZoom);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();

      // Faint threat (red-ish) / edible (green-ish) outer ring in the same canvas pass
      if (!isSelf && myMaxR > 0 && !myShield && !(b.shieldTicks > 0)) {
        var rel = bubbleRelation(myMinR, myMaxR, b.r);
        if (rel) {
          ctx.strokeStyle = rel === 'threat'
            ? (dark ? 'rgba(248, 113, 113, 0.55)' : 'rgba(220, 38, 38, 0.45)')
            : (dark ? 'rgba(74, 222, 128, 0.52)' : 'rgba(22, 163, 74, 0.45)');
          ctx.lineWidth = Math.max(1.8, 2.6 / camZoom);
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r + Math.max(3, 5 / camZoom), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Spawn shield aura
      if (b.shieldTicks > 0) {
        var pulse = reduced() ? 0.65 : (0.45 + 0.35 * Math.sin(now * 0.015));
        ctx.save();
        ctx.strokeStyle = 'rgba(120, 210, 255, ' + pulse.toFixed(2) + ')';
        ctx.lineWidth = Math.max(2, 3.5 / camZoom);
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Name on biggest cell; mass on any cell big enough to read.
      var screenR = b.r * camZoom;
      var fontSize = Math.max(10, Math.min(20, screenR * 0.42)) / camZoom;
      if (isBiggest) {
        ctx.save();
        ctx.font = '800 ' + fontSize.toFixed(1) + 'px Nunito, system-ui, -apple-system, "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var name = playerName(idx);
        ctx.lineWidth = Math.max(2.5, fontSize * 0.24);
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeText(name, b.x, b.y - fontSize * 0.25);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(name, b.x, b.y - fontSize * 0.25);

        var subSize = fontSize * 0.78;
        ctx.font = '700 ' + subSize.toFixed(1) + 'px Nunito, system-ui, sans-serif';
        ctx.lineWidth = Math.max(2, subSize * 0.22);
        ctx.strokeText(String(Math.round(b.mass)), b.x, b.y + fontSize * 0.65);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fillText(String(Math.round(b.mass)), b.x, b.y + fontSize * 0.65);
        ctx.restore();
      } else if (screenR >= 14) {
        var cellSub = fontSize * 0.8;
        ctx.save();
        ctx.font = '700 ' + cellSub.toFixed(1) + 'px Nunito, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2, cellSub * 0.22);
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeText(String(Math.round(b.mass)), b.x, b.y);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fillText(String(Math.round(b.mass)), b.x, b.y);
        ctx.restore();
      }
    }
  }

  function drawHud(now, dark) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var panelBg = dark ? 'rgba(24,26,31,0.78)' : 'rgba(255,253,248,0.86)';
    var panelBorder = dark ? 'rgba(255,255,255,0.14)' : 'rgba(28,27,25,0.12)';
    var ink = dark ? '#f5f5f7' : '#1c1b19';
    var soft = dark ? '#a0a4ad' : '#5d5850';

    // Top-left Timer + My Stats
    var secsLeft = Math.max(0, Math.ceil((curSnap.timeLimitTicks - curSnap.tick) / 30));
    var mm = Math.floor(secsLeft / 60);
    var ss = String(secsLeft % 60).padStart(2, '0');
    var timerText = mm + ':' + ss;
    var urgent = secsLeft > 0 && secsLeft <= 15 && curSnap.winner === null;

    var leftMargin = isFullscreen() ? 66 : 12;
    var topMargin = 10;

    ctx.font = '800 15px Nunito, system-ui, -apple-system, "PingFang SC", sans-serif';
    var myP = me !== null ? curSnap.players[me] : null;
    // Two fonts in one line. What does not fit beside the leaderboard is left out, the eaten count first
    var STAT_FONT = '700 12px Nunito, system-ui, -apple-system, "PingFang SC", sans-serif';
    var timerW = ctx.measureText(timerText).width;
    var massText = myP ? '  ·  ' + tr('bg_mass', 'Mass') + ' ' + Math.round(myP.mass) : '';
    var eatsText = myP ? '  ·  ' + tr('bg_eats', 'Eats') + ' ' + myP.eats : '';
    var room = cssW - leftMargin - 160 - 24 - timerW;
    ctx.save();
    ctx.font = STAT_FONT;
    var statText = [massText + eatsText, massText, ''].filter(function (t) { return ctx.measureText(t).width <= room; })[0] || '';
    var pillW = Math.max(74, timerW + ctx.measureText(statText).width + 24);
    ctx.restore();

    ctx.fillStyle = panelBg;
    ctx.strokeStyle = panelBorder;
    ctx.lineWidth = 1;
    drawRoundedRect(leftMargin, topMargin, pillW, 32, 16);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = urgent ? '#e74c3c' : ink;
    ctx.fillText(timerText, leftMargin + 12, topMargin + 16);
    if (statText) {
      ctx.font = STAT_FONT;
      ctx.fillStyle = soft;
      ctx.fillText(statText, leftMargin + 12 + timerW, topMargin + 16);
    }

    // Mini leaderboard top-right
    var ranked = curSnap.players.map(function (p, i) {
      return { idx: i, mass: Math.round(p.mass), alive: p.alive };
    }).sort(function (a, b) {
      return b.mass - a.mass || a.idx - b.idx;
    });

    var shown = ranked.slice(0, 5);
    if (me !== null && !shown.some(function (r) { return r.idx === me; })) {
      for (var ri = 0; ri < ranked.length; ri++) {
        if (ranked[ri].idx === me) {
          shown.push(ranked[ri]);
          break;
        }
      }
    }

    var lbW = Math.min(168, Math.max(126, cssW * 0.34));
    var rowH = 19;
    var lbH = 24 + shown.length * rowH + 6;
    var lbX = cssW - lbW - 10;
    var lbY = topMargin;

    ctx.fillStyle = panelBg;
    ctx.strokeStyle = panelBorder;
    drawRoundedRect(lbX, lbY, lbW, lbH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 11px Nunito, system-ui, -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = soft;
    ctx.textAlign = 'left';
    ctx.fillText(tr('bg_leaderboard', 'Leaderboard'), lbX + 10, lbY + 13);

    for (var si = 0; si < shown.length; si++) {
      var item = shown[si];
      var ry = lbY + 24 + si * rowH + rowH * 0.5;
      var rankNum = ranked.findIndex(function (r) { return r.idx === item.idx; }) + 1;
      var isSelf = item.idx === me;

      if (isSelf) {
        ctx.fillStyle = dark ? 'rgba(200,164,92,0.22)' : 'rgba(200,164,92,0.18)';
        drawRoundedRect(lbX + 4, ry - rowH * 0.45, lbW - 8, rowH * 0.9, 6);
        ctx.fill();
      }

      ctx.fillStyle = PLAYER_COLORS[item.idx % PLAYER_COLORS.length];
      ctx.beginPath();
      ctx.arc(lbX + 13, ry, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = (isSelf ? '800' : '600') + ' 11px Nunito, system-ui, -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = item.alive ? ink : soft;
      var label = rankNum + '. ' + playerName(item.idx);
      var maxNameW = lbW - 62;
      while (label.length > 3 && ctx.measureText(label).width > maxNameW) {
        label = label.slice(0, -2) + '…';
      }
      ctx.textAlign = 'left';
      ctx.fillText(label, lbX + 22, ry);

      ctx.textAlign = 'right';
      ctx.font = '700 11px Nunito, system-ui, sans-serif';
      ctx.fillText(String(item.mass), lbX + lbW - 10, ry);
    }

    // Corner minimap (all player positions + current view rectangle, zero allocations)
    if (cssW >= 180 && cssH >= 150 && curSnap.w > 0 && curSnap.h > 0) {
      var mm = computeMinimapLayout(cssW, cssH, curSnap.w, curSnap.h, isTouchLike(), minimapBox);
      var mx = mm.x;
      var my = mm.y;
      var mw = mm.w;
      var mh = mm.h;
      var scaleX = mw / curSnap.w;
      var scaleY = mh / curSnap.h;

      ctx.fillStyle = panelBg;
      ctx.strokeStyle = panelBorder;
      ctx.lineWidth = 1;
      drawRoundedRect(mx, my, mw, mh, 8);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      drawRoundedRect(mx, my, mw, mh, 8);
      ctx.clip();

      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(28,27,25,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mx + mw * 0.5, my);
      ctx.lineTo(mx + mw * 0.5, my + mh);
      ctx.moveTo(mx, my + mh * 0.5);
      ctx.lineTo(mx + mw, my + mh * 0.5);
      ctx.stroke();

      var halfW = (cssW * 0.5) / camZoom;
      var halfH = (cssH * 0.5) / camZoom;
      var vx = mx + (camX - halfW) * scaleX;
      var vy = my + (camY - halfH) * scaleY;
      var vw = halfW * 2 * scaleX;
      var vh = halfH * 2 * scaleY;
      ctx.fillStyle = dark ? 'rgba(200,164,92,0.14)' : 'rgba(200,164,92,0.16)';
      ctx.fillRect(vx, vy, vw, vh);
      ctx.strokeStyle = dark ? 'rgba(245,210,120,0.65)' : 'rgba(166,124,46,0.75)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(vx, vy, vw, vh);

      var players = curSnap.players;
      for (var pi = 0; pi < players.length; pi++) {
        var pl = players[pi];
        if (!pl || !pl.alive || !pl.cells || !pl.cells.length) continue;
        var pCells = pl.cells;
        var sx = 0;
        var sy = 0;
        var sm = 0;
        for (var ci = 0; ci < pCells.length; ci++) {
          var c = pCells[ci];
          var m = c.mass || (c.r * c.r) || 1;
          sx += c.x * m;
          sy += c.y * m;
          sm += m;
        }
        if (!(sm > 0)) continue;
        var dotX = mx + (sx / sm) * scaleX;
        var dotY = my + (sy / sm) * scaleY;
        var isMe = pi === me;
        var dotR = isMe ? 3.4 : 2.4;
        ctx.fillStyle = (dark && pi % PLAYER_COLORS.length === 0) ? '#d6dce5' : PLAYER_COLORS[pi % PLAYER_COLORS.length];
        ctx.beginPath();
        ctx.arc(dotX, dotY, dotR, 0, Math.PI * 2);
        ctx.fill();
        if (isMe) {
          ctx.strokeStyle = '#fff5bf';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(dotX, dotY, dotR + 1.3, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Respawning banner if local player was eaten
    if (myP && !myP.alive && curSnap.winner === null) {
      var respSec = Math.max(0.1, myP.respawnTicks / 30).toFixed(1);
      var msg = tr('bg_respawning', 'Respawning in %ss…').replace('%s', respSec);
      ctx.font = '800 16px Nunito, system-ui, -apple-system, "PingFang SC", sans-serif';
      var mw = ctx.measureText(msg).width + 32;
      ctx.fillStyle = panelBg;
      ctx.strokeStyle = panelBorder;
      drawRoundedRect((cssW - mw) * 0.5, cssH * 0.5 - 20, mw, 40, 20);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.fillText(msg, cssW * 0.5, cssH * 0.5);
    }

    // Desktop help line on opening ticks (hidden on touch/compact layouts where joystick/buttons sit)
    if (me !== null && curSnap.tick < 150 && curSnap.winner === null && cssH > 260 && !isTouchLike()) {
      var hint = tr('bg_controls_hint', 'Drag / Arrows to move · Space split · W eject');
      ctx.font = '600 12px Nunito, system-ui, -apple-system, "PingFang SC", sans-serif';
      var hw = ctx.measureText(hint).width + 24;
      ctx.globalAlpha = curSnap.tick > 110 ? (150 - curSnap.tick) / 40 : 0.85;
      ctx.fillStyle = panelBg;
      drawRoundedRect((cssW - hw) * 0.5, cssH - 36, hw, 24, 12);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = soft;
      ctx.fillText(hint, cssW * 0.5, cssH - 24);
    }

    ctx.restore();
  }

  function draw(now) {
    if (!ctx || !cssW || !cssH) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!curSnap) return;

    updateCamera(now);

    var sx = 0;
    var sy = 0;
    if (!reduced() && now < shakeUntil) {
      var decay = (shakeUntil - now) / SHAKE_MS;
      sx = (Math.random() * 2 - 1) * shakeStrength * decay;
      sy = (Math.random() * 2 - 1) * shakeStrength * decay;
    }

    var dark = isDark();
    ctx.save();
    ctx.setTransform(
      dpr * camZoom,
      0,
      0,
      dpr * camZoom,
      dpr * (cssW * 0.5 - camX * camZoom + sx),
      dpr * (cssH * 0.5 - camY * camZoom + sy)
    );
    drawArena(now, dark);
    drawBubbles(now, dark);
    ctx.restore();

    drawHud(now, dark);
  }

  function frame(now) {
    rafId = null;
    if (!canvas || !document.body.contains(canvas)) return;
    if (!canvas.getClientRects().length) return; // hidden (back in the waiting room): the next state restarts it
    if (mouseDir.active) sendDir(false);
    draw(now);
    var activeEffects = !reduced() && (eatPops.length > 0 || now < shakeUntil);
    if ((curSnap && curSnap.winner === null) || activeEffects) {
      rafId = requestAnimationFrame(frame);
    }
  }

  function startLoop() {
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  function stopEjectRepeat() {
    if (ejectRepeatTimer) {
      clearInterval(ejectRepeatTimer);
      ejectRepeatTimer = null;
    }
  }

  function bindActionButton(btn, onTrigger, repeatMs) {
    var activePid = null;
    btn.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.pointerType === 'touch' && wrapEl) wrapEl.classList.add('show-touch');
      if (activePid !== null) return;
      activePid = e.pointerId;
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      btn.classList.add('is-pressed');
      onTrigger();
      if (repeatMs) {
        stopEjectRepeat();
        ejectRepeatTimer = setInterval(onTrigger, repeatMs);
      }
    });
    function release(e) {
      if (activePid === null || e.pointerId !== activePid) return;
      activePid = null;
      btn.classList.remove('is-pressed');
      if (repeatMs) stopEjectRepeat();
      try {
        if (btn.hasPointerCapture && btn.hasPointerCapture(e.pointerId)) {
          btn.releasePointerCapture(e.pointerId);
        }
      } catch (_) {}
    }
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  }

  function cleanupInputs() {
    if (joystick) {
      joystick.destroy();
      joystick = null;
    }
    stopEjectRepeat();
    if (joyHintTimer) {
      clearTimeout(joyHintTimer);
      joyHintTimer = null;
    }
    if (window._bgKeyDown) {
      window.removeEventListener('keydown', window._bgKeyDown);
      window._bgKeyDown = null;
    }
    if (window._bgKeyUp) {
      window.removeEventListener('keyup', window._bgKeyUp);
      window._bgKeyUp = null;
    }
    if (window._bgBlur) {
      window.removeEventListener('blur', window._bgBlur);
      window._bgBlur = null;
    }
    keysDown.clear();
    touchDir = { x: 0, y: 0, active: false };
    mouseDir = { active: false, clientX: 0, clientY: 0, pointerId: null };
    clearTimeout(sendTimer);
    sendTimer = null;
  }

  window._bgHelpers = {
    EAT_RATIO: EAT_RATIO,
    bubbleRelation: bubbleRelation,
    cameraShare: cameraShare,
    computeMinimapLayout: computeMinimapLayout,
  };

  window.gameRenderers = window.gameRenderers || new Map();
  // 泡泡吞吞结算：名次 | 玩家 | 当前体积 | 最高体积 | 吞噬数
  function resultTable(state, r) {
    var playersList = Array.isArray(state.players) ? state.players : [];
    var order = playersList.map(function(_, i) { return i; }).sort(function(a, b) {
      var pa = playersList[a] || {}, pb = playersList[b] || {};
      return (pb.mass || 0) - (pa.mass || 0) || (pb.best || 0) - (pa.best || 0) || (pb.eats || 0) - (pa.eats || 0) || a - b;
    });
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + r.t('bg_tbl_rank') + '</th><th class="pdk-name">' + r.t('bg_tbl_player') + '</th><th class="pdk-num">' + r.t('bg_tbl_mass') + '</th><th class="pdk-num">' + r.t('bg_tbl_best') + '</th><th class="pdk-num">' + r.t('bg_tbl_eats') + '</th></tr></thead><tbody>';
    order.forEach(function(i, rank) {
      var p = playersList[i] || {};
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '><td>' + (r.winners.indexOf(i) >= 0 ? '🏆' : rank + 1) + '</td>' + r.nameCell(i, r.winners.indexOf(i) >= 0) + '<td class="pdk-num pdk-total">' + Math.round(p.mass || 0) + '</td><td class="pdk-num">' + Math.round(p.best || 0) + '</td><td class="pdk-num">' + (p.eats || 0) + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  // Ties share the win; when everyone ties it is a draw
  function result(state, r) {
    if (Array.isArray(state.players)) return { outcome: r.outcome(state.players.length), html: r.tieLine('bg_result_tie', state.players.length) + resultTable(state, r) };
  }

  window.gameRenderers.set('bubblegulp', {
    result: result,
    init: function (container) {
      containerEl = container;
      installStyles();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      cleanupInputs();

      prevSnap = null;
      curSnap = null;
      curAt = 0;
      camInit = false;
      eatPops = [];
      shakeUntil = 0;
      cssW = 0;
      cssH = 0;
      lastSentDir = { x: 0, y: 0 };
      lastSentAt = 0;
      lastSplitAt = 0;
      lastEjectAt = 0;
      joyHintDone = false;

      var splitLbl = tr('bg_split', 'Split').replace(/"/g, '&quot;');
      var ejectLbl = tr('bg_eject', 'Eject').replace(/"/g, '&quot;');
      var joyLbl = tr('bg_joy_hint', 'Drag to move');

      container.innerHTML =
        '<div class="bg-wrap">' +
          '<canvas class="bg-canvas" aria-label="' + tr('bg_canvas_label', 'Bubble Gulp arena').replace(/"/g, '&quot;') + '"></canvas>' +
          '<div class="bg-joy-hint is-gone" aria-hidden="true">' +
            '<div class="bg-joy-hint-ring"><div class="bg-joy-hint-dot"></div></div>' +
            '<div class="bg-joy-hint-text">' + joyLbl + '</div>' +
          '</div>' +
          '<div class="bg-actions is-hidden" data-gn-no-joy="1">' +
            '<button type="button" class="bg-act-btn bg-btn-eject" data-gn-no-joy="1" aria-label="' + ejectLbl + '">' +
              '<svg viewBox="0 0 36 36" aria-hidden="true">' +
                '<circle cx="13" cy="21" r="7.5" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="2.2"/>' +
                '<circle cx="26.5" cy="11" r="3.4" fill="currentColor"/>' +
                '<path d="M20 15.5l3.2-2.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
              '</svg>' +
              '<span>' + ejectLbl + '</span>' +
            '</button>' +
            '<button type="button" class="bg-act-btn bg-btn-split" data-gn-no-joy="1" aria-label="' + splitLbl + '">' +
              '<svg viewBox="0 0 36 36" aria-hidden="true">' +
                '<circle cx="11.5" cy="18" r="6.5" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="2.2"/>' +
                '<circle cx="24.5" cy="18" r="6.5" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="2.2"/>' +
              '</svg>' +
              '<span>' + splitLbl + '</span>' +
            '</button>' +
          '</div>' +
        '</div>';

      wrapEl = container.querySelector('.bg-wrap');
      canvas = container.querySelector('.bg-canvas');
      ctx = canvas.getContext('2d');
      actionsEl = container.querySelector('.bg-actions');
      splitBtn = container.querySelector('.bg-btn-split');
      ejectBtn = container.querySelector('.bg-btn-eject');
      joyHintEl = container.querySelector('.bg-joy-hint');

      // Touch: floating virtual joystick restricted to the left side so right thumb owns action buttons
      if (window.GNJoystick && typeof window.GNJoystick.create === 'function') {
        joystick = window.GNJoystick.create(wrapEl, {
          mode: 'floating',
          region: 'left',
          deadZone: 0.15,
          touchOnly: true,
          onStart: function () {
            wrapEl.classList.add('show-touch');
            hideJoyHint();
          },
          onMove: function (dx, dy, strength) {
            touchDir = { x: dx * strength, y: dy * strength, active: strength > 0 };
            sendDir(false);
          },
          onEnd: function () {
            touchDir = { x: 0, y: 0, active: false };
            sendDir(true);
          },
        });
      }

      bindActionButton(splitBtn, sendSplit, 0);
      bindActionButton(ejectBtn, sendEject, 140);

      // Mouse: hold primary button to steer toward pointer (skip action buttons)
      wrapEl.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'touch') wrapEl.classList.add('show-touch');
        if (e.target && e.target.closest && e.target.closest('.bg-actions')) return;
        if (e.pointerType !== 'mouse' || e.button !== 0 || !canPlay()) return;
        mouseDir = { active: true, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId };
        try { wrapEl.setPointerCapture(e.pointerId); } catch (_) {}
        sendDir(true);
      });
      wrapEl.addEventListener('pointermove', function (e) {
        if (!mouseDir.active || e.pointerType !== 'mouse' || e.pointerId !== mouseDir.pointerId) return;
        mouseDir.clientX = e.clientX;
        mouseDir.clientY = e.clientY;
        sendDir(false);
      });
      function stopMouse(e) {
        if (!mouseDir.active || e.pointerId !== mouseDir.pointerId) return;
        mouseDir = { active: false, clientX: 0, clientY: 0, pointerId: null };
        sendDir(true);
      }
      wrapEl.addEventListener('pointerup', stopMouse);
      wrapEl.addEventListener('pointercancel', stopMouse);
      wrapEl.addEventListener('lostpointercapture', stopMouse);

      // Desktop keyboard: Arrow keys to steer, Space to split, W to eject
      window._bgKeyDown = function (e) {
        if (!containerEl || !document.body.contains(containerEl)) return;
        var tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          if (!e.repeat) sendSplit();
          return;
        }
        if (e.key === 'w' || e.key === 'W' || e.code === 'KeyW') {
          e.preventDefault();
          sendEject();
          return;
        }
        var dir = KEY_MAP[e.key];
        if (!dir) return;
        e.preventDefault();
        if (!keysDown.has(dir)) {
          keysDown.add(dir);
          sendDir(true);
        }
      };
      window._bgKeyUp = function (e) {
        var dir = KEY_MAP[e.key];
        if (!dir || !keysDown.has(dir)) return;
        keysDown.delete(dir);
        sendDir(true);
      };
      window._bgBlur = function () {
        stopEjectRepeat();
        if (keysDown.size > 0 || mouseDir.active) {
          keysDown.clear();
          mouseDir.active = false;
          sendDir(true);
        }
      };
      window.addEventListener('keydown', window._bgKeyDown);
      window.addEventListener('keyup', window._bgKeyUp);
      window.addEventListener('blur', window._bgBlur);

      if (window._bgResizeHandler) {
        window.removeEventListener('resize', window._bgResizeHandler);
        window.removeEventListener('gn:fullscreen', window._bgResizeHandler);
        window.removeEventListener('orientationchange', window._bgResizeHandler);
      }
      window._bgResizeHandler = function (e) {
        resize();
        if (e && (e.type === 'gn:fullscreen' || e.type === 'orientationchange')) {
          requestAnimationFrame(resize);
        }
      };
      window.addEventListener('resize', window._bgResizeHandler);
      window.addEventListener('gn:fullscreen', window._bgResizeHandler);
      window.addEventListener('orientationchange', window._bgResizeHandler);
    },

    render: function (state, _container, playerIndex) {
      if (!canvas || !state) return;
      var now = performance.now();
      var nPlayers = Array.isArray(state.players) ? state.players.length : 0;
      me = (typeof playerIndex === 'number' && playerIndex >= 0 && playerIndex < nPlayers) ? playerIndex : null;
      var snap = snapshot(state);
      var wasAlive = !!(curSnap && snap.tick >= curSnap.tick && curSnap.players[me] && curSnap.players[me].alive);

      if (!curSnap || snap.tick < curSnap.tick) {
        prevSnap = null;
        curSnap = snap;
        curAt = now;
        eatPops = [];
        camInit = false;
        joyHintDone = false;
      } else if (snap.tick !== curSnap.tick || snap.winner !== curSnap.winner) {
        for (var i = 0; i < snap.players.length; i++) {
          var oldP = curSnap.players[i];
          var newP = snap.players[i];
          if (!oldP || !newP) continue;
          if (newP.eats > oldP.eats) {
            if (!reduced() && newP.cells.length > 0) {
              var popCell = newP.cells[0];
              for (var ci = 1; ci < newP.cells.length; ci++) {
                if (newP.cells[ci].r > popCell.r) popCell = newP.cells[ci];
              }
              eatPops.push({ x: popCell.x, y: popCell.y, r: popCell.r, color: PLAYER_COLORS[i % PLAYER_COLORS.length], start: now });
            }
            if (i === me) {
              if (!reduced()) {
                shakeUntil = now + SHAKE_MS;
                shakeStrength = 5;
              }
              if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('pop');
              if (window.GNHaptics) { try { window.GNHaptics.play('card'); } catch (_) {} }
            }
          }
          if (oldP.alive && !newP.alive && i === me) {
            if (!reduced()) {
              shakeUntil = now + SHAKE_MS;
              shakeStrength = 8;
            }
            if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('lose');
            if (window.GNHaptics) { try { window.GNHaptics.play('lose'); } catch (_) {} }
          }
        }
        prevSnap = curSnap;
        curSnap = snap;
        curAt = now;
      }

      // The server forgets the direction when a player is eaten or a new game starts, so a key or
      // stick that is still held has to be sent again
      if (!wasAlive && canPlay()) {
        lastSentDir = { x: 0, y: 0 };
        sendDir(false);
      }

      syncActionButtons();
      maybeStartJoyHint();

      var curSideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
      if (!cssW || sideways !== curSideways || lastFs !== isFullscreen()) {
        resize();
      }
      startLoop();
    },
  });
})();
