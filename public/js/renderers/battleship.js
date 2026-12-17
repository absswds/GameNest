// Battleship renderer — responsive dual/single 10×10 grids, placing + shooting phases
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  function isDark() { return !!document.documentElement && document.documentElement.getAttribute('data-theme') === 'dark'; }
  var ROWS = 10, COLS = 10;
  var SHIP_SIZES = [5, 4, 3, 3, 2];
  var SHIP_ORDER = ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer'];
  var SHIP_LABELS = { carrier: '航母', battleship: '战列', cruiser: '巡洋', submarine: '潜艇', destroyer: '驱逐' };
  var SHIP_LABELS_EN = { carrier: 'Carrier', battleship: 'Battleship', cruiser: 'Cruiser', submarine: 'Submarine', destroyer: 'Destroyer' };
  var SHOT_ANIM_MS = 620;
  var SHOT_REDUCED_MS = 220;

  var canvas, ctx, W, H;
  var cs;
  var margin = 32;
  var boardGap = 40;

  var placeOrientation = 'h';
  var placePreview = null;
  var viewMode = 'both'; // 'single' (phone) | 'both'
  var prevMyBoard = null;
  var prevShotKey = null, hasRenderedShot = false;
  var lastMyBoardShot = null;
  var seaCache = {};

  var animState = {
    running: false,
    rafId: null,
    type: 'none',
    startTime: 0,
    shotR: -1, shotC: -1,
    shotResult: null,
    shotProgress: 0,
    shotBoard: 'enemy',
    reduced: false,
  };

  function getLang() {
    return (window.__ACTIVE_LANG === 'en') ? 'en' : 'zh';
  }

  function isSeat(pi) {
    return pi === 0 || pi === 1;
  }

  function seatName(idx) {
    if (window.getPlayerName) return window.getPlayerName(idx);
    var p = (window.gamePlayers || []).find(function (x) { return x && x.index === idx; });
    return (p && p.name) || ((getLang() === 'en' ? 'Player ' : '玩家 ') + (idx + 1));
  }

  function shipLabel(type) {
    var labels = getLang() === 'en' ? SHIP_LABELS_EN : SHIP_LABELS;
    return labels[type] || type;
  }

  // ---- Drawing helpers ----

  function rrectOn(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r);
    c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h);
    c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r);
    c.arcTo(x, y, x + r, y, r);
    c.closePath();
  }

  function rrect(x, y, w, h, r) {
    rrectOn(ctx, x, y, w, h, r);
  }

  function inferShipType(type, shipId, length) {
    if (type && SHIP_LABELS[type]) return type;
    if (shipId != null && SHIP_ORDER[shipId] && SHIP_SIZES[shipId] === length) return SHIP_ORDER[shipId];
    if (length === 5) return 'carrier';
    if (length === 4) return 'battleship';
    if (length === 2) return 'destroyer';
    return 'cruiser';
  }

  function getPlacingShipType(state, pi) {
    var idx = isSeat(pi) && state && state.placedCount ? state.placedCount[pi] : 0;
    return SHIP_ORDER[idx] || 'cruiser';
  }

  // Paint static sea background (gradient, gentle waves, optional enemy radar, fine grid) onto target 2d context
  function paintSeaBackground(c, ox, oy, cellSize, isEnemy) {
    var bw = cellSize * COLS, bh = cellSize * ROWS, pad = 4;
    c.save();
    rrectOn(c, ox - pad, oy - pad, bw + pad * 2, bh + pad * 2, 10);
    c.clip();

    var sea = c.createLinearGradient(ox, oy, ox + bw, oy + bh);
    if (isEnemy) {
      sea.addColorStop(0, '#102942');
      sea.addColorStop(0.55, '#0b1e33');
      sea.addColorStop(1, '#071424');
    } else {
      sea.addColorStop(0, '#1e6678');
      sea.addColorStop(0.55, '#154b5c');
      sea.addColorStop(1, '#0f3847');
    }
    c.fillStyle = sea;
    c.fillRect(ox - pad, oy - pad, bw + pad * 2, bh + pad * 2);

    // Subtle horizontal wave rows (low alpha so grid & markers remain crisp)
    c.strokeStyle = isEnemy ? 'rgba(130, 198, 248, 0.055)' : 'rgba(205, 248, 255, 0.08)';
    c.lineWidth = Math.max(1, cellSize * 0.042);
    var waveYs = [1.4, 3.4, 5.4, 7.4, 9.2];
    for (var wi = 0; wi < waveYs.length; wi++) {
      var wy = oy + waveYs[wi] * cellSize;
      var seg = bw / 5;
      var shift = (wi % 2) * (seg * 0.35);
      c.beginPath();
      c.moveTo(ox - pad, wy);
      for (var wx = -shift; wx < bw + seg; wx += seg) {
        var amp = cellSize * 0.12;
        c.quadraticCurveTo(ox + wx + seg * 0.25, wy - amp, ox + wx + seg * 0.5, wy);
        c.quadraticCurveTo(ox + wx + seg * 0.75, wy + amp, ox + wx + seg, wy);
      }
      c.stroke();
    }

    // Enemy waters: faint radar concentric arcs & crosshairs
    if (isEnemy) {
      var rcx = ox + bw / 2, rcy = oy + bh / 2;
      var radGlow = c.createRadialGradient(rcx, rcy, 0, rcx, rcy, bw * 0.52);
      radGlow.addColorStop(0, 'rgba(64, 210, 255, 0.055)');
      radGlow.addColorStop(1, 'rgba(64, 210, 255, 0)');
      c.fillStyle = radGlow;
      c.fillRect(ox, oy, bw, bh);

      c.strokeStyle = 'rgba(84, 214, 255, 0.075)';
      c.lineWidth = 1;
      var rings = [0.18, 0.34, 0.48];
      for (var ri = 0; ri < rings.length; ri++) {
        c.beginPath();
        c.arc(rcx, rcy, bw * rings[ri], 0, Math.PI * 2);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(ox, rcy); c.lineTo(ox + bw, rcy);
      c.moveTo(rcx, oy); c.lineTo(rcx, oy + bh);
      c.stroke();
    }

    // Fine grid lines
    c.strokeStyle = isEnemy ? 'rgba(165, 218, 255, 0.22)' : 'rgba(220, 248, 255, 0.24)';
    c.lineWidth = 0.75;
    for (var r = 1; r < ROWS; r++) {
      c.beginPath(); c.moveTo(ox, oy + r * cellSize); c.lineTo(ox + bw, oy + r * cellSize); c.stroke();
    }
    for (var col = 1; col < COLS; col++) {
      c.beginPath(); c.moveTo(ox + col * cellSize, oy); c.lineTo(ox + col * cellSize, oy + bh); c.stroke();
    }
    c.restore();

    // Subtle bezel stroke around sea border
    c.save();
    rrectOn(c, ox - pad + 0.5, oy - pad + 0.5, bw + pad * 2 - 1, bh + pad * 2 - 1, 10);
    c.strokeStyle = isEnemy ? 'rgba(92, 178, 232, 0.24)' : 'rgba(168, 238, 248, 0.24)';
    c.lineWidth = 1;
    c.stroke();
    c.restore();
  }

  function getSeaLayer(cellSize, isEnemy, dpr) {
    if (typeof ctx.drawImage !== 'function' || !document || typeof document.createElement !== 'function') return null;
    var key = (isEnemy ? 'e' : 'm') + ':' + cellSize + ':' + dpr;
    if (seaCache[key]) return seaCache[key];

    var keys = Object.keys(seaCache);
    if (keys.length >= 8) seaCache = {};

    var pad = 4;
    var lw = cellSize * COLS + pad * 2;
    var lh = cellSize * ROWS + pad * 2;
    var off = document.createElement('canvas');
    if (!off || typeof off.getContext !== 'function') return null;
    off.width = Math.round(lw * dpr);
    off.height = Math.round(lh * dpr);
    var oc = off.getContext('2d');
    if (!oc) return null;
    oc.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintSeaBackground(oc, pad, pad, cellSize, isEnemy);
    seaCache[key] = off;
    return off;
  }

  // Trace hull outline in local horizontal coords [0, L] × [0, s] (bow at left, stern at right)
  function traceShipHull(c, type, L, s) {
    var mX = s * 0.07, mY = s * 0.13;
    var x0 = mX, x1 = L - mX, w = x1 - x0;
    var cy = s / 2;
    var halfW = (s - mY * 2) / 2;
    c.beginPath();
    if (type === 'carrier') {
      // Flat bow & angled flight deck widening on port (bottom) side
      c.moveTo(x0 + w * 0.02, cy - halfW * 0.72);
      c.lineTo(x0 + w * 0.14, cy - halfW * 0.80);
      c.lineTo(x1 - w * 0.02, cy - halfW * 0.80);
      c.lineTo(x1, cy - halfW * 0.62);
      c.lineTo(x1, cy + halfW * 0.68);
      c.lineTo(x0 + w * 0.84, cy + halfW * 1.02);
      c.lineTo(x0 + w * 0.24, cy + halfW * 1.02);
      c.lineTo(x0 + w * 0.02, cy + halfW * 0.70);
      c.closePath();
    } else if (type === 'battleship') {
      c.moveTo(x0, cy);
      c.quadraticCurveTo(x0 + w * 0.14, cy - halfW * 0.76, x0 + w * 0.30, cy - halfW * 0.86);
      c.lineTo(x0 + w * 0.78, cy - halfW * 0.86);
      c.quadraticCurveTo(x1 - w * 0.05, cy - halfW * 0.72, x1, cy - halfW * 0.38);
      c.lineTo(x1, cy + halfW * 0.38);
      c.quadraticCurveTo(x1 - w * 0.05, cy + halfW * 0.72, x0 + w * 0.78, cy + halfW * 0.86);
      c.lineTo(x0 + w * 0.30, cy + halfW * 0.86);
      c.quadraticCurveTo(x0 + w * 0.14, cy + halfW * 0.76, x0, cy);
      c.closePath();
    } else if (type === 'cruiser') {
      var ch = halfW * 0.76;
      c.moveTo(x0, cy);
      c.quadraticCurveTo(x0 + w * 0.18, cy - ch * 0.85, x0 + w * 0.36, cy - ch);
      c.lineTo(x0 + w * 0.76, cy - ch * 0.94);
      c.quadraticCurveTo(x1 - w * 0.04, cy - ch * 0.65, x1, cy - ch * 0.32);
      c.lineTo(x1, cy + ch * 0.32);
      c.quadraticCurveTo(x1 - w * 0.04, cy + ch * 0.65, x0 + w * 0.76, cy + ch * 0.94);
      c.lineTo(x0 + w * 0.36, cy + ch);
      c.quadraticCurveTo(x0 + w * 0.18, cy + ch * 0.85, x0, cy);
      c.closePath();
    } else if (type === 'submarine') {
      var sh = halfW * 0.72;
      c.moveTo(x0, cy);
      c.bezierCurveTo(x0 + w * 0.02, cy - sh * 0.95, x0 + w * 0.22, cy - sh, x0 + w * 0.40, cy - sh);
      c.bezierCurveTo(x0 + w * 0.68, cy - sh * 0.95, x0 + w * 0.92, cy - sh * 0.45, x1, cy - sh * 0.18);
      c.lineTo(x1, cy + sh * 0.18);
      c.bezierCurveTo(x0 + w * 0.92, cy + sh * 0.45, x0 + w * 0.68, cy + sh * 0.95, x0 + w * 0.40, cy + sh);
      c.bezierCurveTo(x0 + w * 0.22, cy + sh, x0 + w * 0.02, cy + sh * 0.95, x0, cy);
      c.closePath();
    } else {
      // Destroyer: compact sharp V-bow & transom stern
      var dh = halfW * 0.74;
      c.moveTo(x0, cy);
      c.quadraticCurveTo(x0 + w * 0.20, cy - dh * 0.88, x0 + w * 0.42, cy - dh);
      c.lineTo(x0 + w * 0.88, cy - dh * 0.88);
      c.lineTo(x1, cy - dh * 0.56);
      c.lineTo(x1, cy + dh * 0.56);
      c.lineTo(x0 + w * 0.88, cy + dh * 0.88);
      c.lineTo(x0 + w * 0.42, cy + dh);
      c.quadraticCurveTo(x0 + w * 0.20, cy + dh * 0.88, x0, cy);
      c.closePath();
    }
  }

  function drawTurret(c, tx, ty, r, dir, twin, s, sunk) {
    c.fillStyle = sunk ? '#4b3b38' : '#a4b5c5';
    c.strokeStyle = sunk ? '#211817' : '#354554';
    c.lineWidth = Math.max(0.8, s * 0.035);
    c.beginPath();
    c.arc(tx, ty, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    var bl = s * 0.22 * dir;
    c.strokeStyle = sunk ? '#5c4642' : '#cfdbe6';
    c.lineWidth = Math.max(1, s * (twin ? 0.05 : 0.065));
    c.lineCap = 'round';
    if (twin) {
      var sep = s * 0.045;
      c.beginPath();
      c.moveTo(tx + dir * r * 0.4, ty - sep); c.lineTo(tx + bl, ty - sep);
      c.moveTo(tx + dir * r * 0.4, ty + sep); c.lineTo(tx + bl, ty + sep);
      c.stroke();
    } else {
      c.beginPath();
      c.moveTo(tx + dir * r * 0.4, ty); c.lineTo(tx + bl, ty);
      c.stroke();
    }
  }

  // Top-down ship renderer used by board, tray, drag ghost, placing preview, and sunk wrecks
  function drawShip(type, x, y, length, orientation, opts) {
    opts = opts || {};
    var s = opts.cellSize || cs;
    var L = length * s;
    var h = orientation !== 'v';
    var sunk = !!opts.sunk;
    var resolved = inferShipType(type, opts.shipId, length);

    window._bsDrawShipCount = (window._bsDrawShipCount || 0) + 1;
    if (opts.board === 'enemy') {
      window._bsEnemyDrawShipCount = (window._bsEnemyDrawShipCount || 0) + 1;
    }

    ctx.save();
    if (opts.clipRect) {
      var cr = opts.clipRect;
      ctx.beginPath();
      ctx.rect(cr.x, cr.y, cr.w, cr.h);
      ctx.clip();
    }

    var alpha = opts.alpha != null ? opts.alpha : (sunk ? 0.88 : 1);
    ctx.globalAlpha = ctx.globalAlpha * alpha;

    var cx = x + (h ? L : s) / 2;
    var cy = y + (h ? s : L) / 2;
    ctx.translate(cx, cy);
    if (!h) ctx.rotate(Math.PI / 2);
    if (sunk) ctx.rotate(0.075);
    ctx.translate(-L / 2, -s / 2);

    var mX = s * 0.07, mY = s * 0.13;
    var x0 = mX, x1 = L - mX, w = x1 - x0;
    var midY = s / 2;
    var halfW = (s - mY * 2) / 2;

    // Gentle wake / waterline halo on board
    if (!opts.isTray && !opts.isPreview && !sunk) {
      ctx.save();
      ctx.strokeStyle = 'rgba(170, 236, 255, 0.18)';
      ctx.lineWidth = Math.max(1.2, s * 0.07);
      traceShipHull(ctx, resolved, L, s);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(205, 245, 255, 0.22)';
      ctx.lineWidth = Math.max(1, s * 0.045);
      ctx.beginPath();
      ctx.moveTo(x1 - w * 0.06, midY - halfW * 0.35);
      ctx.lineTo(L + s * 0.06, midY - halfW * 0.72);
      ctx.moveTo(x1 - w * 0.06, midY + halfW * 0.35);
      ctx.lineTo(L + s * 0.06, midY + halfW * 0.72);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle drop shadow
    if (!opts.isPreview) {
      ctx.save();
      ctx.translate(s * 0.045, s * 0.075);
      traceShipHull(ctx, resolved, L, s);
      ctx.fillStyle = 'rgba(3, 12, 22, 0.38)';
      ctx.fill();
      ctx.restore();
    }

    // Main hull fill & edge stroke
    var hullColors = {
      carrier:    sunk ? ['#2c2524', '#8d4c3b'] : ['#4e5d6c', '#8899a8'],
      battleship: sunk ? ['#362c2a', '#96513e'] : ['#6f8091', '#a6b8c9'],
      cruiser:    sunk ? ['#382f2d', '#96513e'] : ['#7a8d9e', '#b2c4d4'],
      submarine:  sunk ? ['#1f1b1c', '#7a4235'] : ['#293644', '#566b80'],
      destroyer:  sunk ? ['#3b312f', '#96513e'] : ['#8698a8', '#b9cad8'],
    };
    var pal = hullColors[resolved] || hullColors.cruiser;
    traceShipHull(ctx, resolved, L, s);
    ctx.fillStyle = pal[0];
    ctx.fill();
    ctx.strokeStyle = (opts.isPreview && opts.valid === false) ? '#ef5350' : pal[1];
    ctx.lineWidth = Math.max(1, s * (sunk ? 0.055 : 0.04));
    ctx.stroke();

    // Superstructure & type-specific top-down details
    if (resolved === 'carrier') {
      // Angled dashed landing strip + edge markings + starboard island
      ctx.save();
      if (ctx.setLineDash) ctx.setLineDash([s * 0.16, s * 0.11]);
      ctx.strokeStyle = sunk ? 'rgba(220, 190, 160, 0.35)' : 'rgba(246, 241, 220, 0.85)';
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(x1 - w * 0.08, midY + halfW * 0.34);
      ctx.lineTo(x0 + w * 0.16, midY - halfW * 0.44);
      ctx.stroke();
      if (ctx.setLineDash) ctx.setLineDash([]);

      // Bow catapult stripe
      ctx.strokeStyle = sunk ? 'rgba(200, 150, 100, 0.35)' : 'rgba(255, 209, 102, 0.75)';
      ctx.lineWidth = Math.max(0.8, s * 0.035);
      ctx.beginPath();
      ctx.moveTo(x0 + w * 0.06, midY + halfW * 0.18);
      ctx.lineTo(x0 + w * 0.32, midY + halfW * 0.18);
      ctx.stroke();

      // Starboard island superstructure
      var ix = x0 + w * 0.50, iy = midY - halfW * 0.70, iw = w * 0.18, ih = halfW * 0.44;
      rrectOn(ctx, ix, iy, iw, ih, s * 0.04);
      ctx.fillStyle = sunk ? '#463835' : '#8fa0b0';
      ctx.fill();
      ctx.strokeStyle = sunk ? '#231a18' : '#303f4d';
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      ctx.stroke();
      ctx.fillStyle = sunk ? '#6e524a' : '#d0dde8';
      ctx.beginPath();
      ctx.arc(ix + iw * 0.5, iy + ih * 0.45, Math.max(1, s * 0.05), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (resolved === 'battleship') {
      // Inner armored deck + midships bridge + 3 twin turrets
      rrectOn(ctx, x0 + w * 0.18, midY - halfW * 0.52, w * 0.68, halfW * 1.04, s * 0.08);
      ctx.fillStyle = sunk ? '#2b2321' : '#536474';
      ctx.fill();

      // Bridge superstructure
      rrectOn(ctx, x0 + w * 0.45, midY - halfW * 0.46, w * 0.21, halfW * 0.92, s * 0.05);
      ctx.fillStyle = sunk ? '#4a3b38' : '#8ea0b2';
      ctx.fill();
      rrectOn(ctx, x0 + w * 0.50, midY - halfW * 0.28, w * 0.11, halfW * 0.56, s * 0.04);
      ctx.fillStyle = sunk ? '#5c4a45' : '#bccad6';
      ctx.fill();

      drawTurret(ctx, x0 + w * 0.21, midY, s * 0.135, -1, true, s, sunk);
      drawTurret(ctx, x0 + w * 0.35, midY, s * 0.135, -1, true, s, sunk);
      drawTurret(ctx, x0 + w * 0.78, midY, s * 0.135, 1, true, s, sunk);
    } else if (resolved === 'cruiser') {
      // Inner deck + compact bridge + smokestack + 2 turrets
      rrectOn(ctx, x0 + w * 0.20, midY - halfW * 0.42, w * 0.62, halfW * 0.84, s * 0.06);
      ctx.fillStyle = sunk ? '#2d2422' : '#5d6f80';
      ctx.fill();

      // Bridge
      rrectOn(ctx, x0 + w * 0.37, midY - halfW * 0.36, w * 0.12, halfW * 0.72, s * 0.04);
      ctx.fillStyle = sunk ? '#4a3c39' : '#9eb0c0';
      ctx.fill();

      // Smokestack / funnel
      rrectOn(ctx, x0 + w * 0.53, midY - halfW * 0.24, w * 0.11, halfW * 0.48, s * 0.06);
      ctx.fillStyle = sunk ? '#1c1514' : '#2a3540';
      ctx.fill();
      ctx.strokeStyle = sunk ? '#6d4c45' : '#b2c2d0';
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      ctx.stroke();

      drawTurret(ctx, x0 + w * 0.23, midY, s * 0.11, -1, false, s, sunk);
      drawTurret(ctx, x0 + w * 0.77, midY, s * 0.11, 1, false, s, sunk);
    } else if (resolved === 'submarine') {
      // Dorsal spine highlight + conning tower + stern tail fins
      ctx.strokeStyle = sunk ? 'rgba(140, 100, 90, 0.28)' : 'rgba(145, 185, 220, 0.36)';
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(x0 + w * 0.10, midY);
      ctx.lineTo(x0 + w * 0.86, midY);
      ctx.stroke();

      // Stern hydroplanes / tail fins
      ctx.fillStyle = sunk ? '#332826' : '#405366';
      ctx.strokeStyle = sunk ? '#6e4238' : '#6f879e';
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      var fx = x0 + w * 0.85, fw = w * 0.09;
      ctx.fillRect(fx, midY - halfW * 0.82, fw, halfW * 1.64);
      ctx.strokeRect(fx, midY - halfW * 0.82, fw, halfW * 1.64);

      // Conning tower (sail)
      rrectOn(ctx, x0 + w * 0.33, midY - halfW * 0.30, w * 0.20, halfW * 0.60, s * 0.08);
      ctx.fillStyle = sunk ? '#3a2d2b' : '#3d5164';
      ctx.fill();
      ctx.strokeStyle = sunk ? '#75483d' : '#7b94ab';
      ctx.stroke();
      ctx.fillStyle = sunk ? '#6e5048' : '#b5cfe3';
      ctx.beginPath();
      ctx.arc(x0 + w * 0.40, midY, Math.max(1, s * 0.045), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Destroyer: 1 forward turret + compact bridge/funnel + stern marking
      rrectOn(ctx, x0 + w * 0.48, midY - halfW * 0.38, w * 0.24, halfW * 0.76, s * 0.05);
      ctx.fillStyle = sunk ? '#4a3c39' : '#a1b2c2';
      ctx.fill();

      ctx.fillStyle = sunk ? '#1f1817' : '#313f4d';
      ctx.beginPath();
      ctx.arc(x0 + w * 0.64, midY, Math.max(1.2, s * 0.065), 0, Math.PI * 2);
      ctx.fill();

      drawTurret(ctx, x0 + w * 0.29, midY, s * 0.115, -1, false, s, sunk);
    }

    // Invalid preview tint
    if (opts.isPreview && opts.valid === false) {
      traceShipHull(ctx, resolved, L, s);
      ctx.fillStyle = 'rgba(229, 57, 53, 0.32)';
      ctx.fill();
    }

    // Sunk wreck smoke & fire along the deck
    if (sunk) {
      var burnCount = Math.max(2, Math.min(4, length));
      for (var bi = 0; bi < burnCount; bi++) {
        var bx = x0 + w * ((bi + 0.65) / (burnCount + 0.3));
        var by = midY + ((bi % 2 === 0) ? -s * 0.04 : s * 0.05);
        // Smoke puff
        ctx.fillStyle = 'rgba(30, 32, 38, 0.62)';
        ctx.beginPath();
        ctx.arc(bx + s * 0.04, by - s * 0.07, s * 0.14, 0, Math.PI * 2);
        ctx.fill();
        // Flame tongue
        ctx.fillStyle = '#ff5722';
        ctx.beginPath();
        ctx.moveTo(bx - s * 0.08, by + s * 0.05);
        ctx.quadraticCurveTo(bx - s * 0.02, by - s * 0.16, bx + s * 0.02, by - s * 0.18);
        ctx.quadraticCurveTo(bx + s * 0.07, by - s * 0.06, bx + s * 0.08, by + s * 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffca28';
        ctx.beginPath();
        ctx.arc(bx, by, s * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawGrid(ox, oy, label, boardData, isEnemy, state, pi) {
    var bw = cs * COLS, bh = cs * ROWS;
    var dpr = window.devicePixelRatio || 1;
    var layer = getSeaLayer(cs, isEnemy, dpr);
    if (layer) {
      ctx.drawImage(layer, ox - 4, oy - 4, bw + 8, bh + 8);
    } else {
      paintSeaBackground(ctx, ox, oy, cs, isEnemy);
    }

    ctx.fillStyle = '#8a99a6';
    ctx.font = '600 11px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var c2 = 0; c2 < COLS; c2++) ctx.fillText(String.fromCharCode(65 + c2), ox + c2 * cs + cs / 2, oy - 14);
    for (var r2 = 0; r2 < ROWS; r2++) ctx.fillText(String(r2 + 1), ox - 14, oy + r2 * cs + cs / 2);

    ctx.fillStyle = isDark() ? '#f1f1f3' : '#1c1b19';
    ctx.font = '800 14px "Nunito", "LXGW WenKai", sans-serif';
    ctx.fillText(label, ox + bw / 2, oy - 30);

    if (!boardData) return;

    function shipAt(rr, cc) {
      var cl = boardData[rr] && boardData[rr][cc];
      return !!(cl && (cl.hasShip || cl.shot === 'sunk'));
    }

    // Pass 1: collect visible ships (own ships on myBoard, or sunk ships revealed by playerView)
    var shipsById = {};
    var shipList = [];
    var visited = [];
    for (var vr = 0; vr < ROWS; vr++) visited[vr] = [];

    for (var r3 = 0; r3 < ROWS; r3++) {
      for (var c3 = 0; c3 < COLS; c3++) {
        var cell = boardData[r3] && boardData[r3][c3];
        if (!cell || !shipAt(r3, c3)) continue;
        // Safety guard: on enemy board only draw sunk ships already revealed by playerView
        if (isEnemy && cell.shot !== 'sunk') continue;

        if (cell.shipId != null) {
          var key = String(cell.shipId);
          var entry = shipsById[key];
          if (!entry) {
            entry = { r0: r3, c0: c3, r1: r3, c1: c3, shipId: cell.shipId, type: cell.shipType || null, sunk: cell.shot === 'sunk' };
            shipsById[key] = entry;
            shipList.push(entry);
          } else {
            entry.r0 = Math.min(entry.r0, r3);
            entry.c0 = Math.min(entry.c0, c3);
            entry.r1 = Math.max(entry.r1, r3);
            entry.c1 = Math.max(entry.c1, c3);
            if (!entry.type && cell.shipType) entry.type = cell.shipType;
            if (cell.shot !== 'sunk') entry.sunk = false;
          }
        } else if (!visited[r3][c3]) {
          // Synthetic board fallback without shipId
          var rr = r3, cc = c3;
          while (cc + 1 < COLS && shipAt(r3, cc + 1) && (!isEnemy || boardData[r3][cc + 1].shot === 'sunk') && boardData[r3][cc + 1].shipId == null) cc++;
          if (cc === c3) {
            while (rr + 1 < ROWS && shipAt(rr + 1, c3) && (!isEnemy || boardData[rr + 1][c3].shot === 'sunk') && boardData[rr + 1][c3].shipId == null) rr++;
          }
          var allSunk = true;
          var foundType = cell.shipType || null;
          for (var yr = r3; yr <= rr; yr++) {
            for (var xc = c3; xc <= cc; xc++) {
              visited[yr][xc] = true;
              var sc = boardData[yr][xc];
              if (sc.shot !== 'sunk') allSunk = false;
              if (!foundType && sc.shipType) foundType = sc.shipType;
            }
          }
          shipList.push({ r0: r3, c0: c3, r1: rr, c1: cc, shipId: null, type: foundType, sunk: allSunk });
        }
      }
    }

    for (var si = 0; si < shipList.length; si++) {
      var sh = shipList[si];
      var orient = sh.r1 > sh.r0 ? 'v' : 'h';
      var len = orient === 'v' ? (sh.r1 - sh.r0 + 1) : (sh.c1 - sh.c0 + 1);
      drawShip(sh.type, ox + sh.c0 * cs, oy + sh.r0 * cs, len, orient, {
        cellSize: cs,
        sunk: sh.sunk,
        shipId: sh.shipId,
        board: isEnemy ? 'enemy' : 'my',
      });
    }

    // Pass 2: shot markers on top
    var animTargetBoard = isEnemy ? 'enemy' : 'my';
    var hidingAnimMarker = animState.running && animState.type === 'shot' &&
      animState.shotBoard === animTargetBoard && (animState.reduced || animState.shotProgress < 0.34);
    for (var r4 = 0; r4 < ROWS; r4++) {
      for (var c4 = 0; c4 < COLS; c4++) {
        var cl = boardData[r4] && boardData[r4][c4];
        if (!cl) continue;
        if (hidingAnimMarker && r4 === animState.shotR && c4 === animState.shotC) continue;
        var x = ox + c4 * cs, y = oy + r4 * cs;
        if (cl.shot === 'hit' || cl.shot === 'sunk') drawHit(x, y, cl.shot === 'sunk');
        else if (cl.shot === 'miss') drawMiss(x, y);
      }
    }

    // Pass 3: thin gold frame around the last shot on this board (if state carries it)
    var lastCell = getLastShotForBoard(state, pi, isEnemy);
    if (lastCell) {
      drawLastShotMarker(ox, oy, lastCell.r, lastCell.c);
    }
  }

  function getLastShotForBoard(state, pi, isEnemy) {
    if (!state) return null;
    var lsr = state.lastShotResult;
    var seated = isSeat(pi);
    if (isEnemy) {
      if (lsr && lsr.r >= 0 && lsr.c >= 0 && (seated ? lsr.player === pi : lsr.player === 0)) {
        return { r: lsr.r, c: lsr.c };
      }
      if (seated && state.myShots && state.myShots.length > 0) {
        var mine = state.myShots[state.myShots.length - 1];
        if (mine && mine.r >= 0 && mine.c >= 0) return { r: mine.r, c: mine.c };
      }
      return null;
    }
    if (lsr && lsr.r >= 0 && lsr.c >= 0 && (seated ? lsr.player === 1 - pi : lsr.player === 1)) {
      return { r: lsr.r, c: lsr.c };
    }
    if (seated && lastMyBoardShot && lastMyBoardShot.r >= 0 && lastMyBoardShot.c >= 0) {
      return lastMyBoardShot;
    }
    return null;
  }

  function drawLastShotMarker(ox, oy, r, c) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
    var x = ox + c * cs, y = oy + r * cs;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 213, 79, 0.92)';
    ctx.lineWidth = Math.max(1.4, cs * 0.055);
    rrect(x + 1.5, y + 1.5, cs - 3, cs - 3, Math.max(2, cs * 0.1));
    ctx.stroke();
    ctx.restore();
  }

  function drawHit(x, y, sunk) {
    var cx = x + cs / 2, cy = y + cs / 2;
    ctx.save();
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cs * 0.45);
    g.addColorStop(0, sunk ? 'rgba(255, 95, 35, 0.45)' : 'rgba(255, 110, 40, 0.62)');
    g.addColorStop(1, 'rgba(200, 45, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, cs, cs);

    // Jagged scorched crater (distinct non-circular silhouette at small sizes)
    var pts = 8;
    ctx.beginPath();
    for (var i = 0; i < pts * 2; i++) {
      var ang = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
      var rad = cs * ((i % 2 === 0) ? (sunk ? 0.25 : 0.29) : (sunk ? 0.16 : 0.19));
      var px = cx + Math.cos(ang) * rad;
      var py = cy + cs * 0.04 + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#1b110f';
    ctx.fill();
    ctx.strokeStyle = '#633120';
    ctx.lineWidth = Math.max(0.8, cs * 0.035);
    ctx.stroke();

    // Static orange-red flame path (no emoji)
    var sc = sunk ? 0.78 : 1.0;
    ctx.beginPath();
    ctx.moveTo(cx - cs * 0.16 * sc, cy + cs * 0.12 * sc);
    ctx.quadraticCurveTo(cx - cs * 0.20 * sc, cy - cs * 0.06 * sc, cx - cs * 0.08 * sc, cy - cs * 0.16 * sc);
    ctx.quadraticCurveTo(cx - cs * 0.04 * sc, cy - cs * 0.04 * sc, cx, cy - cs * 0.30 * sc);
    ctx.quadraticCurveTo(cx + cs * 0.07 * sc, cy - cs * 0.10 * sc, cx + cs * 0.11 * sc, cy - cs * 0.16 * sc);
    ctx.quadraticCurveTo(cx + cs * 0.21 * sc, cy - cs * 0.02 * sc, cx + cs * 0.15 * sc, cy + cs * 0.12 * sc);
    ctx.quadraticCurveTo(cx, cy + cs * 0.19 * sc, cx - cs * 0.16 * sc, cy + cs * 0.12 * sc);
    ctx.closePath();
    ctx.fillStyle = sunk ? '#d84315' : '#ff4d1c';
    ctx.fill();

    // Bright yellow-amber inner flame core
    ctx.beginPath();
    ctx.moveTo(cx - cs * 0.08 * sc, cy + cs * 0.08 * sc);
    ctx.quadraticCurveTo(cx - cs * 0.07 * sc, cy - cs * 0.05 * sc, cx, cy - cs * 0.16 * sc);
    ctx.quadraticCurveTo(cx + cs * 0.08 * sc, cy - cs * 0.04 * sc, cx + cs * 0.08 * sc, cy + cs * 0.08 * sc);
    ctx.closePath();
    ctx.fillStyle = sunk ? '#ff9800' : '#ffcf33';
    ctx.fill();
    ctx.restore();
  }

  function drawMiss(x, y) {
    var cx = x + cs / 2, cy = y + cs / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = Math.max(1, cs * 0.048);
    ctx.beginPath(); ctx.arc(cx, cy, cs * 0.30, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(1, cs * 0.052);
    ctx.beginPath(); ctx.arc(cx, cy, cs * 0.17, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, cs * 0.065), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawPlacingPreview(ox, oy, r, c, orientation, size, valid, shipType) {
    if (r == null || c == null) return;
    for (var i = 0; i < size; i++) {
      var cr = orientation === 'v' ? r + i : r;
      var cc = orientation === 'h' ? c + i : c;
      if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) continue;
      var x = ox + cc * cs;
      var y = oy + cr * cs;
      ctx.fillStyle = valid ? 'rgba(76,175,80,0.35)' : 'rgba(244,67,54,0.35)';
      ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
      ctx.strokeStyle = valid ? '#2e7d32' : '#c62828';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
    }
    drawShip(shipType, ox + c * cs, oy + r * cs, size, orientation, {
      cellSize: cs,
      alpha: valid ? 0.85 : 0.55,
      isPreview: true,
      valid: valid,
      clipRect: { x: ox, y: oy, w: cs * COLS, h: cs * ROWS },
    });
  }

  // ---- Layout ----
  // One place computes every rect, so drawing and hit-testing always agree.
  var lay = null;
  var drag = null;          // {x, y, moved} while dragging the next ship from the tray
  var suppressClickUntil = 0;

  // Phone held sideways: both seas side by side, sized by the height that is left
  function heldSideways() {
    return window.innerHeight < 540 && window.innerWidth > window.innerHeight;
  }

  function computeLayout(state, pi) {
    var side = heldSideways();
    var single = !side && viewMode !== 'both';
    var c = single ? Math.floor((W - margin * 2) / COLS) : Math.floor((W - margin * 2 - boardGap) / COLS / 2);
    var oy = side ? 68 : margin + 44;
    if (side) c = Math.min(c, Math.floor((window.innerHeight - canvas.getBoundingClientRect().top - (window.scrollY || 0) - oy - 26) / ROWS));
    c = Math.max(side ? 16 : 18, Math.min(c, 38));
    cs = c;
    var boardW = c * COLS, boardH = c * ROWS;
    var placing = state.phase === 'placing';
    var L = { single: single, cs: c, oy: oy, boardW: boardW, boardH: boardH, compact: single && !placing };
    L.myOx = single ? (W - boardW) / 2 : (side ? Math.max(margin, Math.round((W - boardW * 2 - boardGap) / 2)) : margin);
    L.enemyOx = single ? L.myOx : L.myOx + boardW + boardGap;
    var y = oy + boardH + 8;
    var size = isSeat(pi) ? SHIP_SIZES[state.placedCount[pi]] : 0;
    if (placing && size && side) {
      // The tray takes the place of the enemy sea, which is still empty while placing
      L.hideEnemy = true;
      var ex = L.enemyOx + boardW / 2, ty = oy + Math.round(boardH / 2) - c;
      L.tray = { x: ex - size * c / 2, y: ty, w: size * c, h: c, size: size };
      L.btn = { x: ex - 48, y: ty + c + 24, w: 96, h: 36 };
    } else if (placing && size) {
      var cx = L.myOx + boardW / 2;
      L.btn = { x: cx - 40, y: y, w: 80, h: 28 };
      L.tray = { x: cx - size * c / 2, y: y + 58, w: size * c, h: c, size: size };
      y = L.tray.y + c + 16;
    } else if (L.compact) {
      // Phone, shooting: enemy board on top, a mini copy of my fleet below
      L.miniCs = Math.max(12, Math.floor(c * 0.55));
      L.miniOx = Math.round((W - L.miniCs * COLS) / 2);
      L.miniOy = y + 38;
      y = L.miniOy + L.miniCs * ROWS + 14;
    }
    L.totalH = y + 8;
    return L;
  }

  function inRect(p, r) { return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }

  function drawControlButton() {
    if (!lay.btn) return;
    var isZh = getLang() === 'zh';
    var label = isZh ? ('⟳ ' + (placeOrientation === 'h' ? '横放' : '竖放')) : ('⟳ ' + (placeOrientation === 'h' ? 'Horiz' : 'Vert'));
    var b = lay.btn;
    ctx.fillStyle = '#c8a45c';
    rrect(b.x, b.y, b.w, b.h, 14);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
  }

  function drawTray(state, pi) {
    var t = lay.tray;
    if (!t || drag) return;
    var sea = ctx.createLinearGradient(t.x - 8, t.y - 6, t.x + t.w + 8, t.y + t.h + 6);
    sea.addColorStop(0, '#1e6678');
    sea.addColorStop(1, '#124050');
    ctx.fillStyle = sea;
    rrect(t.x - 8, t.y - 6, t.w + 16, t.h + 12, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(168, 238, 248, 0.24)';
    ctx.lineWidth = 1;
    ctx.stroke();
    drawShip(getPlacingShipType(state, pi), t.x, t.y, t.size, 'h', { cellSize: cs, isTray: true });
    ctx.fillStyle = '#6b7a86';
    ctx.font = '600 11px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(getLang() === 'en' ? 'Drag onto your board · tap to rotate' : '拖到棋盘上 · 轻点旋转', t.x + t.w / 2, t.y - 10);
  }

  // Board cell the dragged ship would start at (pointer holds the ship's middle)
  function anchorFor(p) {
    var size = lay.tray ? lay.tray.size : 0;
    var col = Math.floor((p.x - lay.myOx) / cs), row = Math.floor((p.y - lay.oy) / cs);
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return null;
    var half = Math.floor((size - 1) / 2);
    return placeOrientation === 'h' ? { r: row, c: col - half } : { r: row - half, c: col };
  }

  function ensureHeight(need) {
    need = Math.ceil(need);
    if (Math.abs(need - H) < 2) return;
    var dpr = window.devicePixelRatio || 1;
    H = need;
    canvas.height = H * dpr;
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---- Animation ----
  function startAnimLoop() {
    if (animState.running) return;
    animState.running = true;
    animState.startTime = performance.now();
    animTick();
  }

  function stopAnimLoop() {
    animState.running = false;
    animState.type = 'none';
    if (animState.rafId) {
      cancelAnimationFrame(animState.rafId);
      animState.rafId = null;
    }
  }

  function animTick(now) {
    if (!animState.running) return;
    now = now || performance.now();
    var elapsed = now - animState.startTime;

    if (animState.type === 'shot') {
      var dur = animState.reduced ? SHOT_REDUCED_MS : SHOT_ANIM_MS;
      var t = Math.min(elapsed / dur, 1.0);
      // The shell hangs in the air until the server has said hit or miss (3 s at most, then give up)
      if (!animState.shotResult && t > 0.3) {
        t = elapsed > 3000 ? 1 : 0.3;
        if (t < 1) animState.waited = elapsed;
      } else if (animState.waited) {
        animState.startTime = now - 0.3 * dur;
        animState.waited = 0;
        t = 0.3;
      }
      animState.shotProgress = t;
      if (t >= 1.0) {
        animState.shotProgress = 1.0;
        animState.type = 'none';
        animState.running = false;
      }
    }

    drawFrame(now);

    if (animState.running) {
      animState.rafId = requestAnimationFrame(animTick);
    } else {
      animState.rafId = null;
    }
  }

  function drawShotAnimation(ox, oy) {
    if (animState.type !== 'shot') return;
    var r = animState.shotR;
    var c = animState.shotC;
    if (r < 0 || c < 0) return;
    var x = ox + c * cs + cs / 2;
    var y = oy + r * cs + cs / 2;
    var progress = Math.min(1, Math.max(0, animState.shotProgress));
    var isHit = animState.shotResult === 'hit' || animState.shotResult === 'sunk';

    if (animState.reduced) {
      if (!animState.shotResult) return;
      ctx.save();
      ctx.globalAlpha = progress;
      if (isHit) {
        drawHit(ox + c * cs, oy + r * cs, animState.shotResult === 'sunk');
      } else {
        drawMiss(ox + c * cs, oy + r * cs);
      }
      ctx.restore();
      return;
    }

    ctx.save();
    if (progress < 0.32) {
      // Phase 1: incoming shell falling onto target cell
      var t1 = progress / 0.32;
      var ease = t1 * t1;
      var startY = y - cs * 1.45;
      var sy = startY + (y - startY) * ease;

      // Target shadow shrinking on water
      ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.34 * t1) + ')';
      ctx.beginPath();
      ctx.arc(x, y, cs * (0.30 - 0.18 * ease), 0, Math.PI * 2);
      ctx.fill();

      // Shell tracer streak
      ctx.strokeStyle = 'rgba(255, 215, 130, 0.72)';
      ctx.lineWidth = Math.max(1.5, cs * 0.08);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, sy - cs * 0.36);
      ctx.lineTo(x, sy);
      ctx.stroke();

      // Shell body
      ctx.fillStyle = '#eceff1';
      ctx.beginPath();
      ctx.arc(x, sy, Math.max(2, cs * 0.11), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    var u = (progress - 0.32) / 0.68;
    if (!isHit) {
      // Miss: rising water column + expanding ripple rings
      var plumeH = cs * 0.95 * Math.sin(Math.min(1, u * 1.15) * Math.PI);
      var plumeAlpha = (1 - u) * 0.85;
      if (plumeH > 1) {
        ctx.fillStyle = 'rgba(225, 248, 255, ' + plumeAlpha + ')';
        ctx.beginPath();
        ctx.moveTo(x - cs * 0.13, y);
        ctx.quadraticCurveTo(x - cs * 0.06, y - plumeH * 0.6, x, y - plumeH);
        ctx.quadraticCurveTo(x + cs * 0.06, y - plumeH * 0.6, x + cs * 0.13, y);
        ctx.closePath();
        ctx.fill();

        // Droplets arcing out
        for (var di = 0; di < 4; di++) {
          var side = (di < 2 ? -1 : 1) * (di % 2 === 0 ? 0.28 : 0.45);
          var dx = x + cs * side * u;
          var dy = y - cs * (0.55 - 0.12 * (di % 2)) * Math.sin(u * Math.PI);
          ctx.fillStyle = 'rgba(240, 252, 255, ' + (0.85 * (1 - u)) + ')';
          ctx.beginPath();
          ctx.arc(dx, dy, Math.max(1.2, cs * 0.055 * (1 - u * 0.5)), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Expanding ripple circles
      ctx.strokeStyle = 'rgba(235, 250, 255, ' + (0.82 * (1 - u)) + ')';
      ctx.lineWidth = Math.max(1.2, cs * 0.055);
      ctx.beginPath();
      ctx.arc(x, y, cs * (0.10 + 0.56 * u), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(170, 230, 255, ' + (0.65 * (1 - u)) + ')';
      ctx.lineWidth = Math.max(1, cs * 0.04);
      ctx.beginPath();
      ctx.arc(x, y, cs * (0.04 + 0.36 * u), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Hit / Sunk: bright flash + flying debris shards
      var scale = animState.shotResult === 'sunk' ? 1.18 : 1.0;
      var flashR = cs * (u < 0.25 ? (0.22 + 0.52 * (u / 0.25)) : (0.74 - 0.22 * ((u - 0.25) / 0.75))) * scale;
      var flashAlpha = Math.max(0, 1 - u * 1.15);
      if (flashAlpha > 0) {
        var fg = ctx.createRadialGradient(x, y, 0, x, y, flashR);
        fg.addColorStop(0, 'rgba(255, 250, 225, ' + flashAlpha + ')');
        fg.addColorStop(0.45, 'rgba(255, 130, 35, ' + (flashAlpha * 0.85) + ')');
        fg.addColorStop(1, 'rgba(210, 45, 20, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(x, y, flashR, 0, Math.PI * 2);
        ctx.fill();
      }

      for (var i = 0; i < 7; i++) {
        var angle = (i / 7) * Math.PI * 2 + 0.4;
        var dist = cs * (0.48 + (i % 3) * 0.14) * scale * u;
        var sx = x + Math.cos(angle) * dist;
        var sy2 = y + Math.sin(angle) * dist - cs * 0.34 * Math.sin(u * Math.PI);
        var shardAlpha = Math.max(0, 0.92 * (1 - u));
        ctx.fillStyle = (i % 2 === 0)
          ? 'rgba(255, 167, 38, ' + shardAlpha + ')'
          : 'rgba(55, 40, 36, ' + shardAlpha + ')';
        ctx.save();
        ctx.translate(sx, sy2);
        ctx.rotate(angle + u * 4);
        var sw = Math.max(2, cs * 0.11 * (1 - u * 0.5));
        ctx.fillRect(-sw / 2, -sw * 0.35, sw, sw * 0.7);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // ---- Main draw ----
  function drawFrame(now) {
    var state = window._bsState;
    var pi = window._bsPI;
    if (!state || pi === undefined) return;

    lay = computeLayout(state, pi);
    ensureHeight(lay.totalH);
    // Placing needs raw pointer events; otherwise let the page scroll through the canvas
    canvas.style.touchAction = stillPlacing(state, pi) ? 'none' : 'pan-y';
    var dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    var oy = lay.oy;
    var seated = isSeat(pi);
    var myLabel = seated ? (getLang() === 'en' ? 'My Fleet' : '我的舰队') : seatName(0);
    var enemyLabel = seated ? (getLang() === 'en' ? 'Enemy Waters' : '敌方海域') : seatName(1);

    if (lay.compact) {
      drawGrid(lay.enemyOx, oy, enemyLabel, state.enemyBoard, true, state, pi);
      if (animState.type === 'shot' && animState.shotBoard === 'enemy') drawShotAnimation(lay.enemyOx, oy);
      var full = cs;
      cs = lay.miniCs;
      drawGrid(lay.miniOx, lay.miniOy, myLabel, state.myBoard, false, state, pi);
      if (animState.type === 'shot' && animState.shotBoard === 'my') drawShotAnimation(lay.miniOx, lay.miniOy);
      cs = full;
    } else {
      drawGrid(lay.myOx, oy, myLabel, state.myBoard, false, state, pi);
      if (!lay.single && !lay.hideEnemy) drawGrid(lay.enemyOx, oy, enemyLabel, state.enemyBoard, true, state, pi);
      if (animState.type === 'shot') drawShotAnimation(animState.shotBoard === 'enemy' ? lay.enemyOx : lay.myOx, oy);
    }

    // Placing: preview on the board, tray with the next ship, drag ghost off-board
    if (stillPlacing(state, pi)) {
      var size = isSeat(pi) ? SHIP_SIZES[state.placedCount[pi]] : 0;
      var nextShipType = getPlacingShipType(state, pi);
      if (placePreview) {
        drawPlacingPreview(lay.myOx, oy, placePreview.r, placePreview.c, placeOrientation, size,
          canPlacePreview(state, placePreview.r, placePreview.c, placeOrientation), nextShipType);
      } else if (drag && drag.moved) {
        var half = Math.floor((size - 1) / 2) * cs + cs / 2;
        drawShip(nextShipType, drag.x - (placeOrientation === 'h' ? half : cs / 2), drag.y - (placeOrientation === 'v' ? half : cs / 2), size, placeOrientation, {
          cellSize: cs,
          alpha: 0.85,
          isPreview: true,
        });
      }
      drawTray(state, pi);
    }

    drawControlButton();

    // Phase indicator
    ctx.fillStyle = isDark() ? '#b9c3cc' : '#37474f';
    ctx.font = 'bold 13px "Nunito", sans-serif';
    ctx.textAlign = 'center';

    if (state.phase === 'placing') {
      var txt;
      if (!seated) {
        txt = getLang() === 'en' ? 'Players are placing ships...' : '双方正在布阵...';
      } else {
        var isMyTurn = stillPlacing(state, pi);
        var placing = getLang() === 'en' ? 'Place your ' : '放置 ';
        var shipType = shipLabel(getPlacingShipType(state, pi));
        var sizeStr = ' (' + String(SHIP_SIZES[state.placedCount[pi]] || '') + ')';
        txt = isMyTurn
          ? placing + shipType + sizeStr + (getLang() === 'en' ? ' — drag it or tap a cell' : '：拖到棋盘或点格子')
          : (getLang() === 'en' ? 'Waiting for opponent to place...' : '等待对手放置...');
      }
      ctx.fillText(txt, W / 2, 16);
    } else if (state.phase === 'shooting') {
      var txt2;
      if (!seated) {
        var shooter = seatName(state.currentPlayer);
        txt2 = getLang() === 'en' ? (shooter + ' is firing...') : ('轮到 ' + shooter + ' 开火');
      } else {
        var isMyTurn2 = state.currentPlayer === pi;
        txt2 = isMyTurn2
          ? (getLang() === 'en' ? 'Your turn — click enemy grid to fire!' : '轮到你 — 点击敌方海域开火！')
          : (getLang() === 'en' ? 'Waiting for opponent to fire...' : '等待对手开火...');
      }
      ctx.fillText(txt2, W / 2, 16);
    } else if (state.phase === 'over') {
      var txt3, won;
      if (!seated) {
        won = true;
        var winnerName = seatName(state.winner);
        txt3 = getLang() === 'en' ? (winnerName + ' wins!') : (winnerName + ' 获胜！');
      } else {
        won = state.winner === pi;
        txt3 = won
          ? (getLang() === 'en' ? 'Victory!' : '胜利！')
          : (getLang() === 'en' ? 'Defeat' : '败北');
      }
      ctx.fillStyle = won ? '#2e7d32' : '#c62828';
      ctx.font = 'bold 16px "Nunito", sans-serif';
      ctx.fillText(txt3, W / 2, 16);
    }
  }

  // Both players place their fleets at the same time, so it is "my turn" until my fleet is done
  function stillPlacing(state, pi) {
    return isSeat(pi) && state.phase === 'placing' && state.placedCount[pi] < SHIP_SIZES.length;
  }

  function canPlacePreview(state, r, c, orientation) {
    var size = SHIP_SIZES[state.placedCount[window._bsPI]];
    if (!size) return false;
    var myBoard = state.myBoard;
    for (var i = 0; i < size; i++) {
      var cr = orientation === 'v' ? r + i : r;
      var cc = orientation === 'h' ? c + i : c;
      if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) return false;
      if (myBoard[cr] && myBoard[cr][cc] && myBoard[cr][cc].hasShip) return false;
    }
    return true;
  }

  function getCellFromEvent(e, ox, oy) {
    var rect = canvas.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var mx = (e.clientX - rect.left);
    var my = (e.clientY - rect.top);
    var c = Math.floor((mx - ox) / cs);
    var r = Math.floor((my - oy) / cs);
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS) return { r: r, c: c };
    return null;
  }

  // ---- Renderer registration ----
  window.gameRenderers.set('battleship', {
    init: function (container) {
      canvas = document.createElement('canvas');
      canvas.style.touchAction = 'none';
      if (canvas.setAttribute) {
        var _bsInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('battleship') : null;
        var _bsLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
        var _bsCat = window.__LANG && window.__LANG[_bsLang] && window.__LANG[_bsLang].catalog && window.__LANG[_bsLang].catalog.battleship;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (_bsInfo && _bsInfo.name) || (_bsCat && _bsCat.name) || (_bsLang === 'en' ? 'Battleship' : '战舰'));
      }
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');
      prevMyBoard = null;
      prevShotKey = null;
      hasRenderedShot = false;
      lastMyBoardShot = null;
      seaCache = {};

      function resize() {
        var dpr = window.devicePixelRatio || 1;
        // Size from the board slot, not the window (the panel has padding on phones)
        var slot = document.querySelector ? document.querySelector('.board-wrap') : null;
        W = Math.min((slot && slot.clientWidth) || window.innerWidth, 900);
        H = H || 560;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        viewMode = W < 560 ? 'single' : 'both';
        drawFrame(null);
      }
      resize();
      if (window._bsResize) window.removeEventListener('resize', window._bsResize);
      window._bsResize = resize;
      window.addEventListener('resize', resize);

      function pt(e) {
        var rect = canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
      }
      function myPlacing() {
        var st = window._bsState;
        return !!st && stillPlacing(st, window._bsPI);
      }
      function rotate() {
        placeOrientation = placeOrientation === 'h' ? 'v' : 'h';
        placePreview = null;
        drawFrame(null);
      }
      function place(cell) {
        var st = window._bsState;
        if (!cell || !canPlacePreview(st, cell.r, cell.c, placeOrientation)) return;
        window.makeGameMove({ r: cell.r, c: cell.c, orientation: placeOrientation, size: SHIP_SIZES[st.placedCount[window._bsPI]] });
        placePreview = null;
      }

      canvas.addEventListener('pointerdown', function (e) {
        if (!lay || !myPlacing()) return;
        var p = pt(e);
        if (inRect(p, lay.tray)) {
          drag = { x: p.x, y: p.y, sx: p.x, sy: p.y, moved: false };
          try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
          e.preventDefault();
        }
      });

      canvas.addEventListener('pointermove', function (e) {
        if (!lay || !myPlacing()) return;
        var p = pt(e);
        if (drag) {
          drag.x = p.x; drag.y = p.y;
          if (Math.abs(p.x - drag.sx) + Math.abs(p.y - drag.sy) > 6) drag.moved = true;
          placePreview = drag.moved ? anchorFor(p) : null;
          drawFrame(null);
          return;
        }
        if (e.pointerType !== 'mouse') return;
        // Desktop hover preview
        var cell = getCellFromEvent(e, lay.myOx, lay.oy);
        placePreview = cell ? { r: cell.r, c: cell.c } : null;
        drawFrame(null);
      });

      canvas.addEventListener('pointerup', function () {
        if (!drag) return;
        var d = drag;
        drag = null;
        suppressClickUntil = Date.now() + 400;
        if (!d.moved) rotate();
        else place(placePreview);
        placePreview = null;
        drawFrame(null);
      });
      canvas.addEventListener('pointercancel', function () { drag = null; placePreview = null; drawFrame(null); });
      canvas.addEventListener('pointerleave', function (e) {
        if (!drag && e.pointerType === 'mouse' && placePreview) { placePreview = null; drawFrame(null); }
      });

      canvas.addEventListener('click', function (e) {
        var state = window._bsState;
        var pi = window._bsPI;
        if (!state || !isSeat(pi) || !lay) return;
        if (Date.now() < suppressClickUntil) return;
        var p = pt(e);

        if (myPlacing()) {
          if (inRect(p, lay.btn)) { rotate(); return; }
          place(getCellFromEvent(e, lay.myOx, lay.oy));
          drawFrame(null);
        } else if (state.phase === 'shooting' && state.currentPlayer === pi) {
          var cell2 = getCellFromEvent(e, lay.enemyOx, lay.oy);
          if (!cell2) return;
          if (state.enemyBoard[cell2.r] && state.enemyBoard[cell2.r][cell2.c] &&
              state.enemyBoard[cell2.r][cell2.c].shot) {
            if (window.showToast) window.showToast(_t('toast_already_shot'));
            return;
          }

          stopAnimLoop();
          animState.type = 'shot';
          animState.shotR = cell2.r;
          animState.shotC = cell2.c;
          animState.shotResult = null; // filled in by render() when the answer arrives
          animState.shotProgress = 0;
          animState.shotBoard = 'enemy';
          animState.reduced = !!(window.Motion && window.Motion.reduced());
          startAnimLoop();
          window.makeGameMove({ r: cell2.r, c: cell2.c });
        } else if (state.phase === 'shooting') {
          if (window.showToast) window.showToast(_t('uno_opponent_turn'));
        }
      });

      canvas.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        if (myPlacing()) rotate();
      });
    },

    render: function (state, container, playerIndex, winner) {
      window._bsState = state;
      window._bsPI = playerIndex;

      if (!canvas || !state) return;

      var lsr = state.lastShotResult;
      var sKey = lsr ? (lsr.player + ':' + lsr.r + ':' + lsr.c + ':' + lsr.result) : '';
      if (state.phase === 'placing') {
        hasRenderedShot = true;
        prevShotKey = '';
        lastMyBoardShot = null;
        if (animState.running) stopAnimLoop();
      } else if (!hasRenderedShot) {
        hasRenderedShot = true;
        prevShotKey = sKey;
      } else if (sKey && sKey !== prevShotKey) {
        prevShotKey = sKey;
        if (isSeat(playerIndex) && lsr.result === 'sunk' && window.Motion && window.Motion.announce) {
          if (lsr.player === playerIndex) {
            var oppIdx = 1 - playerIndex;
            var oppObj = (window.gamePlayers || [])[oppIdx];
            var oppName = oppObj ? oppObj.name : (window.getPlayerName ? window.getPlayerName(oppIdx) : window._t('ch_waiting'));
            window.Motion.announce(window._tf('bs_ann_sank', oppName), { icon: '💥', tone: 'gain' });
          } else {
            window.Motion.announce(window._t('bs_ann_sunk_yours'), { icon: '💥', tone: 'loss' });
          }
        }
      }

      if (lsr && isSeat(playerIndex) && lsr.player === 1 - playerIndex && lsr.r >= 0 && lsr.c >= 0) {
        lastMyBoardShot = { r: lsr.r, c: lsr.c };
      }

      // Sync optimistic outgoing shot result once server state returns
      if (animState.running && animState.type === 'shot' && animState.shotBoard === 'enemy' && state.enemyBoard) {
        var targetCell = state.enemyBoard[animState.shotR] && state.enemyBoard[animState.shotR][animState.shotC];
        if (targetCell && targetCell.shot) {
          animState.shotResult = targetCell.shot;
        }
      }

      // Opponent just fired at my fleet -> play the splash/explosion on my board too
      var incoming = null;
      if (prevMyBoard && state.myBoard) {
        for (var r = 0; r < ROWS && !incoming; r++) {
          for (var c = 0; c < COLS; c++) {
            var now = state.myBoard[r][c].shot;
            if (now && !prevMyBoard[r][c]) { incoming = { r: r, c: c, shot: now }; break; }
          }
        }
      }
      prevMyBoard = state.myBoard ? state.myBoard.map(function (row) { return row.map(function (cl) { return cl.shot; }); }) : null;
      if (incoming) {
        if (isSeat(playerIndex)) lastMyBoardShot = { r: incoming.r, c: incoming.c };
        stopAnimLoop();
        animState.type = 'shot';
        animState.shotR = incoming.r;
        animState.shotC = incoming.c;
        animState.shotResult = incoming.shot;
        animState.shotProgress = 0;
        animState.shotBoard = 'my';
        animState.reduced = !!(window.Motion && window.Motion.reduced());
        startAnimLoop();
        return;
      }
      if (animState.running) return;
      drawFrame(null);
    },
  });
})();
