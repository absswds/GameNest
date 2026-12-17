// Flight Chess v12 — queued hop-by-hop, jump, flight, launch, capture, and dice roll animations
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  // Player colors: red, green, blue, yellow
  var CO  = ['#e63535','#22b06b','#3a7ee0','#e8b81c'];
  var COL = ['#fbe4e4','#dff5ec','#e2edfb','#faf2cf']; // light base panel bg
  var COD = ['#b71f1f','#177a48','#1d5bb0','#b08810']; // dark accent

  var SZ=15, PP=4;
  // Main track: 52 cells. Player p enters at index p*13. Cell color = index % 4.
  var TK=[
    [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,6],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],
    [14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],
    [6,14],[6,13],[6,12],[6,11],[6,10],[6,9],[6,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],
    [0,6],[1,6],[2,6],[3,6],[4,6],[5,6],[6,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0]
  ];
  // Home stretch: 6 cells each, from arm edge inward to center (matches travel direction)
  var HM=[
    [7,1],[7,2],[7,3],[7,4],[7,5],[7,6],       // p0 red  — left arm → center
    [13,7],[12,7],[11,7],[10,7],[9,7],[8,7],    // p1 green — bottom arm → center
    [7,13],[7,12],[7,11],[7,10],[7,9],[7,8],    // p2 blue  — right arm → center
    [1,7],[2,7],[3,7],[4,7],[5,7],[6,7]         // p3 yellow— top arm → center
  ];
  var BS=[{r:0,c:9},{r:9,c:9},{r:9,c:0},{r:0,c:0}]; // base corners: red,green,blue,yellow
  var LAUNCH=[0,13,26,39];          // launch cell index of each player (own color)
  var FLY_STEP=8, FLY_ADV=24;       // must match games/flightchess.js
  var HOME_ARROW=['▶','▲','◀','▼'];

  var cvs,ctx,W,cnt,wasConnected = false,lastPi = null,lastWr = null;
  var latestState = null;
  var displayState = null;
  var prevSnap = null;
  var idleWaiters = [];
  var idleTimer = null;

  var anim = {
    running: false,
    rafId: null,
    queue: [],
    cur: null,
    pickup: null,
    pickupRaf: null,
    dice: null,       // { player, face, final, rolling, scale, rot, lastRenderedStep }
    mover: null,      // { player, plane, x, y, scaleX, scaleY, trail }
    captures: []      // [{ player, plane, x, y, scale, rot }]
  };

  function isReduced() {
    if (window.Motion && window.Motion.reduced && window.Motion.reduced()) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function isBusy() {
    return anim.running || !!anim.cur || anim.queue.length > 0;
  }

  function clearIdleTimer() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function clearIdle() {
    clearIdleTimer();
    idleWaiters = [];
  }

  function flushIdleWaiters() {
    idleTimer = null;
    if (isBusy()) return;
    var list = idleWaiters.slice();
    idleWaiters = [];
    for (var i = 0; i < list.length; i++) {
      try { list[i](); } catch (e) {}
    }
  }

  function scheduleIdleFlush() {
    clearIdleTimer();
    if (idleWaiters.length === 0) return;
    idleTimer = setTimeout(flushIdleWaiters, 500);
  }

  function cloneState(s) {
    if (!s) return null;
    var c = Object.assign({}, s);
    if (s.players) {
      c.players = s.players.map(function(p) {
        return p ? Object.assign({}, p, { planes: p.planes ? p.planes.slice() : [] }) : p;
      });
    }
    return c;
  }

  function snapOf(s) {
    if (!s) return null;
    return {
      rollCount: s.rollCount || 0,
      moveCount: s.moveCount || 0,
      lastMoveSeq: s.lastMove ? s.lastMove.seq : 0,
      hasRolled: !!s.hasRolled,
      dice: s.dice,
      currentPlayer: s.currentPlayer,
      planes: (s.players || []).map(function(p) { return p && p.planes ? p.planes.slice() : []; })
    };
  }

  function cellSize(){return W/SZ;}
  function gp(gx,gy){var cs=cellSize();return{x:gx*cs+cs/2,y:gy*cs+cs/2};}
  function rr(x,y,w,h,r){r=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.arcTo(x+w,y,x+w,y+r,r);ctx.lineTo(x+w,y+h-r);ctx.arcTo(x+w,y+h,x+w-r,y+h,r);ctx.lineTo(x+r,y+h);ctx.arcTo(x,y+h,x,y+h-r,r);ctx.lineTo(x,y+r);ctx.arcTo(x,y,x+r,y,r);ctx.closePath();}
  function tile(gx,gy,color,gap){var cs=cellSize(),g=gap!=null?gap:cs*.07;ctx.fillStyle=color;ctx.beginPath();rr(gx*cs+g,gy*cs+g,cs-2*g,cs-2*g,cs*.24);ctx.fill();}
  function homeTile(gx,gy,color){var cs=cellSize(),g=cs*.18;ctx.fillStyle=color;ctx.beginPath();rr(gx*cs+g,gy*cs+g,cs-2*g,cs-2*g,cs*.28);ctx.fill();ctx.strokeStyle='rgba(255,255,255,0.6)';ctx.lineWidth=cs*.04;ctx.beginPath();rr(gx*cs+g,gy*cs+g,cs-2*g,cs-2*g,cs*.28);ctx.stroke();}

  function stopPickup() {
    anim.pickup = null;
    if (anim.pickupRaf) {
      cancelAnimationFrame(anim.pickupRaf);
      anim.pickupRaf = null;
    }
  }

  function startPickup(pli, planeIdx) {
    stopPickup();
    anim.pickup = { pli: pli, plane: planeIdx, scale: 1.0, start: performance.now() };
    function pTick(now) {
      if (!anim.pickup || (wasConnected && (!cnt || !cnt.isConnected))) {
        stopPickup();
        return;
      }
      var t = Math.min(Math.max(0, now - anim.pickup.start) / 140, 1);
      t = 1 - Math.pow(1 - t, 3);
      anim.pickup.scale = 1.0 + 0.2 * t;
      var st = displayState || latestState;
      if (st) doRender(st, lastPi != null ? lastPi : parseInt(sessionStorage.getItem('playerIndex')), st.winner);
      if (t < 1 && anim.pickup) {
        anim.pickupRaf = requestAnimationFrame(pTick);
      } else {
        anim.pickupRaf = null;
      }
    }
    anim.pickupRaf = requestAnimationFrame(pTick);
  }

  function startAnim() {
    clearIdleTimer();
    if (anim.running) return;
    anim.running = true;
    animTick();
  }

  function stopAnim() {
    anim.running = false;
    anim.cur = null;
    anim.dice = null;
    anim.mover = null;
    anim.captures = [];
    if (anim.rafId) {
      cancelAnimationFrame(anim.rafId);
      anim.rafId = null;
    }
    stopPickup();
  }

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function beginEvent(ev) {
    if (ev.type === 'dice') {
      anim.dice = {
        player: ev.player,
        face: ev.final,
        final: ev.final,
        rolling: !isReduced(),
        scale: 1,
        rot: 0,
        lastRenderedStep: -2
      };
      ev.step = -1;
    } else if (ev.type === 'launch') {
      var fromP = getPlanePos(ev.player, ev.plane, -1);
      anim.mover = { player: ev.player, plane: ev.plane, x: fromP.x, y: fromP.y, scaleX: 0.9, scaleY: 0.9, trail: [] };
    } else if (ev.type === 'walk') {
      var startP = getPlanePos(ev.player, ev.plane, ev.path[0]);
      anim.mover = { player: ev.player, plane: ev.plane, x: startP.x, y: startP.y, scaleX: 1, scaleY: 1, trail: [] };
    } else if (ev.type === 'jump' || ev.type === 'flight') {
      var fp = getPlanePos(ev.player, ev.plane, ev.from);
      anim.mover = { player: ev.player, plane: ev.plane, x: fp.x, y: fp.y, scaleX: 1, scaleY: 1, trail: [] };
    } else if (ev.type === 'squash') {
      var sp = getPlanePos(ev.player, ev.plane, ev.pos);
      anim.mover = { player: ev.player, plane: ev.plane, x: sp.x, y: sp.y, scaleX: 1, scaleY: 1, trail: [] };
    } else if (ev.type === 'capture') {
      anim.captures = ev.items.map(function(c) {
        var cp = getPlanePos(c.player, c.plane, c.from);
        return { player: c.player, plane: c.plane, from: c.from, x: cp.x, y: cp.y, scale: 1, rot: 0 };
      });
    }
  }

  function updateEvent(ev, p) {
    var cs = cellSize();
    if (ev.type === 'dice') {
      if (isReduced()) {
        anim.dice.face = ev.final;
        anim.dice.rolling = false;
        anim.dice.scale = 1;
        anim.dice.rot = 0;
        return;
      }
      // Slowing flicker schedule (~9 steps over 400ms)
      var step = Math.floor((1 - Math.pow(1 - p, 2)) * 9);
      if (step !== ev.step) {
        ev.step = step;
        if (p < 1) {
          var nextFace = 1 + Math.floor(Math.random() * 6);
          if (nextFace === anim.dice.face) nextFace = (nextFace % 6) + 1;
          anim.dice.face = nextFace;
        }
      }
      anim.dice.rolling = p < 1;
      anim.dice.face = p < 1 ? anim.dice.face : ev.final;
      anim.dice.scale = p < 1 ? (1 + 0.08 * Math.sin(p * Math.PI * 4)) : 1.06;
      anim.dice.rot = p < 1 ? Math.sin(p * Math.PI * 6) * 8 : 0;
    } else if (ev.type === 'launch') {
      var a = getPlanePos(ev.player, ev.plane, -1);
      var b = getPlanePos(ev.player, ev.plane, 0);
      var t = easeOutCubic(p);
      var popScale = 0.85 + 0.27 * Math.sin(t * Math.PI) + 0.15 * t;
      anim.mover.x = a.x + (b.x - a.x) * t;
      anim.mover.y = a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * cs * 0.32;
      anim.mover.scaleX = popScale;
      anim.mover.scaleY = popScale;
    } else if (ev.type === 'walk') {
      var hops = Math.max(1, ev.path.length - 1);
      var fp = Math.max(0, Math.min(p, 1)) * hops;
      var seg = Math.max(0, Math.min(Math.floor(fp), hops - 1));
      var lt = Math.max(0, Math.min(fp - seg, 1));
      var wa = getPlanePos(ev.player, ev.plane, ev.path[seg]);
      var wb = getPlanePos(ev.player, ev.plane, ev.path[Math.min(seg + 1, ev.path.length - 1)]);
      var arc = Math.sin(lt * Math.PI) * cs * 0.28;
      var hopScale = 1.0 + 0.14 * Math.sin(lt * Math.PI);
      anim.mover.x = wa.x + (wb.x - wa.x) * lt;
      anim.mover.y = wa.y + (wb.y - wa.y) * lt - arc;
      anim.mover.scaleX = hopScale;
      anim.mover.scaleY = hopScale;
    } else if (ev.type === 'jump') {
      var ja = getPlanePos(ev.player, ev.plane, ev.from);
      var jb = getPlanePos(ev.player, ev.plane, ev.to);
      var jt = easeInOutQuad(p);
      var jArc = Math.sin(jt * Math.PI) * cs * 0.68;
      var jScale = 1.0 + 0.16 * Math.sin(jt * Math.PI);
      anim.mover.x = ja.x + (jb.x - ja.x) * jt;
      anim.mover.y = ja.y + (jb.y - ja.y) * jt - jArc;
      anim.mover.scaleX = jScale;
      anim.mover.scaleY = jScale;
      anim.mover.trail = buildTrail(ja, jb, jt, cs * 0.68);
    } else if (ev.type === 'flight') {
      var fa = getPlanePos(ev.player, ev.plane, ev.from);
      var fb = getPlanePos(ev.player, ev.plane, ev.to);
      var ft = easeInOutQuad(p);
      var fLift = Math.sin(ft * Math.PI) * cs * 0.08;
      var fScale = 1.0 + 0.14 * Math.sin(ft * Math.PI);
      anim.mover.x = fa.x + (fb.x - fa.x) * ft;
      anim.mover.y = fa.y + (fb.y - fa.y) * ft - fLift;
      anim.mover.scaleX = fScale;
      anim.mover.scaleY = fScale;
      anim.mover.trail = buildTrail(fa, fb, ft, cs * 0.08);
    } else if (ev.type === 'squash') {
      var sq = Math.sin(p * Math.PI);
      anim.mover.scaleX = 1 + 0.15 * sq;
      anim.mover.scaleY = 1 - 0.13 * sq;
    } else if (ev.type === 'capture') {
      var ct = easeInOutQuad(p);
      for (var i = 0; i < anim.captures.length; i++) {
        var c = anim.captures[i];
        var ca = getPlanePos(c.player, c.plane, c.from);
        var cb = getPlanePos(c.player, c.plane, -1);
        c.x = ca.x + (cb.x - ca.x) * ct;
        c.y = ca.y + (cb.y - ca.y) * ct - Math.sin(ct * Math.PI) * cs * 0.85;
        c.scale = 1 + 0.12 * Math.sin(ct * Math.PI) - 0.08 * ct;
        c.rot = ct * Math.PI * 2;
      }
    }
  }

  function buildTrail(a, b, t, arcHeight) {
    if (t <= 0.08 || t >= 0.92) return [];
    var pts = [];
    for (var dot = 1; dot <= 3; dot++) {
      var dt = Math.max(0, t - 0.055 * dot);
      pts.push({
        x: a.x + (b.x - a.x) * dt,
        y: a.y + (b.y - a.y) * dt - Math.sin(dt * Math.PI) * arcHeight,
        alpha: 0.36 - 0.09 * dot
      });
    }
    return pts;
  }

  function finishEvent(ev) {
    if (ev.type === 'dice') {
      if (displayState) {
        displayState.dice = ev.final;
        displayState.hasRolled = true;
        displayState.currentPlayer = ev.player;
      }
      anim.dice = null;
    } else if (ev.type === 'launch') {
      anim.mover = null;
      if (displayState && displayState.players && displayState.players[ev.player]) {
        displayState.players[ev.player].planes[ev.plane] = 0;
      }
    } else if (ev.type === 'walk') {
      anim.mover = null;
      if (displayState && displayState.players && displayState.players[ev.player]) {
        displayState.players[ev.player].planes[ev.plane] = ev.path[ev.path.length - 1];
      }
    } else if (ev.type === 'jump' || ev.type === 'flight') {
      anim.mover = null;
      if (displayState && displayState.players && displayState.players[ev.player]) {
        displayState.players[ev.player].planes[ev.plane] = ev.to;
      }
    } else if (ev.type === 'squash') {
      anim.mover = null;
      if (displayState && displayState.players && displayState.players[ev.player]) {
        displayState.players[ev.player].planes[ev.plane] = ev.pos;
        if (ev.pos === 58) {
          displayState.players[ev.player].finished = displayState.players[ev.player].planes.filter(function(v) { return v >= 58; }).length;
        }
      }
    } else if (ev.type === 'capture') {
      if (displayState && displayState.players) {
        for (var i = 0; i < ev.items.length; i++) {
          var c = ev.items[i];
          if (displayState.players[c.player]) displayState.players[c.player].planes[c.plane] = -1;
        }
      }
      anim.captures = [];
    } else if (ev.type === 'instantMove') {
      var m = ev.move;
      if (displayState && displayState.players && displayState.players[m.player]) {
        displayState.players[m.player].planes[m.plane] = m.to;
        if (m.to === 58) {
          displayState.players[m.player].finished = displayState.players[m.player].planes.filter(function(v) { return v >= 58; }).length;
        }
        if (m.captured) {
          for (var ci = 0; ci < m.captured.length; ci++) {
            var cap = m.captured[ci];
            if (displayState.players[cap.player]) displayState.players[cap.player].planes[cap.plane] = -1;
          }
        }
      }
    }
  }

  function animTick(now) {
    if (!anim.running) return;
    if (wasConnected && (!cnt || !cnt.isConnected)) {
      stopAnim();
      anim.queue = [];
      return;
    }
    now = now || performance.now();

    if (!anim.cur) {
      if (anim.queue.length === 0) {
        anim.running = false;
        anim.rafId = null;
        displayState = cloneState(latestState);
        if (displayState) {
          doRender(displayState, lastPi != null ? lastPi : parseInt(sessionStorage.getItem('playerIndex')), displayState.winner);
        }
        scheduleIdleFlush();
        return;
      }
      anim.cur = anim.queue.shift();
      anim.cur.startTime = now;
      beginEvent(anim.cur);
    }

    try {
      var ev = anim.cur;
      var elapsed = Math.max(0, now - ev.startTime);
      var p = ev.dur > 0 ? Math.max(0, Math.min(elapsed / ev.dur, 1)) : 1;
      updateEvent(ev, p);

      var st = displayState || latestState;
      if (st) {
        doRender(st, lastPi != null ? lastPi : parseInt(sessionStorage.getItem('playerIndex')), st.winner);
      }

      if (p >= 1) {
        finishEvent(ev);
        anim.cur = null;
      }
      anim.rafId = requestAnimationFrame(animTick);
    } catch (err) {
      stopAnim();
      anim.queue = [];
      displayState = cloneState(latestState);
      if (displayState) {
        doRender(displayState, lastPi != null ? lastPi : parseInt(sessionStorage.getItem('playerIndex')), displayState.winner);
      }
      scheduleIdleFlush();
    }
  }

  function buildEvents(s) {
    var evs = [];
    if (!prevSnap) return evs;

    var rolled = (s.rollCount || 0) !== prevSnap.rollCount ||
      (!s.rollCount && s.hasRolled && !prevSnap.hasRolled);
    if (rolled && s.dice) {
      var roller = s.hasRolled ? s.currentPlayer : prevSnap.currentPlayer;
      evs.push({
        type: 'dice',
        player: roller,
        final: s.dice,
        dur: isReduced() ? 150 : 400,
        step: -1,
        face: s.dice
      });
    }

    if (s.lastMove && s.lastMove.seq !== prevSnap.lastMoveSeq) {
      var m = s.lastMove;
      if (isReduced()) {
        evs.push({ type: 'instantMove', move: m, dur: 120 });
      } else {
        if (m.launch) {
          evs.push({ type: 'launch', player: m.player, plane: m.plane, from: -1, to: 0, dur: 280 });
          evs.push({ type: 'squash', player: m.player, plane: m.plane, pos: 0, dur: 120 });
        } else {
          if (m.path && m.path.length > 1) {
            evs.push({ type: 'walk', player: m.player, plane: m.plane, path: m.path.slice(), dur: (m.path.length - 1) * 140 });
          }
          if (m.jump) {
            evs.push({ type: 'squash', player: m.player, plane: m.plane, pos: m.jump.from, dur: 100 });
            evs.push({ type: 'jump', player: m.player, plane: m.plane, from: m.jump.from, to: m.jump.to, dur: 340 });
          }
          if (m.flight) {
            evs.push({ type: 'squash', player: m.player, plane: m.plane, pos: m.flight.from, dur: 100 });
            evs.push({ type: 'flight', player: m.player, plane: m.plane, from: m.flight.from, to: m.flight.to, dur: 440 });
          }
          evs.push({ type: 'squash', player: m.player, plane: m.plane, pos: m.to, dur: 130 });
        }
        if (m.captured && m.captured.length > 0) {
          evs.push({
            type: 'capture',
            items: m.captured.map(function(c) { return { player: c.player, plane: c.plane, from: c.from }; }),
            dur: 400
          });
        }
      }
    } else if (!s.lastMove && prevSnap.planes && s.players) {
      // Fallback path if state lacks lastMove
      for (var pli = 0; pli < s._playerCount; pli++) {
        if (!s.players[pli] || !prevSnap.planes[pli]) continue;
        for (var i = 0; i < PP; i++) {
          var oldPos = prevSnap.planes[pli][i];
          var newPos = s.players[pli].planes[i];
          if (oldPos !== newPos && oldPos !== undefined && newPos !== undefined) {
            if (oldPos === -1 && newPos === 0) {
              evs.push({ type: 'launch', player: pli, plane: i, from: -1, to: 0, dur: isReduced() ? 100 : 280 });
            } else if (newPos === -1) {
              evs.push({ type: 'capture', items: [{ player: pli, plane: i, from: oldPos }], dur: isReduced() ? 100 : 400 });
            } else {
              evs.push({ type: 'jump', player: pli, plane: i, from: oldPos, to: newPos, dur: isReduced() ? 100 : 300 });
            }
          }
        }
      }
    }
    return evs;
  }

  // ---- Get pixel position for a plane ----
  function getPlanePos(pli, i, pos) {
    var cs = cellSize();
    if (typeof pos !== 'number' || !isFinite(pos)) pos = -1;
    if (pos === -1) {
      var bc2 = BS[pli];
      return { x: bc2.c * cs + 6 * cs * (.22 + (i % 2) * .56),
               y: bc2.r * cs + 6 * cs * (.22 + (i < 2 ? 0 : .56)) };
    } else if (pos >= 58) {
      var bc3 = BS[pli];
      return { x: bc3.c * cs + 3 * cs, y: bc3.r * cs + 3 * cs };
    } else if (pos >= 52) {
      var hi2 = pos - 52;
      var hc2 = hi2 < 6 ? HM[pli * 6 + hi2] : [7, 7];
      var hp2 = gp(hc2[0], hc2[1]);
      return { x: hp2.x, y: hp2.y };
    } else {
      var ab = ((pli * 13 + Math.floor(pos)) % 52 + 52) % 52;
      var cell = TK[ab] || TK[0];
      var tp = gp(cell[0], cell[1]);
      return { x: tp.x, y: tp.y };
    }
  }

  function drawIcon(name, x, y, size, tint, shade) { if (window.GameIcons) window.GameIcons.draw(ctx, name, x, y, size, tint, shade); }
  function gi(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }

  function drawPlaneDisc(x, y, r, colorMain, colorDark, opts) {
    opts = opts || {};
    var sx = opts.scaleX != null ? opts.scaleX : 1;
    var sy = opts.scaleY != null ? opts.scaleY : 1;
    var shadowOff = opts.shadowOff != null ? opts.shadowOff : 2.5;
    var shadowAlpha = opts.shadowAlpha != null ? opts.shadowAlpha : 0.28;
    var cs = cellSize();

    ctx.save();
    ctx.translate(x, y);
    if (opts.rot) ctx.rotate(opts.rot);
    ctx.scale(sx, sy);

    ctx.fillStyle = 'rgba(0,0,0,' + shadowAlpha + ')';
    ctx.beginPath(); ctx.arc(shadowOff, shadowOff + 1, r, 0, 6.28); ctx.fill();

    var gr = ctx.createRadialGradient(-r * .3, -r * .3, r * .05, 0, 0, r);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.5, colorMain);
    gr.addColorStop(1, colorDark);
    ctx.fillStyle = gr; ctx.strokeStyle = '#fff'; ctx.lineWidth = cs * .05;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.28); ctx.fill(); ctx.stroke();

    drawIcon('plane', 0, 0, r * 1.45, '#fff', colorDark);
    ctx.restore();
  }

  // ---- Main render (called from both render() and animTick) ----
  function doRender(s, pi, wr) {
    if (!cvs) return;
    ctx.clearRect(0, 0, W, W);
    window._fcHb = [];
    var cs = cellSize();

    // === Color palette remap (random per game; slot → base color) ===
    var pal = (s.palette && s.palette.length === 4) ? s.palette : [0, 1, 2, 3];
    var rCO  = pal.map(function(k) { return CO[k]; });
    var rCOL = pal.map(function(k) { return COL[k]; });
    var rCOD = pal.map(function(k) { return COD[k]; });

    // === Background ===
    ctx.fillStyle = '#1a2540'; ctx.fillRect(0, 0, W, W);

    // === Track cells === (rainbow i%4 is core mechanic: landing on own color = jump)
    TK.forEach(function(tc, i) {
      tile(tc[0], tc[1], rCO[i % 4]);
    });

    // === Launch cells ===
    LAUNCH.forEach(function(li) {
      var pt = gp(TK[li][0], TK[li][1]);
      drawIcon('plane', pt.x, pt.y, cs * .62, '#fff', 'rgba(20,30,55,.45)');
    });

    // === Fly-across paths ===
    for (var p = 0; p < 4; p++) {
      var fromAbs = (p * 13 + FLY_STEP) % 52, toAbs = (p * 13 + FLY_STEP + FLY_ADV) % 52;
      var a = gp(TK[fromAbs][0], TK[fromAbs][1]), b = gp(TK[toAbs][0], TK[toAbs][1]);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = cs * .16;
      ctx.setLineDash([cs * .26, cs * .2]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = rCO[p]; ctx.lineWidth = cs * .09;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
      var ang = Math.atan2(b.y - a.y, b.x - a.x), ah = cs * .34;
      ctx.fillStyle = rCO[p];
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - ah * Math.cos(ang - 0.4), b.y - ah * Math.sin(ang - 0.4));
      ctx.lineTo(b.x - ah * Math.cos(ang + 0.4), b.y - ah * Math.sin(ang + 0.4));
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(a.x, a.y, cs * .32, 0, 6.28); ctx.fill();
      ctx.strokeStyle = rCO[p]; ctx.lineWidth = cs * .08; ctx.beginPath(); ctx.arc(a.x, a.y, cs * .32, 0, 6.28); ctx.stroke();
      drawIcon('plane', a.x, a.y, cs * .46, rCO[p], rCOD[p]);
    }

    // === Bases ===
    BS.forEach(function(bc, bi) {
      var bx = bc.c * cs, by = bc.r * cs, bw = 6 * cs, bh = 6 * cs, g = cs * .12;
      ctx.fillStyle = rCOL[bi];
      ctx.beginPath(); rr(bx + g, by + g, bw - 2 * g, bh - 2 * g, cs * .55); ctx.fill();
      ctx.strokeStyle = rCO[bi]; ctx.lineWidth = cs * .1;
      ctx.beginPath(); rr(bx + g, by + g, bw - 2 * g, bh - 2 * g, cs * .55); ctx.stroke();
      for (var si = 0; si < 4; si++) {
        var sx = bx + bw * (.22 + (si % 2) * .56), sy = by + bh * (.22 + (si < 2 ? 0 : .56));
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(sx, sy, cs * .4, 0, 6.28); ctx.fill();
        ctx.strokeStyle = rCO[bi]; ctx.lineWidth = cs * .06; ctx.beginPath(); ctx.arc(sx, sy, cs * .4, 0, 6.28); ctx.stroke();
      }
    });

    // === Center triangles + hub ===
    var ccx = 7.5 * cs, ccy = 7.5 * cs, reach = cs * 0.55;
    var corners = [{x: ccx + reach, y: ccy - reach}, {x: ccx + reach, y: ccy + reach}, {x: ccx - reach, y: ccy + reach}, {x: ccx - reach, y: ccy - reach}];
    var triEdges = [[0, 1], [1, 2], [2, 3], [3, 0]];
    for (var t = 0; t < 4; t++) {
      var tc = (t + 1) % 4;
      var e = triEdges[t]; ctx.fillStyle = rCO[tc];
      ctx.beginPath(); ctx.moveTo(ccx, ccy); ctx.lineTo(corners[e[0]].x, corners[e[0]].y); ctx.lineTo(corners[e[1]].x, corners[e[1]].y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ccx, ccy, cs * .34, 0, 6.28); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ccx, ccy, cs * .34, 0, 6.28); ctx.stroke();

    // === Home stretch cells ===
    for (var p2 = 0; p2 < 4; p2++) {
      for (var h = 0; h < 6; h++) {
        var hc = HM[p2 * 6 + h]; homeTile(hc[0], hc[1], rCO[p2]);
        if (h === 0) {
          var pt2 = gp(hc[0], hc[1]);
          ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = 'bold ' + (cs * .44) + 'px system-ui';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(HOME_ARROW[p2], pt2.x, pt2.y);
        }
      }
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ccx, ccy, cs * .34, 0, 6.28); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ccx, ccy, cs * .34, 0, 6.28); ctx.stroke();

    // === Build position occupancy map for stacking ===
    var pR = cs * .4;
    var posMap = {};

    function isCapturedAnimated(pli, idx) {
      for (var ci = 0; ci < anim.captures.length; ci++) {
        if (anim.captures[ci].player === pli && anim.captures[ci].plane === idx) return true;
      }
      return false;
    }

    for (var pli = 0; pli < s._playerCount; pli++) {
      var pd = s.players[pli]; if (!pd) continue;
      for (var i = 0; i < PP; i++) {
        var pos = pd.planes[i];
        if (anim.pickup && pli === anim.pickup.pli && i === anim.pickup.plane) continue;
        if (anim.mover && pli === anim.mover.player && i === anim.mover.plane) continue;
        if (isCapturedAnimated(pli, i)) continue;

        var pp = getPlanePos(pli, i, pos);
        var key = Math.round(pp.x) + ',' + Math.round(pp.y);
        if (!posMap[key]) posMap[key] = [];
        posMap[key].push({ pli: pli, idx: i, pos: pos, x: pp.x, y: pp.y });
      }
    }

    // === Draw planes with stacking offsets ===
    for (var key in posMap) {
      if (!posMap.hasOwnProperty(key)) continue;
      var stack = posMap[key];

      for (var si = 0; si < stack.length; si++) {
        var pl = stack[si];
        var offX = 0, offY = 0;
        if (stack.length > 1) {
          offX = (si - (stack.length - 1) / 2) * pR * 0.55;
          offY = (si - (stack.length - 1) / 2) * pR * 0.55;
        }
        var ppX = pl.x + offX;
        var ppY = pl.y + offY;

        drawPlaneDisc(ppX, ppY, pR, rCO[pl.pli], rCOD[pl.pli]);

        // Selection ring (for movable pieces) — only when not mid-animation
        if (!isBusy() && pl.pli === pi &&
            s.hasRolled && s.currentPlayer === pl.pli && pl.pos !== 58 &&
            (s.dice === 6 || pl.pos !== -1)) {
          ctx.strokeStyle = '#ffe24d'; ctx.lineWidth = cs * .08; ctx.setLineDash([cs * .16, cs * .1]);
          ctx.beginPath(); ctx.arc(ppX, ppY, pR + cs * .14, 0, 6.28); ctx.stroke(); ctx.setLineDash([]);
          window._fcHb.push({x: ppX, y: ppY, r: pR + cs * .14, pi: pl.pli, idx: pl.idx});
        }
      }
    }

    // === "已到家" badge ===
    for (var fp = 0; fp < s._playerCount; fp++) {
      var fpd = s.players[fp]; if (!fpd) continue;
      var fin = fpd.planes.filter(function(pp2) { return pp2 >= 58; }).length;
      if (fin <= 0) continue;
      var fbc = BS[fp];
      var lx = fbc.c * cs + 3 * cs, ly = fbc.r * cs + 3 * cs - 1.55 * cs;
      var txt = _tf('fc_finished_planes', fin, PP).replace(/^🏆\s*/, ''), cup = cs * .5;
      ctx.font = 'bold ' + (cs * .42) + 'px system-ui';
      var tw = ctx.measureText(txt).width + cup, pad = cs * .28;
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.beginPath(); rr(lx - tw / 2 - pad, ly - cs * .34, tw + 2 * pad, cs * .68, cs * .34); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      drawIcon('trophy', lx - tw / 2 + cup * .4, ly, cup);
      ctx.fillText(txt, lx + cup / 2, ly);
    }

    // === Animation overlay: picked-up plane ===
    if (anim.pickup) {
      var pickupPos = s.players[anim.pickup.pli] && s.players[anim.pickup.pli].planes[anim.pickup.plane];
      if (typeof pickupPos === 'number') {
        var ap = getPlanePos(anim.pickup.pli, anim.pickup.plane, pickupPos);
        var ascale = anim.pickup.scale;
        var ar = pR * ascale;
        var ashadowOff = 2.5 + 6 * (ascale - 1);
        drawPlaneDisc(ap.x, ap.y, ar, rCO[anim.pickup.pli], rCOD[anim.pickup.pli], {
          shadowOff: ashadowOff, shadowAlpha: 0.28 + (ascale - 1) * 0.8, bold: true
        });
        var glowR = ar + cs * .14;
        var glow = ctx.createRadialGradient(ap.x, ap.y, ar * 0.7, ap.x, ap.y, glowR);
        glow.addColorStop(0, 'rgba(255,215,0,0.5)'); glow.addColorStop(1, 'rgba(255,215,0,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(ap.x, ap.y, glowR, 0, 6.28); ctx.fill();
        ctx.strokeStyle = '#f0c040'; ctx.lineWidth = cs * .08; ctx.setLineDash([cs * .12, cs * .08]);
        ctx.beginPath(); ctx.arc(ap.x, ap.y, glowR, 0, 6.28); ctx.stroke(); ctx.setLineDash([]);
      }
    }

    // === Animation overlay: captured planes flying back to hangar ===
    for (var ci2 = 0; ci2 < anim.captures.length; ci2++) {
      var cap = anim.captures[ci2];
      drawPlaneDisc(cap.x, cap.y, pR, rCO[cap.player], rCOD[cap.player], {
        scaleX: cap.scale, scaleY: cap.scale, rot: cap.rot, shadowOff: 4, shadowAlpha: 0.34, bold: true
      });
    }

    // === Animation overlay: moving plane ===
    if (anim.mover) {
      var mv = anim.mover;
      if (mv.trail && mv.trail.length) {
        for (var ti = 0; ti < mv.trail.length; ti++) {
          var tr = mv.trail[ti];
          ctx.fillStyle = 'rgba(255,255,255,' + tr.alpha + ')';
          ctx.beginPath(); ctx.arc(tr.x, tr.y, pR * 0.38, 0, 6.28); ctx.fill();
        }
      }
      var liftBonus = Math.max(0, (mv.scaleX || 1) - 1);
      drawPlaneDisc(mv.x, mv.y, pR, rCO[mv.player], rCOD[mv.player], {
        scaleX: mv.scaleX,
        scaleY: mv.scaleY,
        shadowOff: 2.5 + liftBonus * 20,
        shadowAlpha: 0.28 + liftBonus * 0.6,
        bold: true
      });
    }

    // === DICE display ===
    var diceEl = document.getElementById('fcDice');
    if (diceEl) {
      if (anim.dice) {
        var ad = anim.dice;
        var awc = rCO[ad.player] || '#333';
        var awn = (window.gamePlayers && window.gamePlayers[ad.player]) ? window.gamePlayers[ad.player].name : _t('fc_player') + (ad.player + 1);
        var stepKey = ad.rolling ? ('r' + ad.face) : ('f' + ad.face);
        if (ad.lastRenderedStep !== stepKey) {
          ad.lastRenderedStep = stepKey;
          diceEl.innerHTML = dieBox(ad.face, awc) +
            '<span style="font-size:18px;font-weight:800;color:' + awc + ';">' +
            (ad.rolling ? (awn + ' ' + gi('dice')) : _tf('fc_dice_roll', awn, ad.face)) + '</span>';
        }
        var boxEl = diceEl.firstElementChild;
        if (boxEl && !isReduced()) {
          boxEl.style.transform = 'scale(' + ad.scale.toFixed(3) + ') rotate(' + ad.rot.toFixed(1) + 'deg)';
        }
      } else {
        var dv = s.dice;
        if (s.hasRolled && dv) {
          var who = s.currentPlayer, wc = rCO[who] || '#333';
          var wn = (window.gamePlayers && window.gamePlayers[who]) ? window.gamePlayers[who].name : _t('fc_player') + (who + 1);
          diceEl.innerHTML = dieBox(dv, wc) + '<span style="font-size:18px;font-weight:800;color:' + wc + ';">' + _tf('fc_dice_roll', wn, dv) + '</span>';
        } else if (dv) {
          diceEl.innerHTML = dieBox(dv, '#888') + '<span style="font-size:16px;font-weight:700;color:#888;">' + _tf('fc_last_roll', dv) + '</span>';
        } else {
          diceEl.innerHTML = '<span style="font-size:40px;opacity:.25;">' + gi('dice') + '</span>';
        }
      }
    }

    // === Color legend (which player is which color) ===
    var legEl = document.getElementById('fcLegend');
    if (legEl) {
      var chips = '';
      for (var lp = 0; lp < s._playerCount; lp++) {
        var lnm = (window.gamePlayers && window.gamePlayers[lp]) ? window.gamePlayers[lp].name : _t('fc_player') + (lp + 1);
        var isMe = lp === pi;
        var isTurn = lp === s.currentPlayer && s.winner == null;
        chips += '<span class="fc-chip" style="display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:700;' +
          'padding:3px 9px;border-radius:14px;background:' + (isTurn ? 'rgba(200,164,92,.18)' : '#fff') +
          ';border:1px solid ' + (isTurn ? '#c8a45c' : '#e4e4e4') + ';color:#444;">' +
          '<span style="width:12px;height:12px;border-radius:50%;background:' + rCO[lp] + ';border:1px solid rgba(0,0,0,.15);"></span>' +
          lnm + (isMe ? _t('fc_you_label') : '') + '</span>';
      }
      legEl.innerHTML = chips;
    }

    // === Info & button ===
    var info = document.getElementById('fcInfo'), btn = document.getElementById('fcRollBtn');
    var my = s.currentPlayer === pi && s.winner == null;
    if (info) {
      var turnTxt;
      if (s.winner != null) turnTxt = s.winner === pi ? _t('fc_you_win') : _t('fc_you_lose');
      else if (my) turnTxt = s.hasRolled ? _t('fc_tap_to_move') : _t('fc_your_turn_roll');
      else { var ci = window.gamePlayers && window.gamePlayers[s.currentPlayer]; var nm2 = ci ? ci.name : _t('fc_opponent'); turnTxt = s.hasRolled ? _tf('fc_opponent_moving', nm2) : _tf('fc_waiting_roll', nm2); }
      var lr = s.lastMoveResult || '';
      var special = /飞到对面|跳|踩|flew across|jumped|caught/.test(lr || '');
      info.innerHTML = turnTxt + (special ? '<br><span style="color:#c8a45c;font-weight:800;">' + lr + '</span>' : '');
    }
    if (btn) {
      var canRoll = !isBusy() && my && !s.hasRolled && s.winner == null;
      btn.style.display = '';
      btn.disabled = !canRoll;
      btn.style.opacity = canRoll ? '' : '0.45';
    }
  }

  // ---- Renderer registration ----

  window.gameRenderers.set('flightchess', {
    init: function(container) {
      if (window.injectStylesOnce) window.injectStylesOnce('fc-dark-styles', ':root[data-theme="dark"] .fc-chip{background:var(--surface) !important;border-color:var(--border) !important;color:var(--text) !important}:root[data-theme="dark"] .fc-chip[style*="200,164,92"]{background:rgba(200,164,92,.18) !important;border-color:#c8a45c !important}');
      cnt = container;
      wasConnected = !!(container && container.isConnected);
      lastPi = null;
      lastWr = null;
      var _fcInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('flightchess') : null;
      var _fcLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
      var _fcCat = window.__LANG && window.__LANG[_fcLang] && window.__LANG[_fcLang].catalog && window.__LANG[_fcLang].catalog.flightchess;
      var _fcLabel = String((_fcInfo && _fcInfo.name) || (_fcCat && _fcCat.name) || (_fcLang === 'en' ? 'Flight Chess (Ludo)' : '飞行棋')).replace(/"/g, '&quot;');
      container.innerHTML =
        '<div id="fcWrap" style="width:100%;display:flex;flex-direction:column;align-items:center;gap:10px;">' +
        '<div id="fcLegend" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;min-height:26px;"></div>' +
        '<canvas id="fcCanvas" role="img" aria-label="' + _fcLabel + '" style="display:block;border-radius:16px;touch-action:manipulation;cursor:pointer;box-shadow:0 6px 28px rgba(0,0,0,.18);"></canvas>' +
        '<div id="fcSide" style="display:contents;">' +
        '<div id="fcDice" style="display:flex;align-items:center;justify-content:center;gap:12px;min-height:60px;"></div>' +
        '<div id="fcInfo" style="font-size:15px;color:#666;font-weight:600;text-align:center;min-height:22px;"></div>' +
        '<button id="fcRollBtn" class="btn btn-accent" style="font-size:17px;padding:13px 48px;border-radius:30px;">' + (window.GameIcons ? window.GameIcons.inHtml(_t('fc_roll_button')) : _t('fc_roll_button')) + '</button>' +
        '</div></div>';
      cvs = document.getElementById('fcCanvas'); ctx = cvs.getContext('2d');

      // Reset animation state on init (e.g. game restart)
      stopAnim();
      anim.queue = [];
      clearIdle();
      latestState = null;
      displayState = null;
      prevSnap = null;
      window._fcSt = null;

      var rs = function() {
        var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
        var wrapEl = document.getElementById('fcWrap'), sideEl = document.getElementById('fcSide'), legEl = document.getElementById('fcLegend');
        var pw;
        if (sideways) {
          // phone held sideways: board on the left, legend/dice/roll button in a narrow column
          var fit = window.boardFit ? window.boardFit(container) : { w: window.innerWidth - 28, h: window.innerHeight - 110 };
          pw = Math.max(200, Math.min(fit.h - 4, fit.w - 230, 920));
          wrapEl.style.flexDirection = 'row'; wrapEl.style.alignItems = 'flex-start'; wrapEl.style.justifyContent = 'center';
          sideEl.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px;width:210px;';
          if (legEl.parentNode !== sideEl) sideEl.insertBefore(legEl, sideEl.firstChild);
        } else {
          wrapEl.style.flexDirection = 'column'; wrapEl.style.alignItems = 'center'; wrapEl.style.justifyContent = '';
          sideEl.style.cssText = 'display:contents;';
          if (legEl.parentNode !== wrapEl) wrapEl.insertBefore(legEl, cvs);
          var avW = window.innerWidth - (window.innerWidth > 600 ? 80 : 28);
          var avH = window.innerHeight - 315;
          pw = Math.min(avW, avH, 520);
          pw = Math.max(pw, 260);
        }
        var dpr = window.devicePixelRatio || 1; W = pw;
        cvs.width = pw * dpr; cvs.height = pw * dpr;
        cvs.style.width = pw + 'px'; cvs.style.height = pw + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.scale(dpr, dpr);
        var st = displayState || latestState;
        if (st) {
          doRender(st, lastPi != null ? lastPi : parseInt(sessionStorage.getItem('playerIndex')), st.winner);
        }
      };
      rs(); if (window._fcResize) window.removeEventListener('resize', window._fcResize); window._fcResize = rs; window.addEventListener('resize', rs);

      document.getElementById('fcRollBtn').addEventListener('click', function() {
        var s = latestState; if (!s || isBusy()) return;
        var pi = parseInt(sessionStorage.getItem('playerIndex'));
        if (s.currentPlayer === pi && !s.hasRolled && s.winner == null) window.makeGameMove({ action: 'roll' });
      });

      cvs.addEventListener('click', function(e) {
        var s = latestState; if (!s || s.winner != null) return;
        var pi = parseInt(sessionStorage.getItem('playerIndex'));
        if (s.currentPlayer !== pi || !s.hasRolled) return;
        if (isBusy() || anim.pickup) return;
        var rect = cvs.getBoundingClientRect(), mx = (e.clientX - rect.left) * W / rect.width, my = (e.clientY - rect.top) * W / rect.height;
        var hits = window._fcHb || [];
        for (var i = hits.length - 1; i >= 0; i--) {
          var h = hits[i];
          if (Math.abs(mx - h.x) < h.r + 8 && Math.abs(my - h.y) < h.r + 8 && h.pi === pi) {
            startPickup(h.pi, h.idx);
            setTimeout(function() {
              window.makeGameMove({ action: 'move', planeIndex: h.idx });
            }, 120);
            return;
          }
        }
      });
    },

    render: function(s, container, pi, wr) {
      window._fcSt = s; window._fcCnt = container;
      if (!cvs || !s) return;
      if (container && container.isConnected) wasConnected = true;
      lastPi = pi;
      lastWr = wr;

      var firstOrNewGame = !displayState || !prevSnap;
      var isReset = prevSnap && (
        (s.rollCount || 0) < prevSnap.rollCount ||
        (s.moveCount || 0) < prevSnap.moveCount
      );
      latestState = s;

      if (firstOrNewGame || isReset) {
        stopAnim();
        anim.queue = [];
        displayState = cloneState(s);
        prevSnap = snapOf(s);
        doRender(displayState, pi, wr);
        return;
      }

      var evs = buildEvents(s);
      prevSnap = snapOf(s);

      if (evs.length > 0) {
        if (anim.queue.length > 16) {
          stopAnim();
          anim.queue = [];
          displayState = cloneState(s);
          doRender(displayState, pi, wr);
          scheduleIdleFlush();
        } else {
          stopPickup();
          for (var i = 0; i < evs.length; i++) anim.queue.push(evs[i]);
          startAnim();
        }
      } else if (isBusy()) {
        // Keep displayState intact while queued animations play so planes never teleport.
        return;
      } else {
        displayState = cloneState(s);
        doRender(displayState, pi, wr);
      }
    },

    whenIdle: function(cb) {
      if (typeof cb !== 'function') return;
      if (!isBusy() && !idleTimer) {
        cb();
        return;
      }
      idleWaiters.push(cb);
    }
  });

  // Die face box
  function dieBox(n, color) {
    return '<span style="display:inline-flex;width:54px;height:54px;border-radius:13px;background:#fff;' +
      'border:3px solid ' + color + ';align-items:center;justify-content:center;transition:transform 80ms ease-out;' +
      'font-size:32px;font-weight:900;color:' + color + ';box-shadow:0 3px 10px rgba(0,0,0,.15);">' + n + '</span>';
  }
})();
