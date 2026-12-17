// Air hockey renderer. Canvas only: render() (called on every ~33 ms broadcast) just stores the
// snapshot; a requestAnimationFrame loop draws, interpolating the puck and the opponent between the
// last two snapshots. Your own mallet is drawn where your finger is (client prediction) and the
// position goes to the server as {type:'pos', x, y}, at most ~30 times a second.
(function () {
  var W = 600, L = 1000, HALF = 500, PR = 26, MR = 40, GOAL_W = 190;
  var GOAL_X0 = (W - GOAL_W) / 2, GOAL_X1 = (W + GOAL_W) / 2;
  var RIM = 34;               // rail thickness drawn around the playing surface (table units)
  var TICK_MS = 33;           // server tick, for interpolation
  var SEND_MS = 33;           // min gap between pos moves
  var MALLET_MAX_STEP = 45;   // max mallet travel per tick (matches server)
  var TOUCH_OFFSET_PX = 48;   // lift touch paddle above finger toward opponent
  var GOAL_FX_MS = 1100;      // goal flash + message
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
  var lastSentAt = 0, sendTimer = null, pendingPos = null;
  var goalFx = null;          // { start, scorer }
  var trail = [];
  var hits = [];              // sparks on screen: { start, x, y, strength, color, bits }
  var shake = null;           // { start, size } in CSS pixels
  var puckAngle = 0, prevPuckAngle = 0;  // how far the puck has turned (radians)
  var idleCb = null, idleTimer = null;
  var layoutKey = '';

  function tr(key, fallback) {
    if (typeof window._t === 'function') {
      var v = window._t(key);
      if (v && v !== key) return v;
    }
    return fallback || key;
  }

  function reduced() {
    if (window.Motion && typeof window.Motion.reduced === 'function') return window.Motion.reduced();
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function installStyles() {
    window.injectStylesOnce('ah-styles',
      '.ah-wrap{display:flex;justify-content:center;align-items:center;width:100%;}' +
      '.ah-canvas{display:block;touch-action:none;user-select:none;-webkit-user-select:none;' +
      '-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:grab;}' +
      '.ah-canvas.ah-dragging{cursor:grabbing;}');
  }

  // ---------------------------------------------------------------- geometry
  function clampToHalf(seat, x, y) {
    var cx = Math.min(W - MR, Math.max(MR, x));
    var lo = seat === 0 ? HALF + MR : MR;
    var hi = seat === 0 ? L - MR : HALF - MR;
    return { x: cx, y: Math.min(hi, Math.max(lo, y)) };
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

  function pointerToClampedTable(sx, sy, seat, isTouch, isSideways, offsetPx, mat) {
    var pt = applyTouchOffset(sx, sy, isTouch, isSideways, offsetPx);
    var t = toTableWith(pt.x, pt.y, mat);
    return clampToHalf(seat, t.x, t.y);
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
  function snapshot(state) {
    var p = state.puck || { x: W / 2, y: HALF };
    var ms = state.mallets || [];
    var m = [0, 1].map(function (i) { return ms[i] ? { x: ms[i].x, y: ms[i].y } : { x: W / 2, y: i ? 120 : L - 120 }; });
    var sc = state.scores || [0, 0];
    return {
      tick: state.tick || 0,
      puck: { x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0, spin: p.spin || 0 },
      m: m,
      scores: [sc[0] || 0, sc[1] || 0],
      pause: state.pause || 0,
      target: state.target || 7,
      winner: state.winner == null ? null : state.winner,
      lastGoal: state.lastGoal || null,
    };
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  // ---------------------------------------------------------------- input
  function pointerTable(event, isTouch) {
    var rect = canvas.getBoundingClientRect();
    return pointerToClampedTable(
      event.clientX - rect.left,
      event.clientY - rect.top,
      me,
      isTouch,
      sideways,
      TOUCH_OFFSET_PX,
      M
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

  function drawTable(now) {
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
      ctx.strokeStyle = COLORS[seat];
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (seat === 0) ctx.arc(W / 2, gy, 130, Math.PI, 0); else ctx.arc(W / 2, gy, 130, 0, Math.PI);
      ctx.stroke();
      ctx.globalAlpha = 1;
      // Goal slot in the rail
      ctx.fillStyle = '#0b1118';
      ctx.fillRect(GOAL_X0, seat === 0 ? L : -RIM, GOAL_W, RIM);
      ctx.fillStyle = COLORS[seat];
      ctx.fillRect(GOAL_X0, seat === 0 ? L - 3 : 0, GOAL_W, 3);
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

  function drawMallet(x, y, seat, mine) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(x + 4, y + 5, MR, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS[seat];
    ctx.beginPath(); ctx.arc(x, y, MR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COLORS_DARK[seat];
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, MR - 9, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = COLORS_DARK[seat];
    ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(x - 5, y - 5, 6, 0, Math.PI * 2); ctx.fill();
    if (mine) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, MR + 3, 0, Math.PI * 2); ctx.stroke();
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

  function screenText(text, sx, sy, size, color, weight, alpha) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.font = (weight || 700) + ' ' + Math.round(size) + 'px system-ui, -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, sx, sy);
    ctx.restore();
  }

  function scale() {
    return Math.hypot(M.a, M.b);
  }

  // Scores printed faintly in each half, the target at the centre spot, a drag hint before the first touch.
  function drawScores(snap) {
    var s = scale();
    for (var seat = 0; seat < 2; seat++) {
      var c = toScreen(W / 2, seat === 0 ? L * 0.72 : L * 0.28);
      screenText(String(snap.scores[seat]), c.x, c.y, 150 * s, COLORS[seat], 800, 0.22);
    }
    var mid = toScreen(W / 2, HALF);
    screenText(tr('ah_first_to', 'First to %s').replace('%s', snap.target), mid.x, mid.y, Math.max(11, 30 * s), '#37474f', 600, 0.75);
    if (me !== null && !hasDragged && snap.winner === null) {
      var h = toScreen(W / 2, me === 0 ? L * 0.6 : L * 0.4);
      // Table drawn sideways: both lines would share one row, so the hint goes below the target
      if (Math.abs(h.y - mid.y) < 20) h = { x: mid.x, y: mid.y + Math.max(26, 64 * s) };
      screenText(tr('ah_drag_hint', 'Drag your mallet'), h.x, h.y, Math.max(12, 32 * s), '#37474f', 600, 0.8);
    }
  }

  function drawGoalMessage(now) {
    if (!goalFx) return;
    var t = now - goalFx.start;
    if (t >= GOAL_FX_MS) return;
    var text;
    if (me === null) text = tr('ah_goal', 'Goal!');
    else text = goalFx.scorer === me ? tr('ah_goal_you', 'Goal!') : tr('ah_goal_opp', 'Conceded');
    var pop = 1;
    if (!reduced() && t < POP_MS) {
      var k = t / POP_MS;
      pop = k < 0.7 ? 0.6 + (1.06 - 0.6) * (k / 0.7) : 1.06 - 0.06 * ((k - 0.7) / 0.3);
    }
    var fade = t > GOAL_FX_MS - 250 ? (GOAL_FX_MS - t) / 250 : 1;
    var c = { x: cssW / 2, y: cssH / 2 };
    var size = Math.max(22, Math.min(cssW, cssH) * 0.12) * pop;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = fade;
    ctx.font = '800 ' + Math.round(size) + 'px system-ui, -apple-system, "PingFang SC", sans-serif';
    var w = ctx.measureText(text).width + size * 0.9;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(c.x - w / 2, c.y - size * 0.75, w, size * 1.5, size * 0.4);
    ctx.fill();
    ctx.fillStyle = COLORS_DARK[goalFx.scorer];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, c.x, c.y + 1);
    ctx.restore();
  }

  function draw(now) {
    if (!ctx || !cssW) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!curSnap) return;
    var cur = curSnap;
    var t = prevSnap ? Math.min(1, Math.max(0, (now - curAt) / TICK_MS)) : 1;
    var prev = prevSnap || cur;
    var puck = { x: lerp(prev.puck.x, cur.puck.x, t), y: lerp(prev.puck.y, cur.puck.y, t) };
    var mallets = [0, 1].map(function (i) {
      return { x: lerp(prev.m[i].x, cur.m[i].x, t), y: lerp(prev.m[i].y, cur.m[i].y, t) };
    });
    if (drag && me !== null) mallets[me] = { x: drag.x, y: drag.y };

    setTableTransform(now);
    drawTable(now);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawScores(cur);
    setTableTransform(now);

    // Short motion trail behind a fast puck
    if (!reduced() && cur.pause === 0) {
      var speed = Math.hypot(cur.puck.vx, cur.puck.vy);
      var lastTrail = trail[trail.length - 1];
      if (!lastTrail || Math.abs(lastTrail.x - puck.x) > 0.01 || Math.abs(lastTrail.y - puck.y) > 0.01) {
        trail.push({ x: puck.x, y: puck.y });
        if (trail.length > 6) trail.shift();
      }
      if (speed > 14) {
        for (var i = 0; i < trail.length - 1; i++) {
          ctx.fillStyle = 'rgba(38,50,56,' + (0.05 + 0.04 * i) + ')';
          ctx.beginPath(); ctx.arc(trail[i].x, trail[i].y, PR * (0.6 + 0.06 * i), 0, Math.PI * 2); ctx.fill();
        }
      }
    } else {
      trail = [];
    }

    // Opponent first, then mine on top
    var order = me === 1 ? [0, 1] : [1, 0];
    order.forEach(function (seat) { drawMallet(mallets[seat].x, mallets[seat].y, seat, seat === me); });
    drawPuck(puck.x, puck.y, cur.pause > 0 && cur.winner === null ? 0.45 : 1, lerp(prevPuckAngle, puckAngle, t));
    drawHits(now);

    drawGoalMessage(now);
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
    var fxActive = goalFx && now - goalFx.start < GOAL_FX_MS;
    // Keep animating while the game runs, a goal message is up or the player is dragging.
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
      trail = [];
      hits = [];
      shake = null;
      puckAngle = prevPuckAngle = 0;
      drag = null;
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
        trail = [];
        hits = [];
        shake = null;
        prevPuckAngle = puckAngle;
        curSnap = snap;
        curAt = now;
      } else if (snap.tick !== curSnap.tick || snap.winner !== curSnap.winner) {
        // spin is the speed of the puck's edge (units per tick), so it turns spin / PR radians a tick
        prevPuckAngle = puckAngle;
        puckAngle += (snap.puck.spin / PR) * Math.min(3, Math.max(0, snap.tick - curSnap.tick));
        var goals = snap.scores[0] + snap.scores[1];
        if (goals > curSnap.scores[0] + curSnap.scores[1]) {
          var scorer = snap.lastGoal ? snap.lastGoal.by : (snap.scores[0] > curSnap.scores[0] ? 0 : 1);
          goalFx = { start: now, scorer: scorer };
          trail = [];
          if (window.GNSfx && typeof window.GNSfx.play === 'function') {
            window.GNSfx.play('goal');
          }
          if (window.GNHaptics && me !== null) {
            try { window.GNHaptics.play(scorer === me ? 'card' : 'invalid'); } catch (e) { /* optional */ }
          }
          // The puck jumps to the serve spot: don't slide it across the table.
          prevSnap = Object.assign({}, curSnap, { puck: snap.puck });
        } else {
          if (curSnap.pause === 0 && snap.pause === 0) {
            var dv = Math.hypot(snap.puck.vx - curSnap.puck.vx, snap.puck.vy - curSnap.puck.vy);
            if (dv > 2.0) {
              var strength = Math.max(0.2, Math.min(1, dv / 28));
              var hitThresh = PR + MR + 42;
              var d0 = Math.min(
                Math.hypot(snap.puck.x - snap.m[0].x, snap.puck.y - snap.m[0].y),
                Math.hypot(curSnap.puck.x - curSnap.m[0].x, curSnap.puck.y - curSnap.m[0].y)
              );
              var d1 = Math.min(
                Math.hypot(snap.puck.x - snap.m[1].x, snap.puck.y - snap.m[1].y),
                Math.hypot(curSnap.puck.x - curSnap.m[1].x, curSnap.puck.y - curSnap.m[1].y)
              );
              if (d0 <= hitThresh || d1 <= hitThresh) {
                if (window.GNSfx && typeof window.GNSfx.play === 'function') {
                  window.GNSfx.play('hit', { volume: strength });
                }
                var hitSeat = d0 <= d1 ? 0 : 1;
                if (hitSeat === me && window.GNHaptics) {
                  try { window.GNHaptics.play(strength > 0.8 ? 'card' : 'tick'); } catch (e) { /* optional */ }
                }
                var hm = snap.m[hitSeat];
                var hd = Math.hypot(snap.puck.x - hm.x, snap.puck.y - hm.y) || 1;
                var hnx = (snap.puck.x - hm.x) / hd, hny = (snap.puck.y - hm.y) / hd;
                addHit(now, hm.x + hnx * MR, hm.y + hny * MR, hnx, hny, strength, COLORS[hitSeat]);
              } else if (snap.puck.x <= PR + 42 || snap.puck.x >= W - PR - 42 || snap.puck.y <= PR + 42 || snap.puck.y >= L - PR - 42) {
                if (window.GNSfx && typeof window.GNSfx.play === 'function') {
                  window.GNSfx.play('wall', { volume: strength });
                }
                // The nearest rail is the one it hit
                var px = snap.puck.x, py = snap.puck.y;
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
