// Air hockey renderer. Canvas only: render() (called on every ~33 ms broadcast) just stores the
// snapshot; a requestAnimationFrame loop draws, interpolating the puck and the opponent between the
// last two snapshots. Your own mallet is drawn where your finger is (client prediction) and the
// position goes to the server as {type:'pos', x, y}, at most ~30 times a second.
(function () {
  var W = 600, L = 1000, HALF = 500, PR = 26, MR = 40, GOAL_W = 190;
  var GOAL_X0 = (W - GOAL_W) / 2, GOAL_X1 = (W + GOAL_W) / 2;
  var RIM = 34;               // rail thickness drawn around the playing surface (table units)
  var TICK_MS = 33;           // server tick, for interpolation
  var SEND_MS = 25;           // min gap between pos moves (the server takes 50 messages a second)
  var MALLET_MAX_STEP = 140;  // max mallet travel per tick (matches server)
  var MAX_PUCK_SPEED = 38, MALLET_BOUNCE = 0.85; // as on the server
  var GHOST_WAIT_MS = 160;    // the server missed the hit after this long
  var GHOST_EASE_MS = 70;     // how softly a predicted puck returns to the server's
  var TOUCH_OFFSET_PX = 48;   // lift touch paddle above finger toward opponent
  var GOAL_FX_MS = 1100;      // goal flash + message
  var FOUL_FX_MS = 1900;      // the puck changed sides: there is more to read
  var ITEM_FX_MS = 1350;      // brief pickup/shield banner
  var HOLD_WARN_MS = 5000;    // the ring round the puck counts this long before the time is up
  var WIDE_GOAL_W_DEF = 300;
  var BIG_MALLET_R_DEF = 64;
  var ITEM_R_DEF = 28;
  var EFFECT_TICKS_DEF = 303;
  var ITEM_TTL_TICKS_DEF = 303;
  var ITEM_COLORS = { multiball: '#f57c00', big: '#8e24aa', wide: '#00897b', shield: '#1e88e5' };
  var ITEM_BG = { multiball: '#fff3e0', big: '#f3e5f5', wide: '#e0f2f1', shield: '#e3f2fd' };
  var POP_MS = 260;
  var SPARK_MS = 320;         // sparks and the ring of one hit
  var SHAKE_MS = 160;         // table shake after a hard hit
  var COLORS = ['#ef5350', '#42a5f5'];
  var COLORS_DARK = ['#b71c1c', '#1565c0'];

  var canvas, ctx, containerEl;
  var rafId = null;
  var cssW = 0, cssH = 0, dpr = 1, sideways = false;
  var M = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };   // table units -> canvas CSS pixels
  var prevSnap = null, curSnap = null, curAt = 0;
  var me = null;              // my seat (0/1) or null for spectators
  var drag = null;            // { id, x, y } my finger in table units
  var hasDragged = false;
  var ghosts = {};            // puck id -> { x, y, vx, vy, vx0, vy0, start }: hit here, not yet by the server
  var lastMallet = null;      // { x, y, vx, vy, at } my mallet as last drawn
  var lastSentAt = 0, sendTimer = null, pendingPos = null;
  var goalFx = null;          // { start, scorer }
  var foulFx = null;          // { start, by } the puck stayed too long in this seat's half
  var itemFx = null;          // { start, type, by, key } brief power-puck/shield banner
  var trails = {};            // puck id -> [{ x, y }]
  var hits = [];              // sparks on screen: { start, x, y, strength, color, bits }
  var shake = null;           // { start, size } in CSS pixels
  var puckAngles = {};        // puck id -> current angle (radians)
  var prevPuckAngles = {};    // puck id -> previous angle (radians)
  var idleCb = null, idleTimer = null;
  var layoutKey = '';

  function tr(key, fallback) {
    if (typeof window._t === 'function') {
      var v = window._t(key);
      if (v && v !== key) return v;
    }
    return fallback || key;
  }

  var reduced = window.reducedMotion;

  function installStyles() {
    window.injectStylesOnce('ah-styles',
      '.ah-wrap{display:flex;justify-content:center;align-items:center;width:100%;}' +
      '.ah-canvas{display:block;touch-action:none;user-select:none;-webkit-user-select:none;' +
      '-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:grab;}' +
      '.ah-canvas.ah-dragging{cursor:grabbing;}');
  }

  // ---------------------------------------------------------------- geometry
  function clampToHalf(seat, x, y, r) {
    var rad = r > 0 ? r : MR;
    var cx = Math.min(W - rad, Math.max(rad, x));
    var lo = seat === 0 ? HALF + rad : rad;
    var hi = seat === 0 ? L - rad : HALF - rad;
    return { x: cx, y: Math.min(hi, Math.max(lo, y)) };
  }

  function malletRadius(snap, seat) {
    if (snap && snap.itemsOn && snap.effects && snap.effects[seat] && snap.effects[seat].big > 0) {
      return snap.bigMalletR || BIG_MALLET_R_DEF;
    }
    return MR;
  }

  function goalBounds(snap, conceded) {
    if (snap && snap.itemsOn && snap.effects && snap.effects[1 - conceded] && snap.effects[1 - conceded].wide > 0) {
      var ww = snap.wideGoalW || WIDE_GOAL_W_DEF;
      return { x0: (W - ww) / 2, x1: (W + ww) / 2, w: ww, wide: true };
    }
    return { x0: GOAL_X0, x1: GOAL_X1, w: GOAL_W, wide: false };
  }

  function toScreen(x, y) {
    return { x: M.a * x + M.c * y + M.e, y: M.b * x + M.d * y + M.f };
  }

  function toTableWith(sx, sy, mat) {
    var m = mat || M;
    var det = m.a * m.d - m.b * m.c;
    if (!det) return { x: W / 2, y: L / 2 };
    var px = sx - m.e, py = sy - m.f;
    return { x: (m.d * px - m.c * py) / det, y: (-m.b * px + m.a * py) / det };
  }

  function toTable(sx, sy) {
    return toTableWith(sx, sy, M);
  }

  function applyTouchOffset(sx, sy, isTouch, isSideways, offsetPx) {
    if (!isTouch) return { x: sx, y: sy };
    var off = offsetPx == null ? TOUCH_OFFSET_PX : offsetPx;
    return isSideways ? { x: sx + off, y: sy } : { x: sx, y: sy - off };
  }

  function pointerToClampedTable(sx, sy, seat, isTouch, isSideways, offsetPx, mat, rad) {
    var pt = applyTouchOffset(sx, sy, isTouch, isSideways, offsetPx);
    var t = toTableWith(pt.x, pt.y, mat);
    return clampToHalf(seat, t.x, t.y, rad);
  }

  function stepPaddlePreview(cur, target, maxStep) {
    if (!cur) return { x: target.x, y: target.y };
    var dx = target.x - cur.x;
    var dy = target.y - cur.y;
    var dist = Math.hypot(dx, dy);
    if (dist <= maxStep || dist === 0 || !(maxStep > 0)) {
      return { x: target.x, y: target.y };
    }
    var s = maxStep / dist;
    return { x: cur.x + dx * s, y: cur.y + dy * s };
  }

  // Your own goal is always at the bottom (portrait) or on the left (phone held sideways).
  function computeMatrix(s) {
    var o = RIM * s;
    var flip = me === 1;
    if (!sideways) {
      M = flip ? { a: -s, b: 0, c: 0, d: -s, e: o + s * W, f: o + s * L } : { a: s, b: 0, c: 0, d: s, e: o, f: o };
    } else {
      M = flip ? { a: 0, b: -s, c: s, d: 0, e: o, f: o + s * W } : { a: 0, b: s, c: -s, d: 0, e: o + s * L, f: o };
    }
  }

  function resize() {
    if (!canvas || !containerEl || !document.body.contains(containerEl)) return;
    var nextSideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var fitEl = (nextSideways && containerEl.closest && containerEl.closest('.board-wrap')) || containerEl;
    var fit = window.boardFit ? window.boardFit(fitEl) : { w: window.innerWidth - 24, h: window.innerHeight - 200 };
    var extW = (nextSideways ? L : W) + RIM * 2;
    var extH = (nextSideways ? W : L) + RIM * 2;
    var s = Math.max(0.18, Math.min(fit.w / extW, fit.h / extH));
    var nextCssW = Math.round(extW * s);
    var nextCssH = Math.round(extH * s);
    var nextDpr = window.devicePixelRatio || 1;
    var nextW = Math.round(nextCssW * nextDpr);
    var nextH = Math.round(nextCssH * nextDpr);
    var nextKey = nextSideways + '|' + me;
    if (cssW && canvas.width === nextW && canvas.height === nextH &&
        cssW === nextCssW && cssH === nextCssH && dpr === nextDpr && layoutKey === nextKey) {
      return;
    }
    sideways = nextSideways;
    cssW = nextCssW;
    cssH = nextCssH;
    dpr = nextDpr;
    canvas.width = nextW;   // clears the canvas: redraw right below
    canvas.height = nextH;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    computeMatrix(s);
    layoutKey = nextKey;
    draw(performance.now());
  }

  // ---------------------------------------------------------------- snapshots
  function copyPuck(p, idx) {
    return {
      id: p && p.id != null ? p.id : idx,
      x: p ? p.x : W / 2,
      y: p ? p.y : HALF,
      vx: p && p.vx ? p.vx : 0,
      vy: p && p.vy ? p.vy : 0,
      spin: p && p.spin ? p.spin : 0,
    };
  }

  function snapshot(state) {
    var tbl = state.table || {};
    var rawPucks = Array.isArray(state.pucks) && state.pucks.length
      ? state.pucks
      : [state.puck || { x: W / 2, y: HALF }];
    var pucks = rawPucks.map(copyPuck);
    var ms = state.mallets || [];
    var m = [0, 1].map(function (i) { return ms[i] ? { x: ms[i].x, y: ms[i].y } : { x: W / 2, y: i ? 120 : L - 120 }; });
    var sc = state.scores || [0, 0];
    var eff = state.effects || [];
    var effects = [0, 1].map(function (i) {
      var e = eff[i];
      return { big: e && e.big ? e.big : 0, wide: e && e.wide ? e.wide : 0, shield: !!(e && e.shield) };
    });
    var item = state.item ? {
      id: state.item.id,
      type: state.item.type,
      x: state.item.x,
      y: state.item.y,
      r: state.item.r || tbl.itemR || ITEM_R_DEF,
      ttl: state.item.ttl || 0,
      maxTtl: state.item.maxTtl || tbl.itemTtlTicks || ITEM_TTL_TICKS_DEF,
    } : null;
    return {
      tick: state.tick || 0,
      puck: pucks[0],
      pucks: pucks,
      m: m,
      scores: [sc[0] || 0, sc[1] || 0],
      pause: state.pause || 0,
      target: state.target || 7,
      winner: state.winner == null ? null : state.winner,
      lastGoal: state.lastGoal || null,
      hold: state.hold || 0,
      holdSeat: state.holdSeat == null ? null : state.holdSeat,
      holdTicks: tbl.holdTicks || 0,
      lastFoul: state.lastFoul || null,
      itemsOn: !!state.itemsOn,
      item: item,
      effects: effects,
      lastItem: state.lastItem || null,
      lastShieldBlock: state.lastShieldBlock || null,
      wideGoalW: tbl.wideGoalW || WIDE_GOAL_W_DEF,
      bigMalletR: tbl.bigMalletR || BIG_MALLET_R_DEF,
      effectTicks: tbl.effectTicks || EFFECT_TICKS_DEF,
    };
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  // ---------------------------------------------------------------- input
  function pointerTable(event, isTouch) {
    var rect = canvas.getBoundingClientRect();
    var myR = me !== null && curSnap ? malletRadius(curSnap, me) : MR;
    return pointerToClampedTable(
      event.clientX - rect.left,
      event.clientY - rect.top,
      me,
      isTouch,
      sideways,
      TOUCH_OFFSET_PX,
      M,
      myR
    );
  }

  function canPlay() {
    return me !== null && curSnap && curSnap.winner === null;
  }

  function sendPos(force) {
    var pos = drag ? { x: drag.tx, y: drag.ty } : pendingPos;
    if (!pos || !canPlay()) return;
    var now = performance.now();
    var wait = SEND_MS - (now - lastSentAt);
    if (!force && wait > 0) {
      pendingPos = pos;
      if (!sendTimer) sendTimer = setTimeout(function () { sendTimer = null; sendPos(); }, wait);
      return;
    }
    if (sendTimer) { clearTimeout(sendTimer); sendTimer = null; }
    pendingPos = null;
    lastSentAt = now;
    window.makeGameMove({ type: 'pos', x: Math.round(pos.x * 10) / 10, y: Math.round(pos.y * 10) / 10 });
  }

  function onDown(event) {
    if (event.pointerType === 'mouse' && event.button != null && event.button !== 0) return;
    if (!canPlay() || (drag && drag.id !== event.pointerId)) return;
    event.preventDefault();
    try { canvas.setPointerCapture(event.pointerId); } catch (e) { /* not capturable */ }
    var isTouch = event.pointerType === 'touch';
    var p = pointerTable(event, isTouch);
    var startPos = isTouch && curSnap && curSnap.m && curSnap.m[me] ? curSnap.m[me] : p;
    drag = {
      id: event.pointerId,
      isTouch: isTouch,
      x: startPos.x,
      y: startPos.y,
      tx: p.x,
      ty: p.y,
      lastAt: isTouch ? performance.now() : 0,
    };
    hasDragged = true;
    canvas.classList.add('ah-dragging');
    sendPos();
    startLoop();
  }

  function onMove(event) {
    if (!drag || event.pointerId !== drag.id) return;
    event.preventDefault();
    var p = pointerTable(event, drag.isTouch);
    drag.tx = p.x;
    drag.ty = p.y;
    if (!drag.isTouch) {
      drag.x = p.x;
      drag.y = p.y;
    }
    sendPos();
  }

  function onUp(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.type === 'pointerup') {
      var p = pointerTable(event, drag.isTouch);
      if (p.x !== drag.tx || p.y !== drag.ty) {
        drag.tx = p.x;
        drag.ty = p.y;
        pendingPos = { x: p.x, y: p.y };
      }
    }
    var flush = pendingPos;
    drag = null;
    canvas.classList.remove('ah-dragging');
    if (flush) sendPos(true);
  }

  // ---------------------------------------------------------------- drawing
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function setTableTransform(now) {
    var ox = 0, oy = 0;
    if (shake) {
      var k = 1 - (now - shake.start) / SHAKE_MS;
      if (k <= 0 || reduced()) shake = null;
      else {
        ox = Math.sin(now * 0.09) * shake.size * k;
        oy = Math.cos(now * 0.11) * shake.size * k;
      }
    }
    ctx.setTransform(dpr * M.a, dpr * M.b, dpr * M.c, dpr * M.d, dpr * (M.e + ox), dpr * (M.f + oy));
  }

  // A hit at (x, y) on the surface whose normal (nx, ny) points at the puck. strength 0..1 follows the
  // change of the puck's velocity, i.e. the impulse: a harder hit throws more and faster sparks.
  function addHit(now, x, y, nx, ny, strength, color) {
    if (reduced()) return;
    var bits = [];
    var n = Math.round(3 + strength * 11);
    var base = Math.atan2(ny, nx);
    for (var i = 0; i < n; i++) {
      var a = base + (Math.random() - 0.5) * 2.6;
      bits.push({ c: Math.cos(a), s: Math.sin(a), v: (50 + 150 * strength) * (0.45 + Math.random() * 0.55), w: 2 + Math.random() * 3 });
    }
    hits.push({ start: now, x: x, y: y, strength: strength, color: color, bits: bits });
    if (hits.length > 6) hits.shift();
    if (strength > 0.55) shake = { start: now, size: 3 * strength };
  }

  function drawHits(now) {
    hits = hits.filter(function (h) { return now - h.start < SPARK_MS; });
    hits.forEach(function (h) {
      var t = Math.max(0, (now - h.start) / SPARK_MS);
      var out = 1 - (1 - t) * (1 - t);   // quick start, then slowed by the air
      ctx.lineCap = 'round';
      ctx.globalAlpha = (1 - t) * (0.35 + 0.4 * h.strength);
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 2 + 5 * h.strength * (1 - t);
      ctx.beginPath(); ctx.arc(h.x, h.y, 8 + (18 + 44 * h.strength) * out, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1 - t * t;
      h.bits.forEach(function (b, i) {
        var d = 6 + b.v * out;
        var len = (8 + 16 * h.strength) * (1 - t);
        ctx.strokeStyle = i % 3 ? '#ff9800' : h.color;
        ctx.lineWidth = b.w;
        ctx.beginPath();
        ctx.moveTo(h.x + b.c * d, h.y + b.s * d);
        ctx.lineTo(h.x + b.c * (d + len), h.y + b.s * (d + len));
        ctx.stroke();
      });
    });
    ctx.globalAlpha = 1;
  }

  function drawTable(now, snap) {
    // Rail
    ctx.fillStyle = '#1d2733';
    roundRect(-RIM, -RIM, W + RIM * 2, L + RIM * 2, RIM + 26);
    ctx.fill();
    // Surface
    var g = ctx.createLinearGradient(0, 0, W, L);
    g.addColorStop(0, '#f6fafd');
    g.addColorStop(1, '#e4eef5');
    ctx.fillStyle = g;
    roundRect(0, 0, W, L, 26);
    ctx.fill();
    // Air holes: a sparse dot grid
    ctx.fillStyle = 'rgba(29,39,51,0.07)';
    for (var y = 40; y < L; y += 40) {
      for (var x = 40; x < W; x += 40) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Centre line and circle
    ctx.strokeStyle = 'rgba(198,40,40,0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, HALF); ctx.lineTo(W, HALF); ctx.stroke();
    ctx.strokeStyle = 'rgba(21,101,192,0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(W / 2, HALF, 80, 0, Math.PI * 2); ctx.stroke();
    // Goal creases, in each owner's colour (seat 0 owns y = L)
    for (var seat = 0; seat < 2; seat++) {
      var gy = seat === 0 ? L : 0;
      var gb = goalBounds(snap, seat);
      ctx.strokeStyle = COLORS[seat];
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (seat === 0) ctx.arc(W / 2, gy, 130, Math.PI, 0); else ctx.arc(W / 2, gy, 130, 0, Math.PI);
      ctx.stroke();
      ctx.globalAlpha = 1;
      // Goal slot in the rail (widens when the opponent holds wide-goal)
      ctx.fillStyle = '#0b1118';
      ctx.fillRect(gb.x0, seat === 0 ? L : -RIM, gb.w, RIM);
      ctx.fillStyle = gb.wide ? ITEM_COLORS.wide : COLORS[seat];
      ctx.fillRect(gb.x0, seat === 0 ? L - 3 : 0, gb.w, gb.wide ? 5 : 3);
      if (gb.wide) {
        // Highlight the extra wide wings so both players notice at a glance
        var wing = (gb.w - GOAL_W) / 2;
        ctx.fillStyle = hexA(ITEM_COLORS.wide, 0.28);
        ctx.fillRect(gb.x0, seat === 0 ? L - 10 : 0, wing, 10);
        ctx.fillRect(GOAL_X1, seat === 0 ? L - 10 : 0, wing, 10);
      }
      // One-shot shield barrier across the goal mouth
      if (snap && snap.itemsOn && snap.effects && snap.effects[seat] && snap.effects[seat].shield) {
        var pulse = reduced() ? 0.85 : 0.72 + 0.22 * Math.sin(now * 0.008);
        var sy = seat === 0 ? L - 7 : 7;
        ctx.save();
        ctx.strokeStyle = hexA(ITEM_COLORS.shield, pulse * 0.35);
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(gb.x0 + 4, sy); ctx.lineTo(gb.x1 - 4, sy); ctx.stroke();
        ctx.strokeStyle = hexA('#64b5f6', pulse);
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(gb.x0 + 4, sy); ctx.lineTo(gb.x1 - 4, sy); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,' + (pulse * 0.9) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(gb.x0 + 10, sy); ctx.lineTo(gb.x1 - 10, sy); ctx.stroke();
        ctx.restore();
      }
    }
    // Goal flash on the goal that was just scored in
    if (goalFx) {
      var t = (now - goalFx.start) / GOAL_FX_MS;
      if (t < 1) {
        var conceded = 1 - goalFx.scorer;
        var fy = conceded === 0 ? L : 0;
        var a = reduced() ? 0.45 : 0.6 * (1 - t);
        var rg = ctx.createRadialGradient(W / 2, fy, 10, W / 2, fy, 260);
        rg.addColorStop(0, hexA(COLORS[goalFx.scorer], a));
        rg.addColorStop(1, hexA(COLORS[goalFx.scorer], 0));
        ctx.fillStyle = rg;
        ctx.fillRect(0, conceded === 0 ? L - 260 : 0, W, 260);
      }
    }
  }

  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // Original crisp geometric icons for the four power pucks (drawn in screen pixels so always upright).
  function drawItemIcon(type, cx, cy, r, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (type === 'multiball') {
      var pr = r * 0.34;
      var pts = [
        { x: cx, y: cy - r * 0.38 },
        { x: cx - r * 0.4, y: cy + r * 0.28 },
        { x: cx + r * 0.4, y: cy + r * 0.28 },
      ];
      pts.forEach(function (pt) {
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pr, 0, Math.PI * 2); ctx.fill();
      });
    } else if (type === 'big') {
      ctx.lineWidth = Math.max(1.8, r * 0.16);
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2); ctx.stroke();
      // Four tiny outward ticks
      for (var i = 0; i < 4; i++) {
        var ang = Math.PI / 4 + i * Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r * 0.72, cy + Math.sin(ang) * r * 0.72);
        ctx.lineTo(cx + Math.cos(ang) * r * 0.98, cy + Math.sin(ang) * r * 0.98);
        ctx.stroke();
      }
    } else if (type === 'wide') {
      ctx.lineWidth = Math.max(2, r * 0.18);
      // Posts
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.78, cy - r * 0.48); ctx.lineTo(cx - r * 0.78, cy + r * 0.48);
      ctx.moveTo(cx + r * 0.78, cy - r * 0.48); ctx.lineTo(cx + r * 0.78, cy + r * 0.48);
      // Outward arrows
      ctx.moveTo(cx - r * 0.56, cy); ctx.lineTo(cx + r * 0.56, cy);
      ctx.moveTo(cx - r * 0.28, cy - r * 0.28); ctx.lineTo(cx - r * 0.56, cy); ctx.lineTo(cx - r * 0.28, cy + r * 0.28);
      ctx.moveTo(cx + r * 0.28, cy - r * 0.28); ctx.lineTo(cx + r * 0.56, cy); ctx.lineTo(cx + r * 0.28, cy + r * 0.28);
      ctx.stroke();
    } else if (type === 'shield') {
      ctx.lineWidth = Math.max(2, r * 0.17);
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.78);
      ctx.lineTo(cx + r * 0.66, cy - r * 0.42);
      ctx.quadraticCurveTo(cx + r * 0.64, cy + r * 0.34, cx, cy + r * 0.8);
      ctx.quadraticCurveTo(cx - r * 0.64, cy + r * 0.34, cx - r * 0.66, cy - r * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1.4, r * 0.12);
      ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.46); ctx.lineTo(cx, cy + r * 0.42); ctx.stroke();
    }
    ctx.restore();
  }

  // Draw the pickup item on the table (upright, with a sweeping TTL countdown ring).
  function drawItem(item, now) {
    if (!item) return;
    var s = scale();
    var c = toScreen(item.x, item.y);
    var r = item.r * s;
    var color = ITEM_COLORS[item.type] || '#f57c00';
    var bg = ITEM_BG[item.type] || '#fff3e0';
    var frac = item.maxTtl > 0 ? Math.max(0, Math.min(1, item.ttl / item.maxTtl)) : 1;
    var urgent = item.ttl * TICK_MS < 3000;
    var pulse = reduced() ? 1 : 1 + 0.08 * Math.sin(now * 0.008);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Soft outer halo
    ctx.fillStyle = hexA(color, 0.18);
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 1.28 * pulse, 0, Math.PI * 2); ctx.fill();
    // Token plate
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    // Base ring
    ctx.strokeStyle = 'rgba(29,39,51,0.14)';
    ctx.lineWidth = Math.max(2.5, r * 0.16);
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.96, 0, Math.PI * 2); ctx.stroke();
    // TTL timer ring
    ctx.strokeStyle = urgent ? '#e53935' : color;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 0.96, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();
    // Original icon
    drawItemIcon(item.type, c.x, c.y, r * 0.58, color);
    ctx.restore();
  }

  // Small upright timer ring badge drawn beside a goal for active wide-goal or shield effects.
  function drawEffectBadge(tx, ty, type, frac) {
    var s = scale();
    var c = toScreen(tx, ty);
    var r = Math.max(11, 20 * s);
    var color = ITEM_COLORS[type] || '#1e88e5';
    var bg = ITEM_BG[type] || '#e3f2fd';
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(29,39,51,0.16)';
    ctx.lineWidth = Math.max(2, r * 0.16);
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.95, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 0.95, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, frac)));
    ctx.stroke();
    drawItemIcon(type, c.x, c.y, r * 0.56, color);
    ctx.restore();
  }

  function drawEffectBadges(snap) {
    if (!snap.itemsOn || !snap.effects) return;
    var effMax = snap.effectTicks || EFFECT_TICKS_DEF;
    for (var seat = 0; seat < 2; seat++) {
      var by = seat === 0 ? L - 44 : 44;
      var gb = goalBounds(snap, seat);
      if (snap.effects[1 - seat] && snap.effects[1 - seat].wide > 0) {
        drawEffectBadge(Math.max(36, gb.x0 - 30), by, 'wide', snap.effects[1 - seat].wide / effMax);
      }
      if (snap.effects[seat] && snap.effects[seat].shield) {
        drawEffectBadge(Math.min(W - 36, gb.x1 + 30), by, 'shield', 1);
      }
    }
  }

  function drawMallet(x, y, seat, mine, rad, bigFrac) {
    var r = rad || MR;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(x + 4, y + 5, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS[seat];
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COLORS_DARK[seat];
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r - 9, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = COLORS_DARK[seat];
    ctx.beginPath(); ctx.arc(x, y, Math.max(15, r * 0.36), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(x - 5, y - 5, Math.max(6, r * 0.14), 0, Math.PI * 2); ctx.fill();
    if (mine) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke();
    }
    if (bigFrac > 0) {
      ctx.lineCap = 'round';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(142,36,170,0.2)';
      ctx.beginPath(); ctx.arc(x, y, r + 10, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = ITEM_COLORS.big;
      ctx.beginPath();
      ctx.arc(x, y, r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, bigFrac));
      ctx.stroke();
    }
  }

  function drawPuck(x, y, alpha, angle) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.arc(x + 3, y + 4, PR, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#263238';
    ctx.beginPath(); ctx.arc(x, y, PR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffb300';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, PR - 7, 0, Math.PI * 2); ctx.stroke();
    // Three marks on the disc show how it spins
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (var i = 0; i < 3; i++) {
      var a = angle + (i * Math.PI * 2) / 3;
      ctx.strokeStyle = i ? 'rgba(255,255,255,0.55)' : '#ffb300';
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5);
      ctx.lineTo(x + Math.cos(a) * (PR - 12), y + Math.sin(a) * (PR - 12));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // `plate`: on a patch of table colour, so that the centre line does not strike the text through
  function screenText(text, sx, sy, size, color, weight, alpha, plate) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.font = (weight || 700) + ' ' + Math.round(size) + 'px system-ui, -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (plate) {
      var w = ctx.measureText(text).width + size * 0.7;
      ctx.fillStyle = '#eef4f9';
      ctx.globalAlpha = 1;
      roundRect(sx - w / 2, sy - size * 0.7, w, size * 1.4, size * 0.3);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha == null ? 1 : alpha;
    }
    ctx.fillText(text, sx, sy);
    ctx.restore();
  }

  function scale() {
    return Math.hypot(M.a, M.b);
  }

  // Milliseconds left to get the puck over the centre line, or null while there is no hurry.
  function holdLeft(snap) {
    if (!snap.holdTicks || snap.holdSeat === null || snap.pause > 0 || snap.winner !== null) return null;
    if (snap.pucks && snap.pucks.length > 1) return null; // suspended during multiball
    var left = (snap.holdTicks - snap.hold) * TICK_MS;
    return left <= HOLD_WARN_MS ? Math.max(0, left) : null;
  }

  // The ring round the puck runs out with the time
  function drawHoldRing(x, y, snap) {
    var left = holdLeft(snap);
    if (left === null) return;
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(29,39,51,0.15)';
    ctx.beginPath(); ctx.arc(x, y, PR + 12, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = COLORS[snap.holdSeat];
    ctx.beginPath(); ctx.arc(x, y, PR + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left / HOLD_WARN_MS); ctx.stroke();
  }

  // Scores printed faintly in each half, the target at the centre spot, a drag hint before the first touch.
  function drawScores(snap) {
    var s = scale();
    for (var seat = 0; seat < 2; seat++) {
      var c = toScreen(W / 2, seat === 0 ? L * 0.72 : L * 0.28);
      screenText(String(snap.scores[seat]), c.x, c.y, 150 * s, COLORS[seat], 800, 0.22);
    }
    var mid = toScreen(W / 2, HALF);
    var left = holdLeft(snap);
    if (left !== null) screenText(tr('ah_hold_left', 'Over the line: %s').replace('%s', Math.max(1, Math.ceil(left / 1000))), mid.x, mid.y, Math.max(14, 36 * s), COLORS_DARK[snap.holdSeat], 800, 1, true);
    else screenText(tr('ah_first_to', 'First to %s').replace('%s', snap.target), mid.x, mid.y, Math.max(11, 30 * s), '#37474f', 600, 0.75, true);
    if (me !== null && !hasDragged && snap.winner === null) {
      var h = toScreen(W / 2, me === 0 ? L * 0.6 : L * 0.4);
      // Table drawn sideways: both lines would share one row, so the hint goes below the target
      if (Math.abs(h.y - mid.y) < 20) h = { x: mid.x, y: mid.y + Math.max(26, 64 * s) };
      screenText(tr('ah_drag_hint', 'Drag your mallet'), h.x, h.y, Math.max(12, 32 * s), '#37474f', 600, 0.8);
    }
  }

  function drawMessages(now) {
    if (goalFx && now - goalFx.start < GOAL_FX_MS) {
      var goal = me === null ? tr('ah_goal', 'Goal!')
        : goalFx.scorer === me ? tr('ah_goal_you', 'Goal!') : tr('ah_goal_opp', 'Conceded');
      drawMessage(now, goal, goalFx.start, GOAL_FX_MS, COLORS_DARK[goalFx.scorer]);
    } else if (foulFx && now - foulFx.start < FOUL_FX_MS) {
      var foul = me === null ? tr('ah_foul', '%s seconds are up: serve changes')
        : foulFx.by === me ? tr('ah_foul_they_serve', '%s seconds are up: they serve') : tr('ah_foul_you_serve', '%s seconds are up: you serve');
      drawMessage(now, foul.replace('%s', foulFx.seconds), foulFx.start, FOUL_FX_MS, COLORS_DARK[1 - foulFx.by]);
    } else if (itemFx && now - itemFx.start < ITEM_FX_MS) {
      var msg = tr(itemFx.key, itemFx.fallback);
      var col = ITEM_COLORS[itemFx.type] || '#1e88e5';
      drawMessage(now, msg, itemFx.start, ITEM_FX_MS, col, 0.2);
    }
  }

  function drawMessage(now, text, start, ms, color, yFrac) {
    var t = Math.max(0, now - start);
    if (t >= ms) return;
    var pop = 1;
    if (!reduced() && t < POP_MS) {
      var k = t / POP_MS;
      pop = k < 0.7 ? 0.6 + (1.06 - 0.6) * (k / 0.7) : 1.06 - 0.06 * ((k - 0.7) / 0.3);
    }
    var fade = t > ms - 250 ? (ms - t) / 250 : 1;
    var c = { x: cssW / 2, y: cssH * (yFrac == null ? 0.5 : yFrac) };
    var size = Math.max(18, Math.min(cssW, cssH) * (yFrac == null ? 0.12 : 0.075));
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = fade;
    var font = 'px system-ui, -apple-system, "PingFang SC", sans-serif';
    ctx.font = '800 ' + size + font;
    var room = cssW * 0.86 / (ctx.measureText(text).width + size * 0.9);
    size *= Math.min(1, room) * pop;   // a long message is set smaller to stay on the table
    ctx.font = '800 ' + size + font;
    var w = ctx.measureText(text).width + size * 0.9;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(c.x - w / 2, c.y - size * 0.75, w, size * 1.5, size * 0.4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, c.x, c.y + 1);
    ctx.restore();
  }

  function puckMap(snap) {
    var map = {};
    var arr = snap && snap.pucks ? snap.pucks : (snap && snap.puck ? [snap.puck] : []);
    for (var i = 0; i < arr.length; i++) map[arr[i].id] = arr[i];
    return map;
  }

  // Speed of my mallet as drawn, in units per tick; returns the time since the last frame
  function trackMallet(m, now) {
    var ms = lastMallet ? Math.min(66, Math.max(0, now - lastMallet.at)) : 0;
    var from = m && (lastMallet || m);
    if (!m) { lastMallet = null; ghosts = {}; return ms; }
    var k = lastMallet && ms > 0 ? TICK_MS / ms : 0;
    var vx = k ? (m.x - lastMallet.x) * k : lastMallet ? lastMallet.vx : 0;
    var vy = k ? (m.y - lastMallet.y) * k : lastMallet ? lastMallet.vy : 0;
    lastMallet = { x: m.x, y: m.y, vx: vx, vy: vy, at: now, fx: from.x, fy: from.y };
    return ms;
  }

  // Distance from a point to the way my mallet came since the last frame
  function pathGap(x, y, p) {
    var ax = p.x - p.fx, ay = p.y - p.fy, len = ax * ax + ay * ay;
    var f = len ? Math.min(1, Math.max(0, ((x - p.fx) * ax + (y - p.fy) * ay) / len)) : 1;
    return Math.hypot(x - p.fx - ax * f, y - p.fy - ay * f);
  }

  // My mallet is drawn at the finger, the puck about 0.1 s late: without this the mallet slides over the
  // puck before the bounce arrives. A puck my mallet reaches bounces here at once (same rule as the
  // server), then eases back to where the server has it. (sx, sy) is the server's puck; moves `m` out of
  // a puck that cannot give way.
  function predictPuck(p, sx, sy, m, mr, held, now, ms) {
    var minD = PR + mr;
    var g = ghosts[p.id];
    if (held) { delete ghosts[p.id]; g = null; }
    if (!g) {
      if (pathGap(sx, sy, lastMallet) >= minD) return { x: sx, y: sy };
      g = { x: sx, y: sy, vx: held ? 0 : p.vx, vy: held ? 0 : p.vy, vx0: p.vx, vy0: p.vy, start: now, answered: false };
      if (!held) ghosts[p.id] = g;
    } else {
      g.x += g.vx * ms / TICK_MS;
      g.y += g.vy * ms / TICK_MS;
      if (Math.hypot(p.vx - g.vx0, p.vy - g.vy0) > 2 || now - g.start > GHOST_WAIT_MS) g.answered = true;
      if (g.answered) {
        var k = 1 - Math.exp(-ms / GHOST_EASE_MS);
        g.x += (sx - g.x) * k; g.y += (sy - g.y) * k;
        g.vx += (p.vx - g.vx) * k; g.vy += (p.vy - g.vy) * k;
      }
    }
    var dx, dy, d;
    // Along the way the mallet came this frame: a flick can jump right over the puck
    var steps = held ? 0 : Math.max(1, Math.ceil(Math.hypot(m.x - lastMallet.fx, m.y - lastMallet.fy) / (PR / 2)));
    for (var i = 1; i <= steps; i++) {
      var mx = lerp(lastMallet.fx, m.x, i / steps), my = lerp(lastMallet.fy, m.y, i / steps);
      dx = g.x - mx; dy = g.y - my; d = Math.hypot(dx, dy);
      if (d >= minD) continue;
      var nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : (me === 0 ? -1 : 1);
      g.x = mx + nx * minD; g.y = my + ny * minD;
      var vn = (g.vx - lastMallet.vx) * nx + (g.vy - lastMallet.vy) * ny;
      if (vn >= 0) continue;
      g.vx -= (1 + MALLET_BOUNCE) * vn * nx; g.vy -= (1 + MALLET_BOUNCE) * vn * ny;
      var sp = Math.hypot(g.vx, g.vy);
      if (sp > MAX_PUCK_SPEED) { g.vx *= MAX_PUCK_SPEED / sp; g.vy *= MAX_PUCK_SPEED / sp; }
    }
    if (g.x < PR) { g.x = PR; g.vx = Math.abs(g.vx); }
    if (g.x > W - PR) { g.x = W - PR; g.vx = -Math.abs(g.vx); }
    if (g.y < PR) { g.y = PR; g.vy = Math.abs(g.vy); }
    if (g.y > L - PR) { g.y = L - PR; g.vy = -Math.abs(g.vy); }
    dx = m.x - g.x; dy = m.y - g.y; d = Math.hypot(dx, dy);
    if (d < minD - 0.01) { // waiting to be served, or against a rail
      var out = clampToHalf(me, g.x + (d > 1e-6 ? dx / d : 0) * minD, g.y + (d > 1e-6 ? dy / d : (me === 0 ? 1 : -1)) * minD, mr);
      m.x = out.x; m.y = out.y;
    }
    if (g.answered && Math.hypot(g.x - sx, g.y - sy) < 2) delete ghosts[p.id];
    return { x: g.x, y: g.y };
  }

  function draw(now) {
    if (!ctx || !cssW) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!curSnap) return;
    var cur = curSnap;
    var t = prevSnap ? Math.min(1, Math.max(0, (now - curAt) / TICK_MS)) : 1;
    var prev = prevSnap || cur;
    var prevPucks = puckMap(prev);
    var mallets = [0, 1].map(function (i) {
      return { x: lerp(prev.m[i].x, cur.m[i].x, t), y: lerp(prev.m[i].y, cur.m[i].y, t) };
    });
    var mine = drag && me !== null ? mallets[me] = { x: drag.x, y: drag.y } : null;
    var frameMs = trackMallet(mine, now);

    setTableTransform(now);
    drawTable(now, cur);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawScores(cur);
    if (cur.item) drawItem(cur.item, now);
    drawEffectBadges(cur);
    setTableTransform(now);

    // Draw each puck (with its own interpolated position, spin angle, and trail).
    var aliveIds = {};
    var renderPucks = [];
    var curPucks = cur.pucks || [cur.puck];
    for (var idx = 0; idx < curPucks.length; idx++) {
      var cp = curPucks[idx];
      var id = cp.id;
      aliveIds[id] = true;
      var pp = prevPucks[id];
      var rx = pp ? lerp(pp.x, cp.x, t) : cp.x;
      var ry = pp ? lerp(pp.y, cp.y, t) : cp.y;
      var ang = lerp(prevPuckAngles[id] || 0, puckAngles[id] || 0, t);
      if (mine) {
        var seen = predictPuck(cp, rx, ry, mine, malletRadius(cur, me), cur.pause > 0 || cur.winner !== null, now, frameMs);
        rx = seen.x; ry = seen.y;
      }
      renderPucks.push({ id: id, x: rx, y: ry, vx: cp.vx, vy: cp.vy, ang: ang });

      if (!reduced() && cur.pause === 0) {
        var speed = Math.hypot(cp.vx, cp.vy);
        var trList = trails[id] || (trails[id] = []);
        var lastT = trList[trList.length - 1];
        if (!lastT || Math.abs(lastT.x - rx) > 0.01 || Math.abs(lastT.y - ry) > 0.01) {
          trList.push({ x: rx, y: ry });
          if (trList.length > 5) trList.shift();
        }
        if (speed > 14) {
          for (var j = 0; j < trList.length - 1; j++) {
            ctx.fillStyle = 'rgba(38,50,56,' + (0.05 + 0.04 * j) + ')';
            ctx.beginPath(); ctx.arc(trList[j].x, trList[j].y, PR * (0.6 + 0.07 * j), 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }
    if (reduced() || cur.pause > 0) {
      trails = {};
    } else {
      Object.keys(trails).forEach(function (k) { if (!aliveIds[k]) delete trails[k]; });
    }

    // Opponent first, then mine on top
    var order = me === 1 ? [0, 1] : [1, 0];
    var effMax = cur.effectTicks || EFFECT_TICKS_DEF;
    order.forEach(function (seat) {
      var rad = malletRadius(cur, seat);
      var bigFrac = cur.itemsOn && cur.effects && cur.effects[seat] && cur.effects[seat].big > 0
        ? cur.effects[seat].big / effMax : 0;
      drawMallet(mallets[seat].x, mallets[seat].y, seat, seat === me, rad, bigFrac);
    });
    if (renderPucks.length === 1) {
      drawHoldRing(renderPucks[0].x, renderPucks[0].y, cur);
    }
    var puckAlpha = cur.pause > 0 && cur.winner === null ? 0.45 : 1;
    for (var pi = 0; pi < renderPucks.length; pi++) {
      var rp = renderPucks[pi];
      drawPuck(rp.x, rp.y, puckAlpha, rp.ang);
    }
    drawHits(now);

    drawMessages(now);
  }

  function frame(now) {
    rafId = null;
    if (!canvas || !document.body.contains(canvas)) return;
    if (!canvas.getClientRects().length) return; // hidden (back in the waiting room): the next state restarts it
    if (drag && drag.isTouch) {
      var dt = drag.lastAt ? Math.min(66, Math.max(1, now - drag.lastAt)) : (1000 / 60);
      drag.lastAt = now;
      var nextPreview = stepPaddlePreview(drag, { x: drag.tx, y: drag.ty }, MALLET_MAX_STEP * (dt / TICK_MS));
      drag.x = nextPreview.x;
      drag.y = nextPreview.y;
    }
    draw(now);
    var fxActive = (goalFx && now - goalFx.start < GOAL_FX_MS) ||
      (foulFx && now - foulFx.start < FOUL_FX_MS) ||
      (itemFx && now - itemFx.start < ITEM_FX_MS);
    // Keep animating while the game runs, a message is up or the player is dragging.
    if ((curSnap && curSnap.winner === null) || fxActive || drag) rafId = requestAnimationFrame(frame);
    else flushIdle();
  }

  function startLoop() {
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  function flushIdle() {
    if (!idleCb) return;
    var cb = idleCb;
    idleCb = null;
    clearTimeout(idleTimer);
    cb();
  }

  window._ahControls = {
    TOUCH_OFFSET_PX: TOUCH_OFFSET_PX,
    MALLET_MAX_STEP: MALLET_MAX_STEP,
    TICK_MS: TICK_MS,
    clampToHalf: clampToHalf,
    applyTouchOffset: applyTouchOffset,
    pointerToClampedTable: pointerToClampedTable,
    stepPaddlePreview: stepPaddlePreview,
  };

  // ---------------------------------------------------------------- renderer
  window.gameRenderers = window.gameRenderers || new Map();
  window.gameRenderers.set('airhockey', {
    init: function (container) {
      containerEl = container;
      installStyles();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      clearTimeout(sendTimer);
      sendTimer = null;
      pendingPos = null;
      clearTimeout(idleTimer);
      idleCb = null;
      prevSnap = null;
      curSnap = null;
      goalFx = null;
      foulFx = null;
      itemFx = null;
      trails = {};
      hits = [];
      shake = null;
      puckAngles = {};
      prevPuckAngles = {};
      drag = null;
      ghosts = {};
      lastMallet = null;
      hasDragged = false;
      layoutKey = '';
      cssW = 0;

      container.innerHTML = '<div class="ah-wrap"><canvas class="ah-canvas" aria-label="' +
        tr('ah_canvas_label', 'Air hockey table').replace(/"/g, '&quot;') + '"></canvas></div>';
      canvas = container.querySelector('canvas');
      ctx = canvas.getContext('2d');
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onUp);
      canvas.addEventListener('lostpointercapture', onUp);

      if (window._ahResizeHandler) {
        window.removeEventListener('resize', window._ahResizeHandler);
        window.removeEventListener('gn:fullscreen', window._ahResizeHandler);
        window.removeEventListener('orientationchange', window._ahResizeHandler);
      }
      window._ahResizeHandler = function (e) {
        resize();
        if (e && (e.type === 'gn:fullscreen' || e.type === 'orientationchange')) {
          requestAnimationFrame(resize);
        }
      };
      window.addEventListener('resize', window._ahResizeHandler);
      window.addEventListener('gn:fullscreen', window._ahResizeHandler);
      window.addEventListener('orientationchange', window._ahResizeHandler);
    },

    render: function (state, _container, playerIndex) {
      if (!canvas || !state) return;
      var now = performance.now();
      me = playerIndex === 0 || playerIndex === 1 ? playerIndex : null;
      var snap = snapshot(state);

      if (!curSnap || snap.tick < curSnap.tick) {
        // First render after joining/reconnecting, or a restarted game: no animation from the old state.
        prevSnap = null;
        goalFx = null;
        foulFx = null;
        itemFx = null;
        trails = {};
        hits = [];
        shake = null;
        prevPuckAngles = {};
        puckAngles = {};
        curSnap = snap;
        curAt = now;
      } else if (snap.tick !== curSnap.tick || snap.winner !== curSnap.winner) {
        var dtTicks = Math.min(3, Math.max(0, snap.tick - curSnap.tick));
        var nextPrevAngles = {};
        var nextAngles = {};
        for (var ai = 0; ai < snap.pucks.length; ai++) {
          var ap = snap.pucks[ai];
          var curA = puckAngles[ap.id] || 0;
          nextPrevAngles[ap.id] = curA;
          nextAngles[ap.id] = curA + (ap.spin / PR) * dtTicks;
        }
        prevPuckAngles = nextPrevAngles;
        puckAngles = nextAngles;

        // Detect power-puck pickup or shield block
        if (snap.lastItem && (!curSnap.lastItem || snap.lastItem.tick !== curSnap.lastItem.tick || snap.lastItem.id !== curSnap.lastItem.id)) {
          var it = snap.lastItem;
          var keyMap = {
            multiball: ['ah_item_multiball', 'Multiball!'],
            big: ['ah_item_big', 'Big mallet 10s'],
            wide: ['ah_item_wide', 'Wide goal 10s'],
            shield: ['ah_item_shield', 'Shield ready!'],
          };
          var entry = keyMap[it.type] || ['ah_items_label', 'Power puck'];
          itemFx = { start: now, type: it.type, by: it.by, key: entry[0], fallback: entry[1] };
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('pop');
          addHit(now, it.x, it.y, 0, -1, 0.7, ITEM_COLORS[it.type] || '#ffb300');
        }
        if (snap.lastShieldBlock && (!curSnap.lastShieldBlock || snap.lastShieldBlock.tick !== curSnap.lastShieldBlock.tick)) {
          var sb = snap.lastShieldBlock;
          itemFx = { start: now, type: 'shield', by: sb.by, key: 'ah_shield_block', fallback: 'Shield block!' };
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('wall', { volume: 0.9 });
          addHit(now, sb.x, sb.y, 0, sb.by === 0 ? -1 : 1, 0.85, ITEM_COLORS.shield);
        }

        var goals = snap.scores[0] + snap.scores[1];
        if (goals > curSnap.scores[0] + curSnap.scores[1]) {
          var scorer = snap.lastGoal ? snap.lastGoal.by : (snap.scores[0] > curSnap.scores[0] ? 0 : 1);
          goalFx = { start: now, scorer: scorer };
          foulFx = null;
          if (window.GNSfx && typeof window.GNSfx.play === 'function') {
            window.GNSfx.play('goal');
          }
          if (window.GNHaptics && me !== null) {
            try { window.GNHaptics.play(scorer === me ? 'card' : 'invalid'); } catch (e) { /* optional */ }
          }
          if (snap.pause > 0) {
            trails = {};
            // The puck jumps to the serve spot: don't slide it across the table.
            prevSnap = Object.assign({}, curSnap, { puck: snap.puck, pucks: snap.pucks });
          } else {
            // Multiball partial goal: remaining pucks stay live.
            prevSnap = curSnap;
          }
        } else if (snap.lastFoul && (!curSnap.lastFoul || snap.lastFoul.tick !== curSnap.lastFoul.tick)) {
          foulFx = { start: now, by: snap.lastFoul.by, seconds: Math.round(snap.holdTicks * TICK_MS / 1000) };
          goalFx = null;
          trails = {};
          if (window.GNHaptics && me !== null) {
            try { window.GNHaptics.play(foulFx.by === me ? 'invalid' : 'card'); } catch (e) { /* optional */ }
          }
          prevSnap = Object.assign({}, curSnap, { puck: snap.puck, pucks: snap.pucks });
        } else {
          if (curSnap.pause === 0 && snap.pause === 0) {
            var prevMap = puckMap(curSnap);
            var mr0 = malletRadius(snap, 0);
            var mr1 = malletRadius(snap, 1);
            for (var hi = 0; hi < snap.pucks.length; hi++) {
              var hp = snap.pucks[hi];
              var hpp = prevMap[hp.id];
              if (!hpp) continue;
              var dv = Math.hypot(hp.vx - hpp.vx, hp.vy - hpp.vy);
              if (dv <= 2.0) continue;
              var strength = Math.max(0.2, Math.min(1, dv / 28));
              var d0 = Math.min(
                Math.hypot(hp.x - snap.m[0].x, hp.y - snap.m[0].y),
                Math.hypot(hpp.x - curSnap.m[0].x, hpp.y - curSnap.m[0].y)
              );
              var d1 = Math.min(
                Math.hypot(hp.x - snap.m[1].x, hp.y - snap.m[1].y),
                Math.hypot(hpp.x - curSnap.m[1].x, hpp.y - curSnap.m[1].y)
              );
              if (d0 <= PR + mr0 + 42 || d1 <= PR + mr1 + 42) {
                if (window.GNSfx && typeof window.GNSfx.play === 'function') {
                  window.GNSfx.play('hit', { volume: strength });
                }
                var hitSeat = d0 <= d1 ? 0 : 1;
                if (hitSeat === me && window.GNHaptics) {
                  try { window.GNHaptics.play(strength > 0.8 ? 'card' : 'tick'); } catch (e) { /* optional */ }
                }
                var hm = snap.m[hitSeat];
                var hmr = hitSeat === 0 ? mr0 : mr1;
                var hd = Math.hypot(hp.x - hm.x, hp.y - hm.y) || 1;
                var hnx = (hp.x - hm.x) / hd, hny = (hp.y - hm.y) / hd;
                addHit(now, hm.x + hnx * hmr, hm.y + hny * hmr, hnx, hny, strength, COLORS[hitSeat]);
              } else if (hp.x <= PR + 42 || hp.x >= W - PR - 42 || hp.y <= PR + 42 || hp.y >= L - PR - 42) {
                if (window.GNSfx && typeof window.GNSfx.play === 'function') {
                  window.GNSfx.play('wall', { volume: strength });
                }
                // The nearest rail is the one it hit
                var px = hp.x, py = hp.y;
                var near = Math.min(px, W - px, py, L - py);
                if (near === px) addHit(now, 0, py, 1, 0, strength, '#ffb300');
                else if (near === W - px) addHit(now, W, py, -1, 0, strength, '#ffb300');
                else if (near === py) addHit(now, px, 0, 0, 1, strength, '#ffb300');
                else addHit(now, px, L, 0, -1, strength, '#ffb300');
              }
            }
          }
          prevSnap = curSnap;
        }
        curSnap = snap;
        curAt = now;
      }

      if (!cssW || layoutKey !== ((window.innerHeight < 540 && window.innerWidth > window.innerHeight) + '|' + me)) resize();
      startLoop();
    },

    // Room-client waits for this before showing the result, so the final goal message is seen.
    whenIdle: function (cb) {
      var left = goalFx ? GOAL_FX_MS - (performance.now() - goalFx.start) : 0;
      if (left <= 0) { cb(); return; }
      idleCb = cb;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(flushIdle, left + 50);
    },
  });
})();
