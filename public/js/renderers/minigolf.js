// Mini golf renderer: canvas course, slingshot aiming, replay of the server-simulated stroke,
// per-hole scorecard. The server sends the whole path (state.lastShot.frames); this file never
// runs physics, it only draws and replays.
(function () {
  'use strict';

  var W = 1000;
  var H = 600;
  var BALL_R = 9;
  var CUP_R = 15;
  var MIN_POWER = 0.03;
  var SCORE_PEEK = 64;
  var SINK_MS = 420;    // the ball dropping into the cup, after the replay
  var SPLASH_MS = 650;  // splash and rings where it went into the water
  // Seat colours follow the player-bar dots (p0..p3), two more for 5-6 players
  var SEAT_COLORS = ['#2b2a27', '#c8a45c', '#d4695a', '#5a9e6f', '#5b7fc4', '#9b6bc4'];

  var STYLES = [
    '.mg-wrap { display:flex; flex-direction:column; align-items:center; gap:6px; width:100%; max-width:1100px; margin:0 auto; box-sizing:border-box; }',
    '.mg-side { display:flex; flex-direction:column; gap:6px; width:100%; min-width:0; }',
    '.mg-hud { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:4px 10px; padding:6px 10px; border-radius:12px; background:var(--surface); border:1px solid var(--border, rgba(0,0,0,.08)); font-size:13px; }',
    '.mg-hole { font-weight:700; font-variant-numeric:tabular-nums; }',
    '.mg-hole small { font-weight:500; color:var(--text-muted); margin-left:6px; }',
    '.mg-turn { font-weight:600; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
    '.mg-turn.mine { color:var(--accent); }',
    '.mg-msg { width:100%; font-size:12px; color:var(--text-muted); min-height:16px; }',
    '.mg-power { width:100%; height:6px; border-radius:999px; background:var(--accent-dim); overflow:hidden; }',
    '.mg-power-fill { height:100%; width:0; border-radius:999px; background:linear-gradient(90deg, #5a9e6f, #c8a45c 60%, #d4695a); }',
    '.mg-canvas { display:block; touch-action:none; border-radius:16px; box-shadow:0 1px 2px rgba(20,40,25,.2), 0 6px 18px rgba(20,40,25,.14); cursor:crosshair; -webkit-user-select:none; user-select:none; }',
    '.mg-score { width:100%; min-width:0; }',
    '.mg-score .pdk-score-wrap { margin:0; }',
    '.mg-score .pdk-score { font-size:12px; }',
    '.mg-score .pdk-score th, .mg-score .pdk-score td { padding:3px 6px; }',
    '.mg-score .mg-cur { box-shadow:inset 0 -2px 0 var(--accent); }',
    '.mg-dot { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:5px; vertical-align:middle; box-shadow:0 0 0 1px rgba(255,255,255,.8), 0 0 0 2px rgba(0,0,0,.15); }',
    // Phone held sideways: course on the left at full height, info column on the right
    '.mg-wrap.sideways { flex-direction:row; align-items:flex-start; justify-content:center; gap:8px; }',
    '.mg-wrap.sideways .mg-side { width:auto; flex:1 1 auto; min-width:180px; max-width:340px; order:2; }',
    '.mg-wrap.tall .mg-side { display:contents; }',
    '.mg-wrap.tall .mg-hud { width:100%; box-sizing:border-box; }',
    '.mg-wrap.tall .mg-score { order:1; }',
    '#gameStage:has(.mg-wrap.tall) .board-wrap { padding-bottom:8px !important; }',
    '.mg-wrap.sideways .mg-hud { flex-direction:column; align-items:flex-start; padding:5px 8px; font-size:12px; }',
    '.mg-wrap.sideways .mg-score .pdk-score { font-size:11px; }',
    '#gameStage:has(.mg-wrap.sideways) .board-wrap { padding-bottom:0 !important; }',
    '#gameStage:has(.mg-wrap.sideways) .player-bar, #gameStage:has(.mg-wrap.sideways) .game-status { display:none !important; }',
  ].join('\n');

  var containerEl = null;
  var wrapEl = null;
  var sideEl = null;
  var hudEl = null;
  var canvas = null;
  var ctx = null;
  var holeEl = null;
  var turnEl = null;
  var msgEl = null;
  var powerFillEl = null;
  var scoreEl = null;
  var scoreHtml = '';

  var myIdx = 0;
  var latest = null;   // newest state from the server
  var shown = null;    // state currently on screen (lags behind while a stroke replays)
  var dispBalls = [];  // balls on screen
  var spins = [];      // per seat: how the ball is turned, a 3x3 rotation matrix (row by row)
  var lastSeq = null;
  var queue = [];
  var replay = null;
  var rafId = null;
  var holeCardOpen = false;
  var idleWaiters = [];
  var message = '';
  var awaiting = false;
  var awaitTimer = null;

  // cssW/cssH: canvas size; rot: course turned a quarter turn; z: zoom onto the hole being drawn
  var view = { rot: false, cssW: 0, cssH: 0, dpr: 1, z: { s: 1, x0: 0, y0: 0, x1: W, y1: H, ox: 0, oy: 0 } };
  var layoutKey = '';
  var drag = null;

  function t(key) { return window._t ? window._t(key) : key; }
  function tf(key) {
    if (window._tf) return window._tf.apply(null, arguments);
    var args = Array.prototype.slice.call(arguments, 1);
    var i = 0;
    return String(t(key)).replace(/%s/g, function () { return args[i++]; });
  }
  var esc = window.escapeHtml;
  var reduced = window.reducedMotion;
  function seatColor(i) { return SEAT_COLORS[i % SEAT_COLORS.length]; }
  function nameOf(i) {
    if (i === myIdx) return t('you');
    return window.getPlayerName ? window.getPlayerName(i) : ('P' + (i + 1));
  }

  // ---- geometry helpers (mirrors games/lib/minigolf-physics.js, drawing only) ----
  function moverIndex(course, shots) {
    var m = course && course.mover;
    if (!m || !m.positions || !m.positions.length) return -1;
    return Math.max(0, Math.floor(shots || 0)) % m.positions.length;
  }
  function moverRect(course, idx) {
    var m = course.mover;
    var p = m.positions[idx];
    return { x: p[0] - m.w / 2, y: p[1] - m.h / 2, w: m.w, h: m.h };
  }

  // ---- world <-> screen ----
  // Tall canvases turn the course a quarter turn (tee at the bottom, play goes up), and every hole is
  // zoomed so its frame and flag just fit; the rough fills whatever is left.
  function fitCourse(course) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    course.boundary.forEach(function (p) {
      if (p[0] < x0) x0 = p[0];
      if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    });
    var m = FRAME_T + 8;
    x0 -= m; y0 -= m; x1 += m; y1 += m;
    // room for the flag, which stands up on the screen
    if (view.rot) x1 = Math.max(x1, course.cup.x + FLAG_H + 8);
    else y0 = Math.min(y0, course.cup.y - FLAG_H - 8);
    var spanW = view.rot ? y1 - y0 : x1 - x0;
    var spanH = view.rot ? x1 - x0 : y1 - y0;
    var s = Math.min(view.cssW / spanW, view.cssH / spanH);
    view.z = { s: s, x0: x0, y0: y0, x1: x1, y1: y1, ox: (view.cssW - spanW * s) / 2, oy: (view.cssH - spanH * s) / 2 };
  }

  function toWorld(px, py) {
    var z = view.z;
    if (view.rot) return { x: z.x1 - (py - z.oy) / z.s, y: (px - z.ox) / z.s + z.y0 };
    return { x: (px - z.ox) / z.s + z.x0, y: (py - z.oy) / z.s + z.y0 };
  }

  function boardWrap() {
    return (containerEl && containerEl.closest && containerEl.closest('.board-wrap')) || containerEl;
  }

  function currentLayoutKey() {
    var bw = containerEl ? boardWrap() : null;
    return window.innerWidth + 'x' + window.innerHeight + ':' + (bw ? bw.clientWidth + ':' + Math.round(bw.getBoundingClientRect().top + (window.scrollY || 0)) : '');
  }

  function busy() {
    return !!(replay || holeCardOpen || queue.length);
  }

  function isMyTurn() {
    if (!shown || busy() || awaiting) return false;
    if (shown.phase === 'over' || (shown.winner !== null && shown.winner !== undefined)) return false;
    var b = shown.balls && shown.balls[myIdx];
    return shown.currentPlayer === myIdx && !!b && !b.done;
  }

  // ---- layout ----
  function resize() {
    if (!canvas || !containerEl) return;
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    // Phone upright: the course gets the full width and the height, the scorecard moves below it
    var tall = !sideways && window.innerHeight > window.innerWidth * 1.15;
    wrapEl.classList.toggle('sideways', sideways);
    wrapEl.classList.toggle('tall', tall);
    var fit = window.boardFit ? window.boardFit(containerEl) : { w: window.innerWidth - 24, h: window.innerHeight - 200 };
    var availW;
    var availH;
    // keep the action bar under the board on screen
    var ga = document.getElementById('gameActions');
    var gaH = (ga && ga.offsetParent) ? ga.offsetHeight + 6 : 0;
    // .board-wrap centres #boardArea vertically, so measure from the wrap's top (the board's own
    // top moves with the board's size)
    var top = Math.max(0, boardWrap().getBoundingClientRect().top + (window.scrollY || 0));
    if (sideways) {
        availW = fit.w - 280 - 8; // the info column takes what the course leaves (nine holes need 280px)
        availH = window.innerHeight - top - 18; // the action bar sits beside the player names here
      } else if (tall) {
        availW = fit.w;
        // SCORE_PEEK: the top of the scorecard stays in view, the rest is a short scroll away
        availH = window.innerHeight - top - hudEl.offsetHeight - 12 - gaH - SCORE_PEEK;
    } else {
      availW = fit.w;
      availH = window.innerHeight - top - (sideEl.offsetHeight || 80) - gaH - 72;
    }
    availW = Math.max(160, availW);
    availH = Math.max(140, availH);
    // The canvas takes the space there is, within the shapes a hole can use
    var rot = !sideways && availH > availW * 1.15;
    view.rot = rot;
    view.cssW = Math.floor(rot ? availW : Math.min(availW, availH * 2.1));
    view.cssH = Math.floor(rot ? Math.min(availH, availW * 1.8) : Math.min(availH, availW * 0.66));
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = view.cssW + 'px';
    canvas.style.height = view.cssH + 'px';
    // Setting the size clears the canvas, so always redraw afterwards
    canvas.width = Math.round(view.cssW * view.dpr);
    canvas.height = Math.round(view.cssH * view.dpr);
    layoutKey = currentLayoutKey();
    draw();
  }

  // ---- drawing ----
  // The still part of a hole (rough, frame, grass, sand, water bed, cup) is painted once into an
  // off-screen canvas; each frame only copies it and adds what moves: glints, flag, gate and balls.
  // Light comes from the top left of the SCREEN, also when the course is turned for a phone.
  var FRAME_T = 16;                 // width of the wooden frame, outside the playing line
  var FLAG_H = 58;
  var LIGHT = { x: 0.55, y: 0.83 }; // direction shadows fall in, on screen
  var still = { key: '', canvas: null, glints: [] };

  // A direction on screen as a direction in the (maybe turned) course
  function screenDir(sx, sy) {
    return view.rot ? { x: -sy, y: sx } : { x: sx, y: sy };
  }

  function applyView(g) {
    var z = view.z;
    var k = view.dpr * z.s;
    var d = view.dpr;
    if (view.rot) g.setTransform(0, -k, k, 0, (z.ox - z.y0 * z.s) * d, (z.x1 * z.s + z.oy) * d);
    else g.setTransform(k, 0, 0, k, (z.ox - z.x0 * z.s) * d, (z.oy - z.y0 * z.s) * d);
  }

  // Same numbers every time for the same hole, so a resize does not reshuffle the scenery
  function seeded(text) {
    var a = 2166136261;
    for (var i = 0; i < text.length; i++) a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var v = Math.imul(a ^ (a >>> 15), 1 | a);
      v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
  }

  function addPoly(g, pts) {
    for (var i = 0; i < pts.length; i++) {
      if (i === 0) g.moveTo(pts[i][0], pts[i][1]);
      else g.lineTo(pts[i][0], pts[i][1]);
    }
    g.closePath();
  }

  function addRound(g, x, y, w, h, r) {
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function addZone(g, z, r) {
    if (typeof z.r === 'number') { g.moveTo(z.x + z.r, z.y); g.arc(z.x, z.y, z.r, 0, Math.PI * 2); }
    else if (r) addRound(g, z.x, z.y, z.w, z.h, r);
    else g.rect(z.x, z.y, z.w, z.h);
  }

  function disc(g, x, y, r) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  function line(g, x1, y1, x2, y2) {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }

  // Canvas shadows ignore the transform, so this is already in screen directions
  function castShadow(g, len, blur, color) {
    var k = view.dpr * view.z.s;
    g.shadowColor = color;
    g.shadowBlur = blur * k;
    g.shadowOffsetX = LIGHT.x * len * k;
    g.shadowOffsetY = LIGHT.y * len * k;
  }

  function noShadow(g) {
    g.shadowColor = 'rgba(0,0,0,0)';
    g.shadowBlur = 0;
    g.shadowOffsetX = 0;
    g.shadowOffsetY = 0;
  }

  // Shade the inside edge of a sunken shape: everything around the shape throws a shadow into it.
  // addShape adds the outline to the current path (several touching pieces merge into one).
  function innerShadow(g, addShape, len, blur, color) {
    var w = canvas.width;
    var h = canvas.height;
    var mask = document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    var mg = mask.getContext('2d');
    mg.fillRect(0, 0, w, h);
    mg.globalCompositeOperation = 'destination-out';
    applyView(mg);
    mg.beginPath();
    addShape(mg);
    mg.fill();
    mg.lineWidth = 1;
    mg.stroke();
    g.save();
    g.beginPath();
    addShape(g);
    g.clip();
    castShadow(g, len, blur, color);
    g.shadowOffsetX += w * 2; // draw the mask itself off the canvas, only its shadow lands here
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(mask, -w * 2, 0);
    g.restore();
  }

  function segDist(x, y, x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len2 = dx * dx + dy * dy || 1;
    var u = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
    return Math.hypot(x - x1 - dx * u, y - y1 - dy * u);
  }

  function insidePoly(pts, x, y) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      if ((pts[i][1] > y) !== (pts[j][1] > y) &&
          x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) inside = !inside;
    }
    return inside;
  }

  // Distance from a point in the rough to the playing line (negative on the course)
  function roomAt(pts, x, y) {
    if (insidePoly(pts, x, y)) return -1;
    var best = Infinity;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i];
      var b = pts[(i + 1) % pts.length];
      best = Math.min(best, segDist(x, y, a[0], a[1], b[0], b[1]));
    }
    return best;
  }

  function paintRough(g, course, rnd) {
    var a = toWorld(0, 0);
    var b = toWorld(view.cssW, view.cssH);
    var x0 = Math.min(a.x, b.x);
    var y0 = Math.min(a.y, b.y);
    var w = Math.abs(a.x - b.x);
    var h = Math.abs(a.y - b.y);
    var i;
    g.fillStyle = '#3f7d46';
    g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
    // big soft patches, then tufts of long grass
    for (i = 0; i < 26; i++) {
      var px = x0 + rnd() * w;
      var py = y0 + rnd() * h;
      var pr = 50 + rnd() * 110;
      var pg = g.createRadialGradient(px, py, 0, px, py, pr);
      var tone = rnd() < 0.5 ? '30,74,42' : '104,158,82';
      pg.addColorStop(0, 'rgba(' + tone + ',0.28)');
      pg.addColorStop(1, 'rgba(' + tone + ',0)');
      g.fillStyle = pg;
      g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }
    var up = screenDir(0, -1);
    var right = screenDir(1, 0);
    var tones = ['rgba(26,66,38,0.45)', 'rgba(120,176,92,0.4)', 'rgba(74,128,66,0.6)'];
    g.lineCap = 'round';
    g.lineWidth = 1.5;
    tones.forEach(function (tone2) {
      g.strokeStyle = tone2;
      g.beginPath();
      var n = Math.min(2200, Math.round((w * h) / 620));
      for (var k = 0; k < n; k++) {
        var tx = x0 + rnd() * w;
        var ty = y0 + rnd() * h;
        for (var s = -1; s <= 1; s++) {
          var len = 5 + rnd() * 5;
          g.moveTo(tx + right.x * s * 1.6, ty + right.y * s * 1.6);
          g.lineTo(tx + right.x * s * 4 + up.x * len, ty + right.y * s * 4 + up.y * len);
        }
      }
      g.stroke();
    });
    // flowers and bushes, only where there is room beside the frame
    var petals = ['#fff8e6', '#ffd86b', '#f4a6a0'];
    for (i = 0; i < 46; i++) {
      var fx = x0 + rnd() * w;
      var fy = y0 + rnd() * h;
      var col = petals[Math.floor(rnd() * 3)];
      if (roomAt(course.boundary, fx, fy) < FRAME_T + 10) continue;
      g.fillStyle = col;
      for (var q = 0; q < 5; q++) disc(g, fx + Math.cos(q * 1.257) * 2.6, fy + Math.sin(q * 1.257) * 2.6, 1.9);
      g.fillStyle = col === '#ffd86b' ? '#b9743a' : '#f0b93c';
      disc(g, fx, fy, 1.6);
    }
    var placed = [];
    for (i = 0; i < 90 && placed.length < 11; i++) {
      var r = 16 + rnd() * 20;
      var bx = x0 + rnd() * w;
      var by = y0 + rnd() * h;
      if (roomAt(course.boundary, bx, by) < r + FRAME_T + 12) continue;
      // keep the flag readable
      if (Math.hypot(bx - course.cup.x, by - course.cup.y) < 90) continue;
      var clash = placed.some(function (o) { return Math.hypot(o.x - bx, o.y - by) < (o.r + r) * 1.15; });
      if (clash) continue;
      placed.push({ x: bx, y: by, r: r });
      paintBush(g, bx, by, r, rnd);
    }
  }

  function paintBush(g, x, y, r, rnd) {
    var li = screenDir(LIGHT.x, LIGHT.y);
    var lobes = [];
    var turn = rnd() * 6;
    for (var i = 0; i < 7; i++) {
      var a = turn + (i * Math.PI * 2) / 7;
      lobes.push([x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * (0.4 + rnd() * 0.12)]);
    }
    lobes.push([x, y, r * 0.66]);
    g.save();
    castShadow(g, r * 0.4, r * 0.35, 'rgba(12,34,18,0.55)');
    g.fillStyle = '#2a5f37';
    g.beginPath();
    lobes.forEach(function (o) { g.moveTo(o[0] + o[2], o[1]); g.arc(o[0], o[1], o[2], 0, Math.PI * 2); });
    g.fill();
    g.restore();
    [['#377a44', 0.16, 0.8], ['#4d9552', 0.34, 0.5], ['#79b765', 0.5, 0.2]].forEach(function (t2) {
      g.fillStyle = t2[0];
      lobes.forEach(function (o) { disc(g, o[0] - li.x * o[2] * t2[1], o[1] - li.y * o[2] * t2[1], o[2] * t2[2]); });
    });
  }

  function polySign(pts) {
    var area = 0;
    for (var i = 0; i < pts.length; i++) {
      var b = pts[(i + 1) % pts.length];
      area += pts[i][0] * b[1] - b[0] * pts[i][1];
    }
    return area > 0 ? 1 : -1;
  }

  // Planks laid outside the playing line: shadow on the rough, lit and dark bevels, grain, joints
  function paintFrame(g, pts) {
    var li = screenDir(LIGHT.x, LIGHT.y);
    var sign = polySign(pts);
    g.lineJoin = 'miter';
    g.miterLimit = 4;
    g.save();
    castShadow(g, 9, 12, 'rgba(10,28,16,0.6)');
    g.beginPath();
    addPoly(g, pts);
    g.strokeStyle = '#7f512b';
    g.lineWidth = FRAME_T * 2;
    g.stroke();
    g.restore();
    g.beginPath();
    addPoly(g, pts);
    g.strokeStyle = '#c28a54';
    g.lineWidth = FRAME_T * 2 - 4;
    g.stroke();
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i];
      var b = pts[(i + 1) % pts.length];
      var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      var ux = (b[0] - a[0]) / len;
      var uy = (b[1] - a[1]) / len;
      var nx = uy * sign;  // away from the course
      var ny = -ux * sign;
      var facing = -(nx * li.x + ny * li.y); // 1: the outer side faces the light
      var along = function (off, trim) {
        line(g, a[0] + ux * trim + nx * off, a[1] + uy * trim + ny * off,
          b[0] - ux * trim + nx * off, b[1] - uy * trim + ny * off);
      };
      g.lineCap = 'butt';
      g.lineWidth = 1;
      g.strokeStyle = 'rgba(110,66,32,0.38)';
      along(5.5, 10);
      along(8.5, 18);
      along(11, 12);
      g.lineWidth = 2;
      g.strokeStyle = facing > 0 ? 'rgba(255,232,190,' + (0.35 + 0.5 * facing) + ')' : 'rgba(84,48,22,' + (0.2 - 0.4 * facing) + ')';
      along(FRAME_T - 3, 0);
      g.strokeStyle = facing > 0 ? 'rgba(84,48,22,' + (0.2 + 0.4 * facing) + ')' : 'rgba(255,232,190,' + (0.3 - 0.5 * facing) + ')';
      along(1.5, 0);
      var parts = Math.max(1, Math.round(len / 130));
      for (var p = 1; p < parts; p++) {
        var jx = a[0] + ux * (len * p) / parts;
        var jy = a[1] + uy * (len * p) / parts;
        g.strokeStyle = 'rgba(74,42,18,0.7)';
        g.lineWidth = 1.6;
        line(g, jx, jy, jx + nx * (FRAME_T - 2), jy + ny * (FRAME_T - 2));
        g.fillStyle = 'rgba(74,42,18,0.65)';
        disc(g, jx + ux * 6 + nx * 7, jy + uy * 6 + ny * 7, 1.5);
        disc(g, jx - ux * 6 + nx * 7, jy - uy * 6 + ny * 7, 1.5);
      }
    }
  }

  function paintGrass(g, pts, rnd) {
    g.fillStyle = '#62ab58';
    g.fillRect(0, 0, W, H);
    // mown stripes: the mower bends the grass one way, then back
    for (var sx = 0; sx < W; sx += 100) {
      var sg = g.createLinearGradient(sx, 0, sx + 50, 0);
      sg.addColorStop(0, 'rgba(176,222,128,0.16)');
      sg.addColorStop(0.5, 'rgba(176,222,128,0.34)');
      sg.addColorStop(1, 'rgba(176,222,128,0.16)');
      g.fillStyle = sg;
      g.fillRect(sx, 0, 50, H);
    }
    g.fillStyle = 'rgba(255,255,255,0.03)';
    for (var sy = 0; sy < H; sy += 100) g.fillRect(0, sy, W, 50);
    // short blades
    g.lineCap = 'round';
    g.lineWidth = 0.9;
    ['rgba(34,92,44,0.24)', 'rgba(206,240,160,0.26)'].forEach(function (tone) {
      g.strokeStyle = tone;
      g.beginPath();
      for (var i = 0; i < 3600; i++) {
        var x = rnd() * W;
        var y = rnd() * H;
        g.moveTo(x, y);
        g.lineTo(x + (rnd() - 0.5) * 5, y + (rnd() - 0.5) * 5);
      }
      g.stroke();
    });
  }

  // Slope: light at the top, dark at the bottom, chevrons pointing the way the ball is pushed
  function paintSlope(g, z, course) {
    var len = Math.hypot(z.ax, z.ay) || 1;
    var ux = z.ax / len;
    var uy = z.ay / len;
    var cx = z.x + z.w / 2;
    var cy = z.y + z.h / 2;
    var half = (Math.abs(ux) * z.w + Math.abs(uy) * z.h) / 2;
    var side = (Math.abs(uy) * z.w + Math.abs(ux) * z.h) / 2;
    var grad = g.createLinearGradient(cx - ux * half, cy - uy * half, cx + ux * half, cy + uy * half);
    grad.addColorStop(0, 'rgba(255,250,190,0.34)');
    grad.addColorStop(0.5, 'rgba(255,250,190,0.04)');
    grad.addColorStop(1, 'rgba(14,58,34,0.34)');
    g.fillStyle = grad;
    g.fillRect(z.x, z.y, z.w, z.h);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255,255,230,0.5)';
    line(g, cx - ux * half - uy * side, cy - uy * half + ux * side, cx - ux * half + uy * side, cy - uy * half - ux * side);
    g.strokeStyle = 'rgba(10,46,26,0.35)';
    line(g, cx + ux * half - uy * side, cy + uy * half + ux * side, cx + ux * half + uy * side, cy + uy * half - ux * side);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = 5;
    var cols = Math.max(1, Math.floor((side * 2) / 90));
    var rows = Math.max(1, Math.floor((half * 2) / 62));
    for (var r = 0; r < rows; r++) {
      var d = -half + ((r + 0.5) * half * 2) / rows;
      for (var c = 0; c < cols; c++) {
        var s = -side + ((c + 0.5) * side * 2) / cols;
        var x = cx + ux * d - uy * s;
        var y = cy + uy * d + ux * s;
        var hidden = (course.bumpers || []).some(function (b) { return Math.hypot(b.x - x, b.y - y) < b.r + 18; });
        if (hidden) continue;
        g.strokeStyle = 'rgba(255,255,240,' + (0.24 + 0.36 * ((r + 1) / rows)) + ')';
        g.beginPath();
        g.moveTo(x - ux * 7 - uy * 13, y - uy * 7 + ux * 13);
        g.lineTo(x + ux * 7, y + uy * 7);
        g.lineTo(x - ux * 7 + uy * 13, y - uy * 7 - ux * 13);
        g.stroke();
      }
    }
  }

  function paintSand(g, z, rnd) {
    var bx = typeof z.r === 'number' ? { x: z.x - z.r, y: z.y - z.r, w: z.r * 2, h: z.r * 2 } : z;
    var shape = function (g2) { addZone(g2, z, 12); };
    // turf lip around the bunker
    g.beginPath();
    shape(g);
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(44,104,50,0.55)';
    g.stroke();
    g.save();
    g.beginPath();
    shape(g);
    g.clip();
    g.fillStyle = '#ecd5a0';
    g.fillRect(bx.x, bx.y, bx.w, bx.h);
    // rake marks
    g.lineWidth = 1.4;
    g.strokeStyle = 'rgba(160,120,62,0.26)';
    for (var d = 10; d < bx.w + bx.h; d += 9) {
      g.beginPath();
      g.arc(bx.x - 30, bx.y + bx.h + 30, d + 30, -Math.PI / 2, 0);
      g.stroke();
    }
    var n = Math.round((bx.w * bx.h) / 13);
    ['rgba(170,128,70,0.55)', 'rgba(255,247,220,0.85)', 'rgba(206,170,108,0.7)'].forEach(function (tone) {
      g.fillStyle = tone;
      for (var i = 0; i < n / 3; i++) {
        var s = 0.9 + rnd() * 1.2;
        g.fillRect(bx.x + rnd() * bx.w, bx.y + rnd() * bx.h, s, s);
      }
    });
    g.restore();
    innerShadow(g, shape, 6, 9, 'rgba(96,62,20,0.75)');
  }

  function paintWater(g, zones) {
    var shape = function (g2) { zones.forEach(function (z) { addZone(g2, z, 0); }); };
    // stone bank
    g.lineJoin = 'round';
    g.beginPath();
    shape(g);
    g.lineWidth = 15;
    g.strokeStyle = 'rgba(38,88,46,0.5)';
    g.stroke();
    g.lineWidth = 10;
    g.strokeStyle = '#b9b4a2';
    g.stroke();
    g.lineWidth = 6;
    g.strokeStyle = '#d8d3c0';
    g.stroke();
    g.fillStyle = '#3d9ac0';
    g.fill();
    g.save();
    g.beginPath();
    shape(g);
    g.clip();
    zones.forEach(function (z) {
      var cx = typeof z.r === 'number' ? z.x : z.x + z.w / 2;
      var cy = typeof z.r === 'number' ? z.y : z.y + z.h / 2;
      var r = typeof z.r === 'number' ? z.r : Math.max(z.w, z.h) / 2;
      var wg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      wg.addColorStop(0, 'rgba(18,88,134,0.6)');
      wg.addColorStop(1, 'rgba(18,88,134,0)');
      g.fillStyle = wg;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    });
    g.restore();
    innerShadow(g, shape, 7, 10, 'rgba(6,42,70,0.8)');
  }

  function paintPlank(g, w) {
    var li = screenDir(LIGHT.x, LIGHT.y);
    g.lineCap = 'round';
    g.save();
    castShadow(g, 8, 7, 'rgba(12,40,20,0.6)');
    g.strokeStyle = '#7f512b';
    g.lineWidth = 11;
    line(g, w[0], w[1], w[2], w[3]);
    g.restore();
    g.strokeStyle = '#c28a54';
    g.lineWidth = 8;
    line(g, w[0], w[1], w[2], w[3]);
    g.strokeStyle = 'rgba(255,232,190,0.75)';
    g.lineWidth = 2;
    line(g, w[0] - li.x * 2.4, w[1] - li.y * 2.4, w[2] - li.x * 2.4, w[3] - li.y * 2.4);
  }

  function paintBumper(g, b) {
    var li = screenDir(LIGHT.x, LIGHT.y);
    g.save();
    castShadow(g, 10, 9, 'rgba(12,40,20,0.6)');
    g.fillStyle = '#8f3427';
    disc(g, b.x, b.y, b.r);
    g.restore();
    // rubber ring lit from the top left, then a painted wooden cap
    var rg = g.createRadialGradient(b.x - li.x * b.r * 0.6, b.y - li.y * b.r * 0.6, b.r * 0.1, b.x, b.y, b.r);
    rg.addColorStop(0, '#ee8a6c');
    rg.addColorStop(0.7, '#cf5540');
    rg.addColorStop(1, '#9c3a2b');
    g.fillStyle = rg;
    disc(g, b.x, b.y, b.r - 1);
    g.save();
    castShadow(g, 2, 2, 'rgba(70,20,10,0.6)');
    g.fillStyle = '#f5e8cf';
    disc(g, b.x, b.y, b.r * 0.6);
    g.restore();
    g.fillStyle = '#cf5540';
    disc(g, b.x, b.y, b.r * 0.24);
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    var mid = Math.atan2(-li.y, -li.x);
    g.arc(b.x, b.y, b.r * 0.82, mid - 0.7, mid + 0.7);
    g.stroke();
  }

  function paintTee(g, tee) {
    g.save();
    castShadow(g, 2, 3, 'rgba(12,40,20,0.5)');
    g.fillStyle = '#2f7048';
    g.beginPath();
    addRound(g, tee.x - 24, tee.y - 24, 48, 48, 9);
    g.fill();
    g.restore();
    // two tee markers on the side away from play
    g.fillStyle = '#fffdf8';
    disc(g, tee.x - 18, tee.y - 17, 2.6);
    disc(g, tee.x - 18, tee.y + 17, 2.6);
  }

  function paintCup(g, cup) {
    var li = screenDir(LIGHT.x, LIGHT.y);
    // the flagstick's shadow on the grass
    g.strokeStyle = 'rgba(12,40,20,0.28)';
    g.lineWidth = 3;
    g.lineCap = 'round';
    line(g, cup.x, cup.y, cup.x + li.x * 34, cup.y + li.y * 34);
    g.fillStyle = 'rgba(30,84,40,0.35)';
    disc(g, cup.x, cup.y, CUP_R + 6);
    g.fillStyle = '#f7f4ea';
    disc(g, cup.x, cup.y, CUP_R + 2);
    // inner wall: the light reaches the side away from it, the rest is deep in the dark
    g.save();
    g.beginPath();
    g.arc(cup.x, cup.y, CUP_R, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#8d7a60';
    disc(g, cup.x, cup.y, CUP_R);
    var hole = g.createRadialGradient(cup.x - li.x * 5, cup.y - li.y * 5, CUP_R * 0.5, cup.x - li.x * 5, cup.y - li.y * 5, CUP_R);
    hole.addColorStop(0, '#0f0d0b');
    hole.addColorStop(0.8, '#1d1813');
    hole.addColorStop(1, 'rgba(50,40,28,0.7)');
    g.fillStyle = hole;
    disc(g, cup.x - li.x * 5, cup.y - li.y * 5, CUP_R);
    g.restore();
  }

  function stillCourse(course, hole) {
    var key = [hole, course.id, view.cssW, view.cssH, view.dpr, view.rot].join('|');
    if (still.key === key) return still.canvas;
    var c = still.canvas || document.createElement('canvas');
    c.width = canvas.width;
    c.height = canvas.height;
    var g = c.getContext('2d');
    var rnd = seeded('golf' + course.id);
    applyView(g);
    paintRough(g, course, rnd);
    paintFrame(g, course.boundary);
    g.save();
    g.beginPath();
    addPoly(g, course.boundary);
    g.clip();
    paintGrass(g, course.boundary, rnd);
    (course.slopes || []).forEach(function (z) { paintSlope(g, z, course); });
    paintTee(g, course.tee);
    (course.sand || []).forEach(function (z) { paintSand(g, z, rnd); });
    if (course.water && course.water.length) paintWater(g, course.water);
    g.restore();
    innerShadow(g, function (g2) { addPoly(g2, course.boundary); }, 7, 9, 'rgba(12,40,20,0.6)');
    paintCup(g, course.cup);
    g.save();
    g.beginPath();
    addPoly(g, course.boundary);
    g.clip();
    (course.walls || []).forEach(function (w) { paintPlank(g, w); });
    (course.bumpers || []).forEach(function (b) { paintBumper(g, b); });
    g.restore();

    still.key = key;
    still.canvas = c;
    still.glints = [];
    (course.water || []).forEach(function (z) {
      var round = typeof z.r === 'number';
      var n = Math.round((round ? z.r * z.r * 3 : z.w * z.h) / 900);
      for (var i = 0; i < n; i++) {
        var a = rnd() * Math.PI * 2;
        var d = Math.sqrt(rnd());
        still.glints.push({
          x: round ? z.x + Math.cos(a) * d * z.r : z.x + rnd() * z.w,
          y: round ? z.y + Math.sin(a) * d * z.r : z.y + rnd() * z.h,
          len: 7 + rnd() * 12, phase: rnd() * 6.28, speed: 0.6 + rnd() * 0.7,
        });
      }
    });
    return c;
  }

  // Light on the water: short wavelets that swell, drift a little and fade
  function drawGlints(course) {
    if (!still.glints.length) return;
    var right = screenDir(1, 0);
    var up = screenDir(0, -1);
    ctx.save();
    ctx.beginPath();
    course.water.forEach(function (z) { addZone(ctx, z, 0); });
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#dff4ff';
    ctx.lineWidth = 2;
    still.glints.forEach(function (w) {
      var s = Math.sin(ambient.clock * w.speed + w.phase);
      var lit = 0.12 + 0.5 * Math.max(0, s);
      var drift = Math.cos(ambient.clock * w.speed * 0.5 + w.phase) * 5;
      var x = w.x + right.x * drift;
      var y = w.y + right.y * drift;
      var l = w.len * (0.75 + 0.25 * s);
      ctx.globalAlpha = lit;
      ctx.beginPath();
      ctx.moveTo(x - right.x * l, y - right.y * l);
      ctx.quadraticCurveTo(x + up.x * 5, y + up.y * 5, x + right.x * l, y + right.y * l);
      ctx.stroke();
    });
    ctx.restore();
  }

  // Moving gate: where it is now, plus faint outlines of where it goes next
  function drawGate(course, mIdx) {
    if (!course.mover || !course.mover.positions) return;
    for (var k = 0; k < course.mover.positions.length; k++) {
      var r = moverRect(course, k);
      if (k === mIdx) continue;
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.setLineDash([]);
    }
    if (mIdx < 0) return;
    var cur = moverRect(course, mIdx);
    var li = screenDir(LIGHT.x, LIGHT.y);
    ctx.fillStyle = 'rgba(12,40,20,0.35)';
    ctx.fillRect(cur.x + li.x * 7, cur.y + li.y * 7, cur.w, cur.h);
    ctx.fillStyle = '#c8452f';
    ctx.fillRect(cur.x, cur.y, cur.w, cur.h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cur.x, cur.y, cur.w, cur.h);
    ctx.clip();
    ctx.strokeStyle = '#fff6e6';
    ctx.lineWidth = 7;
    for (var d = -cur.w; d < cur.h + cur.w; d += 20) line(ctx, cur.x - 4, cur.y + d + cur.w + 4, cur.x + cur.w + 4, cur.y + d - 4);
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#7d2a1c';
    ctx.strokeRect(cur.x, cur.y, cur.w, cur.h);
  }

  // The flag stands up on the screen whichever way the course is turned. It turns see-through when a
  // ball is behind it.
  function drawFlag(course, balls) {
    var cup = course.cup;
    var up = screenDir(0, -1);
    var right = screenDir(1, 0);
    var behind = balls.some(function (b) {
      var u = (b.x - cup.x) * up.x + (b.y - cup.y) * up.y;
      var r = (b.x - cup.x) * right.x + (b.y - cup.y) * right.y;
      return u > CUP_R && u < FLAG_H + BALL_R && r > -BALL_R - 2 && r < 36 + BALL_R;
    });
    ctx.save();
    ctx.globalAlpha = behind ? 0.4 : 1;
    ctx.translate(cup.x, cup.y);
    if (view.rot) ctx.rotate(Math.PI / 2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8f8a80';
    ctx.lineWidth = 4;
    line(ctx, 0, 0, 0, -FLAG_H);
    ctx.strokeStyle = '#fffdf8';
    ctx.lineWidth = 2.4;
    line(ctx, -0.6, 0, -0.6, -FLAG_H);
    // cloth: fixed at the pole, waving more toward its tip
    var wave = function (x) { return Math.sin(x * 0.2 - ambient.clock * 3.2) * 2.6 * (x / 34); };
    var top = -FLAG_H + 2;
    var x;
    ctx.beginPath();
    ctx.moveTo(0, top);
    for (x = 4; x <= 34; x += 5) ctx.lineTo(x, top + x * 0.16 + wave(x));
    for (x = 34; x >= 0; x -= 5) ctx.lineTo(x, top + 21 - x * 0.16 + wave(x));
    ctx.lineTo(0, top + 21);
    ctx.closePath();
    ctx.fillStyle = '#d8402f';
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (x = 0; x < 34; x += 3) {
      var lean = Math.cos(x * 0.2 - ambient.clock * 3.2) * (x / 34);
      ctx.fillStyle = lean > 0 ? 'rgba(80,0,0,' + 0.28 * lean + ')' : 'rgba(255,220,190,' + -0.35 * lean + ')';
      ctx.fillRect(x, top - 4, 3.2, 30);
    }
    ctx.restore();
    ctx.fillStyle = '#f2c75c';
    disc(ctx, 0, -FLAG_H, 3);
    ctx.restore();
  }

  // ---- ambient motion: flag and water ----
  // Runs at ~30 fps while something is happening, slows to a stop AMBIENT_MS after the last event,
  // then no frames are requested until the next one. Off with reduced motion.
  var AMBIENT_MS = 9000;
  var AMBIENT_FADE_MS = 1500;
  var ambient = { clock: 0, last: 0, until: 0, raf: null };

  function advanceAmbient(now) {
    var dt = Math.min(60, Math.max(0, now - ambient.last));
    ambient.last = now;
    if (reduced()) return;
    ambient.clock += (dt / 1000) * Math.max(0, Math.min(1, (ambient.until - now) / AMBIENT_FADE_MS));
  }

  function wake() {
    var now = performance.now();
    ambient.until = now + AMBIENT_MS;
    if (ambient.raf || reduced()) return;
    ambient.last = now;
    ambient.raf = requestAnimationFrame(ambientStep);
  }

  function ambientStep(now) {
    ambient.raf = null;
    if (!canvas || !canvas.isConnected || reduced() || now >= ambient.until) return;
    ambient.raf = requestAnimationFrame(ambientStep);
    // a replay draws its own frames
    if (replay || now - ambient.last < 30) return;
    draw();
  }

  function drawBall(x, y, seat, active) {
    if (active) {
      ctx.beginPath();
      ctx.arc(x, y, BALL_R + 7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,253,248,0.85)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    // wide soft shadow plus the dark spot where it touches the grass
    var li = screenDir(LIGHT.x, LIGHT.y);
    ctx.fillStyle = 'rgba(8,34,16,0.2)';
    disc(ctx, x + li.x * 7, y + li.y * 7, BALL_R + 1.5);
    ctx.fillStyle = 'rgba(8,34,16,0.34)';
    disc(ctx, x + li.x * 3.5, y + li.y * 3.5, BALL_R);
    paintBall(x, y, BALL_R, seat);
  }

  // The ball itself: seat colour, a stripe and two pole spots turned by how far it has rolled, then
  // shading that stays put so it reads as a sphere.
  function paintBall(x, y, rad, seat) {
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = seatColor(seat);
    ctx.fill();
    var m = spins[seat] || SPIN0;
    var k = rad - 1;
    ctx.strokeStyle = 'rgba(255,253,248,0.9)';
    ctx.lineWidth = rad * 0.3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // stripe: the ball's own equator, only the half that faces us
    ctx.beginPath();
    var pen = false;
    for (var i = 0; i <= 28; i++) {
      var a = (i / 28) * Math.PI * 2;
      var cx = Math.cos(a);
      var cy = Math.sin(a);
      if (m[6] * cx + m[7] * cy < 0) { pen = false; continue; }
      var px = x + (m[0] * cx + m[1] * cy) * k;
      var py = y + (m[3] * cx + m[4] * cy) * k;
      if (pen) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      pen = true;
    }
    ctx.stroke();
    // pole spot: whichever pole faces us
    var up = m[8] >= 0 ? 1 : -1;
    ctx.beginPath();
    ctx.arc(x + m[2] * up * k * 0.9, y + m[5] * up * k * 0.9, rad * (0.1 + 0.16 * Math.abs(m[8])), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,253,248,0.9)';
    ctx.fill();
    var li = screenDir(LIGHT.x, LIGHT.y);
    var g = ctx.createRadialGradient(x - li.x * rad * 0.5, y - li.y * rad * 0.5, rad * 0.1, x, y, rad);
    g.addColorStop(0, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#fffdf8';
    ctx.stroke();
  }

  // stripe standing up and slightly turned, so a still ball shows its pattern too
  var SPIN0 = [0.94, 0, 0.34, 0.12, 0.94, -0.33, -0.32, 0.35, 0.88];

  // Rolling without slipping: moving by (dx, dy) turns the ball by distance / radius around the
  // horizontal axis across its path. Rodrigues' formula, applied on top of the current turn.
  function rollBall(seat, dx, dy) {
    var dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return;
    var a = dist / BALL_R;
    var c = Math.cos(a);
    var s = Math.sin(a);
    var ux = -dy / dist; // axis (ux, uy, 0); z points at the viewer
    var uy = dx / dist;
    var q = 1 - c;
    var t00 = c + ux * ux * q, t01 = ux * uy * q, t02 = uy * s;
    var t11 = c + uy * uy * q, t12 = -ux * s;
    var m = spins[seat] || SPIN0;
    var o = new Array(9);
    for (var j = 0; j < 3; j++) {
      o[j] = t00 * m[j] + t01 * m[3 + j] + t02 * m[6 + j];
      o[3 + j] = t01 * m[j] + t11 * m[3 + j] + t12 * m[6 + j];
      o[6 + j] = -t02 * m[j] - t12 * m[3 + j] + c * m[6 + j];
    }
    spins[seat] = o;
  }

  // The ball dropping into the cup: from where it crossed the lip to the middle, sinking (smaller
  // and darker) and cut off by the cup's edge. k runs 0..1.
  function drawSink(cup, from, seat, k) {
    var slide = Math.min(1, k / 0.45);
    slide = 1 - (1 - slide) * (1 - slide);
    var fall = k * k; // free fall: depth grows with time squared
    var x = from.x + (cup.x - from.x) * slide;
    var y = from.y + (cup.y - from.y) * slide;
    var rad = BALL_R * (1 - 0.5 * fall);
    ctx.save();
    ctx.beginPath();
    // the part still over the lip shows, so the clip closes in on the cup as the ball slides in
    ctx.arc(cup.x, cup.y, CUP_R + (1 - slide) * BALL_R * 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = k < 0.75 ? 1 : (1 - k) / 0.25;
    paintBall(x, y, rad, seat);
    ctx.fillStyle = 'rgba(20,18,15,' + (0.7 * fall) + ')';
    ctx.beginPath();
    ctx.arc(x, y, rad + 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // a short glow on the rim
    ctx.globalAlpha = Math.max(0, 1 - k) * 0.9;
    ctx.strokeStyle = '#ffe08a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cup.x, cup.y, CUP_R + 3 + 12 * k, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Water: the ball goes under while drops fly out (up and back down) and rings spread. k runs 0..1.
  function drawSplash(x, y, seat, k) {
    if (k < 0.3) {
      ctx.globalAlpha = 1 - k / 0.3;
      paintBall(x, y, BALL_R * (1 - k), seat);
    }
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#eaf6ff';
    for (var i = 0; i < 3; i++) {
      var rk = (k - i * 0.16) / (1 - i * 0.16);
      if (rk <= 0) continue;
      ctx.globalAlpha = (1 - rk) * 0.85;
      ctx.beginPath();
      ctx.arc(x, y, 6 + 34 * (1 - (1 - rk) * (1 - rk)), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#eaf6ff';
    for (var j = 0; j < 11; j++) {
      var a = j * 2.4; // golden angle: evenly spread without looking regular
      var reach = 14 + (j * 7) % 19;
      var h = 4 * k * (1 - k); // height of the throw, seen from above as a bigger drop
      ctx.globalAlpha = 1 - k * k;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * reach * k * 1.5, y + Math.sin(a) * reach * k * 1.5, 1.4 + 2.4 * h, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function othersOf(shot) { return (shot && shot.others) || []; }

  // Frames until the last ball lies still (a dropping or splashing one needs a moment more)
  function shotFrames(shot) {
    var fps = shot.fps || 30;
    return othersOf(shot).reduce(function (n, o) {
      var tail = o.result === 'holed' ? SINK_MS : o.result === 'water' ? SPLASH_MS : 0;
      return Math.max(n, o.from + o.frames.length / 2 + Math.ceil(tail * fps / 1000));
    }, shot.frames.length / 2);
  }

  function framePos(frames, f) {
    var n = frames.length / 2;
    if (f >= n - 1) return { x: frames[frames.length - 2], y: frames[frames.length - 1] };
    var i = Math.floor(f);
    var u = f - i;
    return {
      x: frames[i * 2] + (frames[i * 2 + 2] - frames[i * 2]) * u,
      y: frames[i * 2 + 1] + (frames[i * 2 + 3] - frames[i * 2 + 1]) * u,
    };
  }

  function draw() {
    if (!ctx || !shown || !Array.isArray(shown.course)) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var course;
    var mIdx;
    if (replay) {
      course = replay.course;
      mIdx = replay.shot.mover;
    } else {
      course = shown.course[shown.holeIndex];
      mIdx = moverIndex(course, shown.holeShots);
    }
    if (!course) return;
    advanceAmbient(performance.now());
    fitCourse(course);
    ctx.drawImage(stillCourse(course, replay ? replay.shot.hole : shown.holeIndex), 0, 0);
    applyView(ctx);
    drawGlints(course);
    drawGate(course, mIdx);
    var onScreen = []; // balls the flag must not hide

    var shooter = replay ? replay.shot.shooter : -1;
    // balls that were hit in this stroke: where they are now
    var knocked = {};
    if (replay) othersOf(replay.shot).forEach(function (o) { knocked[o.seat] = o; });
    var active = (!replay && shown.phase !== 'over') ? shown.currentPlayer : -1;
    for (var i = 0; i < dispBalls.length; i++) {
      var b = dispBalls[i];
      if (!b || b.done || i === shooter || i === active) continue;
      if (knocked[i] && replay.f >= knocked[i].from) {
        var o = knocked[i];
        var end = o.frames.length / 2 - 1;
        var at = framePos(o.frames, Math.max(0, replay.f - o.from));
        var over = replay.f - o.from - end; // frames since it came to its end
        if (o.result === 'holed' && over >= -1) {
          var k = replay.trail ? 1 : Math.min(1, (over + 1) * 1000 / (replay.shot.fps || 30) / SINK_MS);
          if (k < 1) drawSink(course.cup, framePos(o.frames, Math.max(0, end - 1)), i, k);
          continue;
        }
        if (o.result === 'water' && over >= 0) {
          var w = replay.trail ? 1 : Math.min(1, over * 1000 / (replay.shot.fps || 30) / SPLASH_MS);
          if (w < 1) drawSplash(at.x, at.y, i, Math.max(1e-3, w));
          continue;
        }
        drawBall(at.x, at.y, i, false);
        onScreen.push(at);
        continue;
      }
      drawBall(b.x, b.y, i, false);
      onScreen.push(b);
    }
    if (active >= 0 && dispBalls[active] && !dispBalls[active].done) {
      var ab = dispBalls[active];
      if (drag && drag.power > 0) drawAim(ab, drag);
      drawBall(ab.x, ab.y, active, true);
      onScreen.push(ab);
    }
    if (replay) {
      var fr = replay.shot.frames;
      if (replay.trail) {
        // reduced motion: show the path as dots instead of rolling the ball along it
        ctx.fillStyle = 'rgba(255,253,248,0.7)';
        for (var j = 0; j < fr.length; j += 6) {
          ctx.beginPath();
          ctx.arc(fr[j], fr[j + 1], 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      var p = framePos(fr, replay.f);
      var last = fr.length / 2 - 1;
      // a holed ball's last frame is the middle of the cup: the drop itself starts one frame earlier
      var sinking = replay.shot.result === 'holed' && replay.f >= (replay.trail ? last : last - 1);
      // other balls may roll on after the struck one is done: its drop or splash runs from its own end
      var gone = replay.f > last && !replay.trail ? Math.min(1, (replay.f - last) * 1000 / (replay.shot.fps || 30) / SINK_MS) : 0;
      var tail = Math.max(replay.tail, gone);
      if (tail > 0 && replay.shot.result === 'water') { if (tail < 1) drawSplash(p.x, p.y, shooter, tail); }
      else if (!sinking) drawBall(p.x, p.y, shooter, false);
      else if (!replay.trail && tail < 1) drawSink(course.cup, framePos(fr, Math.max(0, last - 1)), shooter, tail);
      onScreen.push(p);
    }
    drawFlag(course, onScreen);
  }

  function drawAim(ball, d) {
    var len = 30 + d.power * 210;
    var ex = ball.x + Math.cos(d.angle) * len;
    var ey = ball.y + Math.sin(d.angle) * len;
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,253,248,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ball.x, ball.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,253,248,0.9)';
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(d.angle) * 10, ey + Math.sin(d.angle) * 10);
    ctx.lineTo(ex + Math.cos(d.angle + 2.5) * 10, ey + Math.sin(d.angle + 2.5) * 10);
    ctx.lineTo(ex + Math.cos(d.angle - 2.5) * 10, ey + Math.sin(d.angle - 2.5) * 10);
    ctx.closePath();
    ctx.fill();
    // power ring around the ball
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * d.power);
    ctx.strokeStyle = d.power > 0.8 ? '#d4695a' : (d.power > 0.5 ? '#c8a45c' : '#fffdf8');
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  // ---- HUD and scorecard ----
  function shotMessage(shot) {
    if (!shot) return '';
    var who = nameOf(shot.shooter);
    var own = ownMessage(shot, who);
    var knocks = othersOf(shot).filter(function (o) { return o.result !== 'stop'; }).map(function (o) {
      return o.result === 'holed' ? tf('mg_msg_knocked_in', who, nameOf(o.seat)) : tf('mg_msg_knocked_out', nameOf(o.seat));
    });
    return (own ? [own] : []).concat(knocks).join(' · ');
  }

  function ownMessage(shot, who) {
    if (shot.result === 'holed') return shot.strokes === 1 ? tf('mg_msg_ace', who) : tf('mg_msg_holed', who, shot.strokes);
    if (shot.pickedUp) return tf('mg_msg_pickup', who);
    if (shot.result === 'water') return tf('mg_msg_water', who);
    if (shot.result === 'out') return tf('mg_msg_out', who);
    return '';
  }

  function scorecardHtml(st) {
    var holes = st.course.length;
    var scores = st.scores || [];
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th class="pdk-name">' + esc(t('mg_tbl_player')) + '</th>';
    for (var c = 0; c < holes; c++) {
      h += '<th class="pdk-num' + (c === st.holeIndex && st.phase !== 'over' ? ' mg-cur' : '') + '">' + (c + 1) + '</th>';
    }
    h += '<th class="pdk-num">' + esc(t('mg_tbl_total')) + '</th></tr></thead><tbody>';
    h += '<tr><td class="pdk-name">' + esc(t('mg_tbl_par')) + '</td>';
    var parSum = 0;
    for (var p = 0; p < holes; p++) { h += '<td class="pdk-num">' + st.course[p].par + '</td>'; parSum += st.course[p].par; }
    h += '<td class="pdk-num">' + parSum + '</td></tr>';
    for (var i = 0; i < scores.length; i++) {
      var row = scores[i] || [];
      var tot = 0;
      var parPlayed = 0;
      h += '<tr' + (i === myIdx ? ' class="me"' : '') + '><td class="pdk-name"><span class="mg-dot" style="background:' + seatColor(i) + '"></span>' + esc(nameOf(i)) + '</td>';
      for (var k = 0; k < holes; k++) {
        var v = row[k];
        if (typeof v === 'number') { tot += v; parPlayed += st.course[k].par; }
        h += '<td class="pdk-num">' + (typeof v === 'number' ? v : '') + '</td>';
      }
      var diff = tot - parPlayed;
      var diffStr = parPlayed ? ' <small>(' + (diff > 0 ? '+' + diff : diff === 0 ? 'E' : diff) + ')</small>' : '';
      h += '<td class="pdk-num pdk-total">' + tot + diffStr + '</td></tr>';
    }
    return h + '</tbody></table></div>';
  }

  function updateDom() {
    if (!shown || !Array.isArray(shown.course) || !holeEl) return;
    var hIdx = Math.min(shown.holeIndex || 0, shown.course.length - 1);
    var course = shown.course[hIdx];
    holeEl.innerHTML = esc(tf('mg_hole_n', hIdx + 1, shown.course.length)) + '<small>' + esc(tf('mg_par', course.par)) + '</small>';
    var turn = '';
    var mine = false;
    if (shown.phase === 'over') turn = t('game_over');
    else if (shown.currentPlayer >= 0) {
      var b = shown.balls[shown.currentPlayer];
      var strokeNo = (b ? b.strokes : 0) + 1;
      mine = shown.currentPlayer === myIdx;
      turn = (mine ? t('mg_your_turn') : tf('mg_their_turn', nameOf(shown.currentPlayer))) + ' · ' + tf('mg_stroke', strokeNo);
    }
    // while a stroke replays the turn line would describe the state before it: leave it empty
    turnEl.textContent = busy() ? '' : turn;
    turnEl.classList.toggle('mine', mine && !busy());
    msgEl.textContent = message || (mine && !busy() ? t('mg_aim_hint') : '');
    var html = scorecardHtml(shown);
    if (html !== scoreHtml) {
      scoreHtml = html;
      scoreEl.innerHTML = html;
    }
  }

  function setPower(p) {
    if (powerFillEl) powerFillEl.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
  }

  // ---- replay queue ----
  function flushIdle() {
    if (busy()) return;
    var list = idleWaiters.splice(0);
    for (var i = 0; i < list.length; i++) {
      try { list[i](); } catch (e) { /* ignore */ }
    }
  }

  function whenIdle(cb) {
    if (typeof cb !== 'function') return;
    if (!busy()) { cb(); return; }
    idleWaiters.push(cb);
  }

  function showHoleCard(st, done) {
    var c = st.course[st.holeIndex];
    if (!c) { if (done) done(); return; }
    var title = tf('mg_hole_card', st.holeIndex + 1, c.par);
    holeCardOpen = true;
    var close = function () {
      if (!holeCardOpen) return;
      holeCardOpen = false;
      if (done) done();
    };
    if (window.Motion && window.Motion.announce) {
      window.Motion.announce(title, { icon: '⛳', ms: 1400, onClose: close });
    } else {
      setTimeout(close, 1400);
    }
  }

  function settle() {
    wake();
    shown = latest;
    dispBalls = (latest.balls || []).map(function (b) { return Object.assign({}, b); });
    updateDom();
    draw();
    flushIdle();
  }

  function extractBounces(frames) {
    var out = [];
    if (!Array.isArray(frames) || frames.length < 6) return out;
    var n = frames.length / 2;
    for (var k = 1; k < n - 1; k++) {
      var dx0 = frames[k * 2] - frames[(k - 1) * 2];
      var dy0 = frames[k * 2 + 1] - frames[(k - 1) * 2 + 1];
      var dx1 = frames[(k + 1) * 2] - frames[k * 2];
      var dy1 = frames[(k + 1) * 2 + 1] - frames[k * 2 + 1];
      var sp0 = Math.hypot(dx0, dy0);
      var sp1 = Math.hypot(dx1, dy1);
      if (sp0 > 1.5 && sp1 > 1.0) {
        var dot = (dx0 * dx1 + dy0 * dy1) / (sp0 * sp1);
        if (dot < 0.88) {
          out.push({ f: k, volume: Math.max(0.2, Math.min(1, sp0 / 22)) });
        }
      }
    }
    return out;
  }

  function pump() {
    if (replay || holeCardOpen) return;
    var entry = queue.shift();
    if (!entry) { settle(); return; }
    var shot = entry.shot;
    var course = entry.state.course && entry.state.course[shot.hole];
    if (!course || !Array.isArray(shot.frames) || shot.frames.length < 2) { finish(entry); return; }
    var nFrames = shotFrames(shot);
    var fps = shot.fps || 30;
    var shotPow = Math.max(0.2, Math.min(1, Number(shot.power) || 0.5));
    if (window.GNSfx && typeof window.GNSfx.play === 'function') {
      window.GNSfx.play('hit', { volume: shotPow });
    }
    if (window.GNHaptics && shot.shooter === myIdx) {
      try { window.GNHaptics.play('tick'); } catch (e) {}
    }
    replay = {
      entry: entry,
      shot: shot,
      course: course,
      f: 0,
      start: performance.now(),
      dur: reduced() ? 700 : Math.max(200, (nFrames - 1) * 1000 / fps),
      tail: 0, // 0..1 through the drop / splash that follows the rolling
      tailMs: reduced() ? 0 : (shot.result === 'holed' ? SINK_MS : (shot.result === 'water' ? SPLASH_MS : 0)),
      trail: reduced(),
      bounces: reduced() ? [] : extractBounces(shot.frames),
      bounceIdx: 0,
      hits: reduced() ? [] : (shot.hits || []).slice(),
    };
    if (replay.trail) replay.f = nFrames - 1;
    message = '';
    updateDom();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(step);
  }

  // roll along every recorded point passed since the last draw, so bounces turn the ball correctly
  function rollAlong(seat, frames, from, to) {
    var before = framePos(frames, from);
    var last = Math.min(Math.floor(to), frames.length / 2 - 1);
    for (var i = Math.floor(from) + 1; i <= last; i++) {
      var at = { x: frames[i * 2], y: frames[i * 2 + 1] };
      rollBall(seat, at.x - before.x, at.y - before.y);
      before = at;
    }
    var here = framePos(frames, to);
    rollBall(seat, here.x - before.x, here.y - before.y);
  }

  function step(now) {
    rafId = null;
    if (!replay) return;
    var nFrames = shotFrames(replay.shot);
    var u = Math.max(0, Math.min(1, (now - replay.start) / replay.dur));
    if (!replay.trail) {
      var f0 = replay.f;
      replay.f = u * (nFrames - 1);
      rollAlong(replay.shot.shooter, replay.shot.frames, f0, replay.f);
      othersOf(replay.shot).forEach(function (o) { rollAlong(o.seat, o.frames, Math.max(0, f0 - o.from), Math.max(0, replay.f - o.from)); });
    }
    if (u >= 1 && replay.tailMs) {
      if (!replay.tail && replay.shot.result === 'water' && window.GNSfx && typeof window.GNSfx.play === 'function') {
        window.GNSfx.play('whoosh', { volume: 0.7 });
      }
      replay.tail = Math.min(1, Math.max(1e-3, (now - replay.start - replay.dur) / replay.tailMs));
    }
    while (replay.bounces && replay.bounceIdx < replay.bounces.length && replay.f >= replay.bounces[replay.bounceIdx].f) {
      var bEv = replay.bounces[replay.bounceIdx++];
      if (window.GNSfx && typeof window.GNSfx.play === 'function') {
        window.GNSfx.play('wall', { volume: bEv.volume });
      }
    }
    while (replay.hits.length && replay.f >= replay.hits[0].f) {
      var knock = replay.hits.shift();
      if (knock.v > 12 && window.GNSfx && typeof window.GNSfx.play === 'function') {
        window.GNSfx.play('hit', { volume: Math.max(0.15, Math.min(1, knock.v / 500)) });
      }
    }
    draw();
    if (u < 1 || (replay.tailMs && replay.tail < 1)) { rafId = requestAnimationFrame(step); return; }
    var entry = replay.entry;
    replay = null;
    finish(entry);
  }

  function finish(entry) {
    shown = entry.state;
    dispBalls = (entry.state.balls || []).map(function (b) { return Object.assign({}, b); });
    message = shotMessage(entry.shot);
    if (entry.shot && (entry.shot.result === 'holed' || othersOf(entry.shot).some(function (o) { return o.result === 'holed'; }))) {
      if (window.GNSfx && typeof window.GNSfx.play === 'function') {
        window.GNSfx.play('score');
      }
      if (window.GNHaptics && entry.shot.shooter === myIdx) {
        try { window.GNHaptics.play('card'); } catch (e) {}
      }
    }
    if (entry.shot.holeDone && entry.state.phase !== 'over') {
      draw();
      updateDom();
      showHoleCard(entry.state, function () { message = ''; pump(); });
      return;
    }
    pump();
  }

  function resetAll() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (ambient.raf) cancelAnimationFrame(ambient.raf);
    ambient.raf = null;
    replay = null;
    queue = [];
    holeCardOpen = false;
    idleWaiters = [];
    drag = null;
    message = '';
    awaiting = false;
    clearTimeout(awaitTimer);
    setPower(0);
  }

  // ---- input: drag back from anywhere (a slingshot), release to strike ----
  function localPoint(e) {
    var r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function maxDragPx() {
    return Math.max(90, Math.min(220, 0.4 * Math.min(view.cssW, view.cssH)));
  }

  function updateDrag(e) {
    var p = localPoint(e);
    var a = toWorld(drag.sx, drag.sy);
    var b = toWorld(p.x, p.y);
    var dpx = Math.hypot(p.x - drag.sx, p.y - drag.sy);
    drag.power = Math.min(1, dpx / maxDragPx());
    drag.angle = Math.atan2(a.y - b.y, a.x - b.x);
    setPower(drag.power);
  }

  function onDown(e) {
    if (!isMyTurn() || drag) return;
    e.preventDefault();
    wake();
    var p = localPoint(e);
    drag = { id: e.pointerId, sx: p.x, sy: p.y, power: 0, angle: 0 };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }

  function onMove(e) {
    wake();
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    updateDrag(e);
    draw();
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    setPower(0);
    if (e.type === 'pointerup' && d.power >= MIN_POWER && isMyTurn()) {
      awaiting = true;
      clearTimeout(awaitTimer);
      // if the server refuses the stroke, give the controls back
      awaitTimer = setTimeout(function () { awaiting = false; updateDom(); }, 4000);
      if (typeof window.makeGameMove === 'function') {
        window.makeGameMove({ type: 'shot', angle: d.angle, power: Math.round(Math.max(0.02, d.power) * 1000) / 1000 });
      }
    }
    updateDom();
    draw();
  }

  function init(container) {
    resetAll();
    containerEl = container;
    latest = null;
    shown = null;
    dispBalls = [];
    spins = [];
    lastSeq = null;
    scoreHtml = '';
    if (window.injectStylesOnce) window.injectStylesOnce('mg-styles', STYLES);
    container.innerHTML =
      '<div class="mg-wrap">' +
        '<canvas class="mg-canvas"></canvas>' +
        '<div class="mg-side">' +
          '<div class="mg-hud"><span class="mg-hole"></span><span class="mg-turn"></span>' +
            '<div class="mg-power"><div class="mg-power-fill"></div></div>' +
            '<div class="mg-msg"></div></div>' +
          '<div class="mg-score"></div>' +
        '</div>' +
      '</div>';
    wrapEl = container.querySelector('.mg-wrap');
    sideEl = container.querySelector('.mg-side');
    hudEl = container.querySelector('.mg-hud');
    canvas = container.querySelector('.mg-canvas');
    ctx = canvas.getContext('2d');
    holeEl = container.querySelector('.mg-hole');
    turnEl = container.querySelector('.mg-turn');
    msgEl = container.querySelector('.mg-msg');
    powerFillEl = container.querySelector('.mg-power-fill');
    scoreEl = container.querySelector('.mg-score');
    // HUD above the course on desktop/portrait reads better: move the side block first
    wrapEl.insertBefore(sideEl, canvas);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    if (window._mgResize) window.removeEventListener('resize', window._mgResize);
    window._mgResize = function () { resize(); };
    window.addEventListener('resize', window._mgResize);
    // The stage settles after the first render (waiting room closing, action bar appearing):
    // measure again whenever the board area changes size or moves
    if (window._mgObserver) window._mgObserver.disconnect();
    window._mgObserver = null;
    if (typeof ResizeObserver === 'function') {
      window._mgObserver = new ResizeObserver(function () {
        if (canvas && currentLayoutKey() !== layoutKey) resize();
      });
      window._mgObserver.observe(boardWrap());
      var stage = document.getElementById('gameStage');
      if (stage) window._mgObserver.observe(stage);
    }
  }

  function render(state, container, playerIndex) {
    if (!canvas || !container.contains(canvas)) init(container);
    myIdx = typeof playerIndex === 'number' ? playerIndex : 0;
    if (!state || !Array.isArray(state.course) || !state.course.length || !Array.isArray(state.balls)) return;
    latest = state;
    wake();
    var seq = state.shotSeq || 0;

    if (lastSeq === null || seq < lastSeq) {
      // first render after joining / reconnecting, or a restarted game: no replay
      resetAll();
      lastSeq = seq;
      shown = state;
      dispBalls = state.balls.map(function (b) { return Object.assign({}, b); });
      // a game that is just starting announces hole 1
      if (seq === 0) showHoleCard(state, function () { pump(); });
      updateDom();
      resize();
      return;
    }

    if (currentLayoutKey() !== layoutKey) resize();

    if (seq > lastSeq) {
      lastSeq = seq;
      awaiting = false;
      clearTimeout(awaitTimer);
      if (state.lastShot && state.lastShot.seq === seq) queue.push({ state: state, shot: state.lastShot });
      pump();
      return;
    }

    if (!busy()) {
      shown = state;
      dispBalls = state.balls.map(function (b) { return Object.assign({}, b); });
      updateDom();
      draw();
    }
  }

  window.gameRenderers = window.gameRenderers || new Map();
  // 迷你高尔夫结算：名次 | 玩家 | 每洞杆数 | 总杆（沿用 pdk-score 样式）
  function resultTable(state, r) {
    var course = Array.isArray(state.course) ? state.course : [];
    var scores = state.scores || [];
    var tot = scores.map(function(row) { return (row || []).reduce(function(a, b) { return a + (b || 0); }, 0); });
    var order = tot.map(function(_, i) { return i; }).sort(function(a, b) { return tot[a] - tot[b] || a - b; });
    var parSum = course.reduce(function(a, c) { return a + (c.par || 0); }, 0);
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + r.t('mg_tbl_rank') + '</th><th class="pdk-name">' + r.t('mg_tbl_player') + '</th>';
    course.forEach(function(_, k) { h += '<th class="pdk-num">' + (k + 1) + '</th>'; });
    h += '<th class="pdk-num">' + r.t('mg_tbl_total') + '</th></tr></thead><tbody>';
    h += '<tr><td></td><td class="pdk-name">' + r.t('mg_tbl_par') + '</td>';
    course.forEach(function(c) { h += '<td class="pdk-num">' + c.par + '</td>'; });
    h += '<td class="pdk-num">' + parSum + '</td></tr>';
    order.forEach(function(i) {
      var rank = 1 + tot.filter(function(v) { return v < tot[i]; }).length;
      var diff = tot[i] - parSum;
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '><td>' + (r.winners.indexOf(i) >= 0 ? '🏆' : rank) + '</td>' + r.nameCell(i, r.winners.indexOf(i) >= 0);
      course.forEach(function(_, k) { var v = (scores[i] || [])[k]; h += '<td class="pdk-num">' + (typeof v === 'number' ? v : '') + '</td>'; });
      h += '<td class="pdk-num pdk-total">' + tot[i] + ' <small class="' + (diff > 0 ? 'neg' : diff < 0 ? 'pos' : '') + '">(' + (diff > 0 ? '+' + diff : diff === 0 ? 'E' : diff) + ')</small></td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  // Ties share the win: state.winners lists every seat on the lowest total
  function result(state, r) {
    if (Array.isArray(state.scores)) return { outcome: r.outcome(), html: r.tieLine('mg_result_tie') + resultTable(state, r) };
  }

  window.gameRenderers.set('minigolf', { result: result, init: init, render: render, whenIdle: whenIdle });
})();
