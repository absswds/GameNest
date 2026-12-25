// Jungle (Dou Shou Qi) renderer — meadow, river, traps and dens on a canvas; animals are emoji on wooden discs
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var ROWS = 9, COLS = 7, CELLS = 63;
  var FACE = ['', '🐭', '🐱', '🐶', '🐺', '🐆', '🐯', '🦁', '🐘'];
  var NAME = window._pickAll(['', '鼠', '猫', '狗', '狼', '豹', '虎', '狮', '象']);
  var FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  var MOVE_MS = 230, JUMP_MS = 420, FADE_MS = 260;

  var canvas, ctx, ground = null, W, H, cs, pad;
  var view = null, me = -1;
  var sel = -1, hover = -1;
  var shown = 0;        // moves already on the board, so none is animated twice
  var ready = false;    // the first render after joining does not animate
  var slide = null;     // { from, to, piece, captured, start, ms, jump }
  var sent = null;      // own move drawn before the server confirms it
  var raf = null;

  function lang() { return window.__ACTIVE_LANG === 'en' ? 'en' : 'zh'; }
  function flipped() { return me === 1; }
  // The board is symmetric under a half turn, so the second seat just sees cell 62 - i
  function spot(i) { var k = flipped() ? CELLS - 1 - i : i; return { x: pad + (k % COLS + 0.5) * cs, y: pad + (Math.floor(k / COLS) + 0.5) * cs }; }
  function isWater(r, c) { return r >= 3 && r <= 5 && c !== 0 && c !== 3 && c !== 6; }
  function trapSide(r, c) {
    if ((r === 8 && (c === 2 || c === 4)) || (r === 7 && c === 3)) return 0;
    if ((r === 0 && (c === 2 || c === 4)) || (r === 1 && c === 3)) return 1;
    return -1;
  }
  function owner(p) { return p > 0 ? 0 : 1; }
  var reduced = window.reducedMotion;
  function sfx(name) { if (window.GNSfx) window.GNSfx.play(name); }

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // ---- The ground never changes, so it is painted once per size ----

  function paintGround(dpr) {
    ground = document.createElement('canvas');
    ground.width = canvas.width; ground.height = canvas.height;
    var g = ground.getContext('2d');
    g.scale(dpr, dpr);
    g.fillStyle = '#6b4a2b';
    rr(g, 0, 0, W, H, cs * 0.16); g.fill();
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      var x = pad + c * cs, y = pad + r * cs;
      if (isWater(r, c)) continue;
      g.fillStyle = (r + c) % 2 ? '#a9cf7c' : '#b8d98c';
      g.fillRect(x, y, cs, cs);
      // a few blades of grass, at fixed places
      g.strokeStyle = 'rgba(70, 120, 45, 0.35)';
      g.lineWidth = Math.max(1, cs * 0.025);
      for (var k = 0; k < 2; k++) {
        var gx = x + cs * (0.16 + ((r * 7 + c * 5 + k * 11) % 9) * 0.075), gy = y + cs * (0.2 + ((r * 3 + c * 11 + k * 5) % 8) * 0.085);
        g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx - cs * 0.03, gy - cs * 0.07); g.moveTo(gx, gy); g.lineTo(gx + cs * 0.04, gy - cs * 0.065); g.stroke();
      }
    }
    // Two lakes, each 2 x 3 cells
    [1, 4].forEach(function(c0) {
      var x = pad + c0 * cs, y = pad + 3 * cs;
      g.fillStyle = '#d9c48c'; g.fillRect(x, y, 2 * cs, 3 * cs); // sandy bank
      var w = g.createLinearGradient(x, y, x, y + 3 * cs);
      w.addColorStop(0, '#5fb2dd'); w.addColorStop(1, '#3f8fc4');
      g.fillStyle = w;
      rr(g, x + cs * 0.05, y + cs * 0.05, 2 * cs - cs * 0.1, 3 * cs - cs * 0.1, cs * 0.24); g.fill();
      g.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      g.lineWidth = Math.max(1.2, cs * 0.035);
      g.lineCap = 'round';
      for (var i = 0; i < 6; i++) {
        var wx = x + (i % 2 + 0.24) * cs, wy = y + (Math.floor(i / 2) + 0.3 + (i % 2) * 0.32) * cs;
        g.beginPath(); g.moveTo(wx, wy);
        g.quadraticCurveTo(wx + cs * 0.11, wy - cs * 0.09, wx + cs * 0.22, wy);
        g.quadraticCurveTo(wx + cs * 0.33, wy + cs * 0.09, wx + cs * 0.44, wy);
        g.stroke();
      }
      g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x + cs, y + cs * 0.1); g.lineTo(x + cs, y + 2.9 * cs);
      g.moveTo(x + cs * 0.1, y + cs); g.lineTo(x + 1.9 * cs, y + cs);
      g.moveTo(x + cs * 0.1, y + 2 * cs); g.lineTo(x + 1.9 * cs, y + 2 * cs);
      g.stroke();
    });
    // Traps and dens, tinted in the colour of the side they belong to
    for (var i = 0; i < CELLS; i++) {
      var rr0 = Math.floor(i / COLS), cc0 = i % COLS, p = spot(i), ts = trapSide(rr0, cc0);
      if (ts >= 0) {
        g.fillStyle = ts === 0 ? '#e8b9a4' : '#a9bfe3';
        g.fillRect(p.x - cs / 2, p.y - cs / 2, cs, cs);
        g.strokeStyle = ts === 0 ? '#a84a30' : '#33558f';
        g.lineWidth = Math.max(1.4, cs * 0.045);
        var q = cs * 0.34;
        rr(g, p.x - q, p.y - q, q * 2, q * 2, cs * 0.09); g.stroke();
        g.beginPath();
        [-0.12, 0.12].forEach(function(d) {
          g.moveTo(p.x + d * cs, p.y - q); g.lineTo(p.x + d * cs, p.y + q);
          g.moveTo(p.x - q, p.y + d * cs); g.lineTo(p.x + q, p.y + d * cs);
        });
        g.stroke();
      } else if (cc0 === 3 && (rr0 === 0 || rr0 === 8)) {
        var s0 = rr0 === 8;
        g.fillStyle = s0 ? '#c8553a' : '#3f68ad';
        g.fillRect(p.x - cs / 2, p.y - cs / 2, cs, cs);
        g.fillStyle = s0 ? '#f0a184' : '#9db9ea';
        g.beginPath(); g.arc(p.x, p.y + cs * 0.06, cs * 0.36, Math.PI, 0); g.lineTo(p.x + cs * 0.36, p.y + cs * 0.38); g.lineTo(p.x - cs * 0.36, p.y + cs * 0.38); g.closePath(); g.fill();
        g.fillStyle = '#3a2415';
        g.beginPath(); g.arc(p.x, p.y + cs * 0.1, cs * 0.23, Math.PI, 0); g.lineTo(p.x + cs * 0.23, p.y + cs * 0.38); g.lineTo(p.x - cs * 0.23, p.y + cs * 0.38); g.closePath(); g.fill();
      }
    }
    g.strokeStyle = 'rgba(60, 40, 15, 0.22)';
    g.lineWidth = 1;
    g.beginPath();
    for (var n = 0; n <= ROWS; n++) if (n < 4 || n > 5) { g.moveTo(pad, pad + n * cs); g.lineTo(pad + COLS * cs, pad + n * cs); }
    [0, 1, 3, 4, 6, 7].forEach(function(v) { g.moveTo(pad + v * cs, pad); g.lineTo(pad + v * cs, pad + ROWS * cs); });
    [2, 5].forEach(function(v) { g.moveTo(pad + v * cs, pad); g.lineTo(pad + v * cs, pad + 3 * cs); g.moveTo(pad + v * cs, pad + 6 * cs); g.lineTo(pad + v * cs, pad + 9 * cs); });
    [4, 5].forEach(function(v) { [0, 3, 6].forEach(function(u) { g.moveTo(pad + u * cs, pad + v * cs); g.lineTo(pad + (u + 1) * cs, pad + v * cs); }); });
    g.stroke();
  }

  function drawPiece(x, y, p, scale, alpha, lift) {
    var side = owner(p), rank = Math.abs(p), r = cs * 0.43 * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(30, 20, 5, 0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + r * (0.12 + lift * 0.9), r * 0.98, r * (0.98 - lift * 0.2), 0, 0, Math.PI * 2); ctx.fill();
    y -= lift * cs * 0.22;
    ctx.fillStyle = side === 0 ? '#c4452f' : '#2f5fae';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = side === 0 ? '#fff1dc' : '#edf4ff';
    ctx.beginPath(); ctx.arc(x, y, r * 0.84, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#222';
    ctx.font = Math.round(r * 1.12) + 'px ' + FONT;
    ctx.fillText(FACE[rank], x, y + r * 0.04);
    // The rank tells who beats whom; Chinese players get the animal's name with it
    var named = lang() === 'zh' && cs >= 40; // too small to read on a phone held sideways
    var tag = named ? NAME[rank] + rank : String(rank);
    var tw = r * (named ? 1.02 : 0.62), th = r * 0.58, tx = x + r * 0.98 - tw, ty = y + r * 0.44;
    ctx.fillStyle = side === 0 ? '#a83321' : '#234c91';
    rr(ctx, tx, ty, tw, th, th / 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 ' + Math.max(9, Math.round(r * 0.46)) + 'px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(tag, tx + tw / 2, ty + th / 2 + r * 0.03);
    ctx.restore();
  }

  function myMoves(from) {
    return ((view && view.legalMoves) || []).filter(function(m) { return m.from === from; });
  }
  function canAct() { return !!view && view.winner == null && view.currentPlayer === me && !sent; }

  function draw(now) {
    if (!ctx || !view || !view.board || !ground) return;
    now = now || performance.now();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(ground, 0, 0);
    var dpr = window.devicePixelRatio || 1;
    ctx.scale(dpr, dpr);
    var board = view.board, lm = sent || view.lastMove, i, p;
    if (lm) [lm.from, lm.to].forEach(function(k, n) {
      p = spot(k);
      ctx.strokeStyle = 'rgba(255, 236, 120, 0.95)';
      ctx.fillStyle = n ? 'rgba(255, 232, 110, 0.42)' : 'rgba(255, 232, 110, 0.24)';
      ctx.fillRect(p.x - cs / 2, p.y - cs / 2, cs, cs);
      ctx.lineWidth = Math.max(1.5, cs * 0.04);
      ctx.strokeRect(p.x - cs / 2 + 1, p.y - cs / 2 + 1, cs - 2, cs - 2);
    });
    if (sel >= 0) {
      p = spot(sel);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.fillRect(p.x - cs / 2, p.y - cs / 2, cs, cs);
    }
    for (i = 0; i < CELLS; i++) {
      var q = board[i];
      if (sent && !slide) { if (i === sent.from) q = 0; else if (i === sent.to) q = sent.piece; }
      if (!q || (slide && (i === slide.to || i === slide.from))) continue;
      p = spot(i);
      var mine = canAct() && owner(q) === me && hover === i && myMoves(i).length;
      drawPiece(p.x, p.y, q, i === sel ? 1.08 : mine ? 1.04 : 1, 1, i === sel ? 0.5 : 0);
    }
    if (sel >= 0) myMoves(sel).forEach(function(m) {
      p = spot(m.to);
      if (board[m.to]) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(4, cs * 0.12);
        ctx.beginPath(); ctx.arc(p.x, p.y, cs * 0.46, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#d92c1c'; ctx.lineWidth = Math.max(2.5, cs * 0.075);
        ctx.beginPath(); ctx.arc(p.x, p.y, cs * 0.46, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = m.to === hover ? '#fff7c2' : 'rgba(255, 255, 255, 0.92)';
        ctx.strokeStyle = 'rgba(40, 70, 20, 0.7)'; ctx.lineWidth = Math.max(1.2, cs * 0.03);
        ctx.beginPath(); ctx.arc(p.x, p.y, cs * (m.to === hover ? 0.19 : 0.15), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    });
    if (slide) {
      var t = Math.max(0, Math.min(1, (now - slide.start) / slide.ms));
      var e = 1 - Math.pow(1 - t, 3);
      if (slide.jump) e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      var a = spot(slide.from), b = spot(slide.to);
      if (slide.captured) {
        var gone = Math.max(0, Math.min(1, (now - slide.start - slide.ms * 0.55) / FADE_MS));
        if (gone < 1) drawPiece(b.x, b.y, slide.captured, 1 - 0.35 * gone, 1 - gone, 0);
      }
      drawPiece(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e, slide.piece, 1 + (slide.jump ? 0.22 : 0.04) * Math.sin(Math.PI * t), 1, slide.jump ? 1.7 * Math.sin(Math.PI * t) : 0.4 * Math.sin(Math.PI * t));
    }
  }

  // ---- Moves ----

  function startSlide(from, to, piece, captured) {
    stop();
    if (reduced()) return;
    var jump = Math.abs(from - to) !== 1 && Math.abs(from - to) !== COLS;
    slide = { from: from, to: to, piece: piece, captured: captured, jump: jump, ms: jump ? JUMP_MS : MOVE_MS, start: performance.now() };
    raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    raf = null;
    if (!slide) return;
    if (now - slide.start >= slide.ms + (slide.captured ? FADE_MS : 0)) slide = null;
    draw(now);
    if (slide) raf = requestAnimationFrame(tick);
  }
  function stop() {
    slide = null;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
  }
  function moveSound(captured) {
    sfx(captured ? 'hit' : 'tap');
  }

  function tapCell(i) {
    if (!canAct() || i < 0) { sel = -1; draw(); return; }
    var hit = sel >= 0 && myMoves(sel).find(function(m) { return m.to === i; });
    if (hit) {
      var move = sent = { from: hit.from, to: hit.to, piece: view.board[hit.from] };
      sel = -1;
      moveSound(view.board[hit.to]);
      startSlide(hit.from, hit.to, move.piece, view.board[hit.to]);
      draw();
      window.makeGameMove({ from: hit.from, to: hit.to });
      // A refusal sends no new state: put the piece back
      setTimeout(function() { if (sent === move) { sent = null; stop(); draw(); } }, 2000);
      return;
    }
    var p = view.board[i];
    sel = p && owner(p) === me && i !== sel ? i : -1;
    if (sel >= 0 && !myMoves(sel).length && window.showToast) {
      window.showToast(window._t('jg_no_move'));
      sel = -1;
    }
    draw();
  }

  function cellAt(e) {
    var r = canvas.getBoundingClientRect();
    var c = Math.floor(((e.clientX - r.left) * W / r.width - pad) / cs), row = Math.floor(((e.clientY - r.top) * H / r.height - pad) / cs);
    if (c < 0 || c >= COLS || row < 0 || row >= ROWS) return -1;
    var k = row * COLS + c;
    return flipped() ? CELLS - 1 - k : k;
  }

  // How the game ended, next to the match score and also after a draw
  function resultNote(state, r) {
    if (state.endReason) return r.t('jg_end_' + state.endReason).replace(/%s/g, function() { return r.name(r.winner); });
  }

  window.gameRenderers.set('jungle', {
    hintSpots: function(move) {
      return { canvas: canvas, width: W, at: [move.from, move.to].map(function(i) { var p = spot(i); return { x: p.x, y: p.y, w: cs, h: cs }; }) };
    },
    resultNote: resultNote,
    init: function(container) {
      stop();
      canvas = document.createElement('canvas');
      canvas.id = 'jungleCanvas';
      canvas.style.cssText = 'display:block;margin:0 auto;touch-action:manipulation;';
      var info = window.gameCatalog && window.gameCatalog.byId('jungle');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', (info && info.name) || 'Jungle');
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');
      view = null; sel = hover = -1; shown = 0; ready = false; sent = null; ground = null;
      me = parseInt(sessionStorage.getItem('playerIndex'), 10);

      var resize = function() {
        var fit = window.boardFit(container);
        // boardFit leaves 24px below, but the stage and page paddings add up to 46px on upright and desktop screens
        var under = window.innerHeight < 540 && window.innerWidth > window.innerHeight ? 2 : 24;
        cs = Math.max(26, Math.min((fit.w - 2) / (COLS + 0.2), (fit.h - under) / (ROWS + 0.2), 84));
        pad = cs * 0.1;
        W = Math.floor(cs * COLS + 2 * pad); H = Math.floor(cs * ROWS + 2 * pad);
        var dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        paintGround(dpr);
        draw();
      };
      resize();
      if (window._jungleResize) window.removeEventListener('resize', window._jungleResize);
      window._jungleResize = resize;
      window.addEventListener('resize', resize);

      canvas.addEventListener('click', function(e) { tapCell(cellAt(e)); });
      canvas.addEventListener('pointermove', function(e) {
        if (e.pointerType !== 'mouse') return;
        var i = cellAt(e);
        if (i === hover) return;
        hover = i;
        var target = canAct() && i >= 0 && (myMoves(i).length || (sel >= 0 && myMoves(sel).some(function(m) { return m.to === i; })));
        canvas.style.cursor = target ? 'pointer' : '';
        if (!slide) draw();
      });
      canvas.addEventListener('pointerleave', function() { hover = -1; if (!slide) draw(); });
    },

    render: function(state, container, playerIndex) {
      if (!canvas || !state || !state.board) return;
      var seat = playerIndex === 1 ? 1 : playerIndex === 0 ? 0 : -1;
      var turned = (seat === 1) !== (me === 1);
      me = seat;
      view = state;
      if (turned && ground) paintGround(window.devicePixelRatio || 1);
      var hist = state.moveHistory || [], last = hist[hist.length - 1];
      if (ready && last && hist.length === shown + 1 && !(sent && sent.from === last.from && sent.to === last.to)) {
        moveSound(last.captured);
        startSlide(last.from, last.to, last.piece, last.captured);
      } else if (hist.length < shown) stop(); // a new game
      if (hist.length !== shown) sel = -1;
      sent = null;
      shown = hist.length;
      ready = true;
      draw();
    }
  });
})();
