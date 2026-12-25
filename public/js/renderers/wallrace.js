// Wall Race renderer — a canvas board plus a strip of players and a strip of wall buttons.
// Tap a marked cell to step; tap a gap (or the wall button) to try a wall, then confirm it.
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var Core = window.WallraceCore;
  var N = Core.N;
  var GAP = 0.2;            // groove between cells, in cells
  var RIM = 0.42;           // frame with the coloured goal strips
  var COLORS = ['#d5492f', '#2f6cc9', '#25925a', '#c9850f'];
  var DEEP = ['#9c2d19', '#1c4a95', '#166a3e', '#8f5b04'];
  var STEP_MS = 220, WALL_MS = 200;

  var root, canvas, ctx, infoEl, tipEl, btnWall, btnTurn, btnCancel, btnPlace;
  var view = null, me = -1;
  var W, H, u, step;        // u = cell side, step = cell + groove
  var ghost = null;         // wall being tried: { r, c, d }
  var ghostFixed = false;   // put down by a tap or the button (a mouse hover ghost follows the pointer)
  var hoverCell = -1;
  var sent = null;          // own move shown before the server answers
  var anim = null;          // { type, start, ms, ... }
  var raf = null;
  var lastMoves = -1;

  var CSS = '' +
    '.wr-root { display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100%; }' +
    '.wr-info { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; max-width: 100%; }' +
    '.wr-who { display: flex; align-items: center; gap: 6px; min-width: 0; padding: 5px 10px; border-radius: 10px; border: 2px solid transparent; background: var(--surface, #fff); color: var(--text, #222); font-size: 13px; line-height: 1.25; }' +
    '.wr-who.is-turn { border-color: var(--wr-c); }' +
    '.wr-dot { flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--wr-c); color: #fff; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; }' +
    '.wr-name { max-width: 84px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }' +
    '.wr-num { white-space: nowrap; font-variant-numeric: tabular-nums; }' +
    '.wr-num b { font-size: 15px; }' +
    '.wr-num.is-longer b { color: var(--danger, #c0392b); }' +
    // Fixed heights: the board must not move under the finger when the buttons change
    '.wr-bar { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; }' +
    '.wr-btns { display: flex; justify-content: center; gap: 8px; min-height: 40px; max-width: 100%; }' +
    '.wr-tip { min-height: 18px; font-size: 13px; line-height: 1.35; color: var(--text-muted, #666); text-align: center; }' +
    '.wr-tip.is-bad { color: var(--danger, #c0392b); font-weight: 600; }' +
    '.wr-btns .btn { flex: 0 1 auto; width: auto; min-height: 40px; padding: 6px 16px; margin: 0; white-space: nowrap; }' +
    '.wr-root canvas { display: block; touch-action: manipulation; }' +
    // A phone held sideways: the players stand beside the board here, so the page's own column of names goes away.
    // With both, the board was small, and on 640-740px wide phones it covered the names.
    'body:has(.wr-root.sideways) #playerBar { display: none; }' +
    '#gameStage.stage-side:has(.wr-root.sideways) { display: grid; grid-template-columns: minmax(0, 1fr) 110px; grid-template-rows: auto auto 1fr; column-gap: 8px; align-items: start; }' +
    '#gameStage.stage-side:has(.wr-root.sideways) .board-wrap { grid-column: 1; grid-row: 1 / span 3; }' +
    '#gameStage.stage-side:has(.wr-root.sideways) .game-status { grid-column: 2; grid-row: 1; }' +
    '#gameStage.stage-side:has(.wr-root.sideways) .game-actions-fixed { grid-column: 2; grid-row: 2; flex-direction: column; align-items: stretch; margin: 0; padding: 0; border: 0; background: none; }' +
    '.wr-root.sideways { display: grid; grid-template-columns: auto minmax(148px, 190px); grid-template-rows: auto 1fr; justify-content: center; align-items: start; gap: 6px 10px; }' +
    '.wr-root.sideways canvas { grid-column: 1; grid-row: 1 / span 2; }' +
    '.wr-root.sideways .wr-info { grid-column: 2; grid-row: 1; flex-direction: column; flex-wrap: nowrap; gap: 4px; }' +
    '.wr-root.sideways .wr-who { padding: 3px 7px; }' +
    '.wr-root.sideways .wr-name { flex: 1; max-width: none; }' +
    '.wr-root.sideways .wr-bar { grid-column: 2; grid-row: 2; align-items: stretch; }' +
    // Turn and cancel share a row: one below the other, "place" was off the screen with four players
    '.wr-root.sideways .wr-btns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }' +
    '.wr-root.sideways .wr-btns .btn { padding: 6px; white-space: normal; line-height: 1.15; }' +
    '.wr-root.sideways .wr-btns .btn:first-child, .wr-root.sideways .wr-btns .btn:last-child { grid-column: 1 / -1; }';

  function t(k) { return window._t(k); }
  var esc = window.escapeHtml;
  var reduced = window.reducedMotion;
  function sfx(name) { if (window.GNSfx) window.GNSfx.play(name); }
  function canAct() { return !!view && view.winner == null && view.currentPlayer === me && !sent; }
  function wallsLeft() { return view && me >= 0 ? view.left[me] : 0; }

  // Everybody looks at the board with their own goal at the top. turn: 0 none, 1 half, 2 left column down, 3 right column down
  function turn() { return view && me >= 0 && view.goals.length ? view.goals[me] : 0; }
  function toScreen(r, c, max) {
    var k = turn();
    return k === 1 ? [max - r, max - c] : k === 2 ? [max - c, r] : k === 3 ? [c, max - r] : [r, c];
  }
  function toBoard(sr, sc, max) {
    var k = turn();
    return k === 1 ? [max - sr, max - sc] : k === 2 ? [sc, max - sr] : k === 3 ? [max - sc, sr] : [sr, sc];
  }
  function turnDir(d) { return turn() < 2 ? d : d === 'h' ? 'v' : 'h'; }
  function origin() { return RIM * u; }
  function cellPos(i) {
    var p = toScreen(Math.floor(i / N), i % N, N - 1);
    return { x: origin() + p[1] * step + u / 2, y: origin() + p[0] * step + u / 2 };
  }
  // Rectangle of a wall on the screen
  function wallBox(w) {
    var p = toScreen(w.r, w.c, N - 2), d = turnDir(w.d), len = 2 * u + GAP * u, th = GAP * u;
    var gx = origin() + p[1] * step, gy = origin() + p[0] * step;
    return d === 'h' ? { x: gx, y: gy + u, w: len, h: th } : { x: gx + u, y: gy, w: th, h: len };
  }

  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---- What a wall would do ----

  function wallProblem(w) {
    if (!Core.validWall(w) || !Core.wallFits(view.walls, w)) return 'wr_bad_spot';
    return waysWith(w).indexOf(-1) >= 0 ? 'wr_bad_closed' : '';
  }
  function waysWith(w) {
    var open = Core.openOf(view.walls.concat([w]));
    return view.pawns.map(function(p, i) { return Core.distance(open, p, view.goals[i]); });
  }
  // A first suggestion for the wall button: right in front of the rival who is closest to the goal
  function firstGhost() {
    var open = Core.openOf(view.walls), rival = -1, best = 99;
    view.pawns.forEach(function(p, i) { if (i !== me && view.dist[i] < best) { best = view.dist[i]; rival = i; } });
    var way = rival >= 0 ? Core.path(open, view.pawns[rival], view.goals[rival]) : null;
    var tries = [];
    for (var k = 0; way && k + 1 < way.length; k++) {
      var a = Math.min(way[k], way[k + 1]), r = Math.floor(a / N), c = a % N;
      if (Math.abs(way[k] - way[k + 1]) === N) tries.push({ r: r, c: c, d: 'h' }, { r: r, c: c - 1, d: 'h' });
      else tries.push({ r: r, c: c, d: 'v' }, { r: r - 1, c: c, d: 'v' });
    }
    for (k = 0; k < tries.length; k++) if (!wallProblem(tries[k])) return tries[k];
    return { r: 3, c: 3, d: 'h' };
  }

  // ---- Drawing ----

  function drawWall(w, color, deep, alpha, grow) {
    var b = wallBox(w), g = (grow || 0) * u * 0.3;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(20, 15, 5, 0.35)';
    rr(b.x + 1, b.y + 2.5 + g, b.w, b.h, u * 0.07); ctx.fill();
    ctx.fillStyle = deep;
    rr(b.x - g, b.y - g, b.w + 2 * g, b.h + 2 * g, u * 0.07); ctx.fill();
    ctx.fillStyle = color;
    rr(b.x - g + 1, b.y - g + 1, b.w + 2 * g - 2, b.h + 2 * g - Math.max(3, u * 0.07), u * 0.05); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawPawn(x, y, seat, lift) {
    var r = u * 0.34;
    ctx.fillStyle = 'rgba(30, 20, 5, 0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.95, r * 0.95, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    y -= lift * u * 0.25;
    ctx.fillStyle = DEEP[seat];
    ctx.beginPath();
    ctx.moveTo(x - r * 0.98, y + r * 0.92);
    ctx.quadraticCurveTo(x - r * 0.42, y + r * 0.3, x - r * 0.36, y - r * 0.12);
    ctx.lineTo(x + r * 0.36, y - r * 0.12);
    ctx.quadraticCurveTo(x + r * 0.42, y + r * 0.3, x + r * 0.98, y + r * 0.92);
    ctx.quadraticCurveTo(x, y + r * 1.3, x - r * 0.98, y + r * 0.92);
    ctx.fill();
    ctx.fillStyle = COLORS[seat];
    ctx.beginPath(); ctx.arc(x, y - r * 0.42, r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(1.2, u * 0.04);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '700 ' + Math.max(10, Math.round(r * 0.95)) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(seat + 1), x, y - r * 0.38);
  }

  function draw(now) {
    if (!ctx || !view || !view.pawns || !view.pawns.length) return;
    now = now || performance.now();
    var dpr = window.devicePixelRatio || 1, i, p, o = origin();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#4a3323';
    rr(0, 0, W, H, u * 0.3); ctx.fill();
    ctx.fillStyle = '#6d4d35';
    rr(o - u * 0.1, o - u * 0.1, W - 2 * o + u * 0.2, H - 2 * o + u * 0.2, u * 0.14); ctx.fill();
    // A strip in the colour of the pawn that has to get there
    view.goals.forEach(function(goal, seat) {
      var side = [0, 2, 1, 3][goal];               // 0 top, 1 right, 2 bottom, 3 left on the board
      var at = (side + [0, 2, 3, 1][turn()]) % 4;  // ... and on this player's screen
      var th = u * 0.15, long = W - 2 * o, off = (o - u * 0.1 - th) / 2;
      ctx.fillStyle = COLORS[seat];
      if (at === 0) rr(o, off, long, th, th / 2);
      else if (at === 2) rr(o, H - off - th, long, th, th / 2);
      else if (at === 1) rr(W - off - th, o, th, long, th / 2);
      else rr(off, o, th, long, th / 2);
      ctx.fill();
    });
    var steps = canAct() && !ghostFixed ? view.legalSteps || [] : [];
    var lm = view.lastMove;
    for (i = 0; i < N * N; i++) {
      p = cellPos(i);
      var isStep = steps.indexOf(i) >= 0;
      ctx.fillStyle = isStep ? (hoverCell === i ? '#fff3b0' : '#f8e7a0') : lm && lm.type === 'move' && lm.from === i ? '#d9cba6' : '#efe3c8';
      rr(p.x - u / 2, p.y - u / 2, u, u, u * 0.1); ctx.fill();
      if (isStep) {
        ctx.fillStyle = COLORS[me];
        ctx.globalAlpha = hoverCell === i ? 0.95 : 0.7;
        ctx.beginPath(); ctx.arc(p.x, p.y, u * 0.15, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    view.walls.forEach(function(w, k) {
      if (anim && anim.type === 'wall' && k === view.walls.length - 1 && !sent) return;
      drawWall(w, COLORS[w.by], DEEP[w.by], 1, 0);
    });
    if (lm && lm.type === 'wall' && !anim) {
      var b = wallBox(lm);
      ctx.strokeStyle = 'rgba(255, 246, 190, 0.95)'; ctx.lineWidth = Math.max(1.5, u * 0.05);
      rr(b.x - 1, b.y - 1, b.w + 2, b.h + 2, u * 0.08); ctx.stroke();
    }
    if (sent && sent.type === 'wall' && !anim) drawWall(sent, COLORS[me], DEEP[me], 1, 0);
    if (anim && anim.type === 'wall') {
      var q = Math.max(0, Math.min(1, (now - anim.start) / anim.ms));
      drawWall(anim, COLORS[anim.player], DEEP[anim.player], 0.4 + 0.6 * q, Math.pow(1 - q, 2));
    }
    view.pawns.forEach(function(cell, seat) {
      if (anim && anim.type === 'move' && anim.player === seat) return;
      p = cellPos(sent && sent.type === 'move' && seat === me ? sent.to : cell);
      if (view.winner == null ? view.currentPlayer === seat : view.winner === seat) {
        ctx.strokeStyle = COLORS[seat]; ctx.lineWidth = Math.max(2, u * 0.07);
        rr(p.x - u / 2 + 1.5, p.y - u / 2 + 1.5, u - 3, u - 3, u * 0.1); ctx.stroke();
      }
      drawPawn(p.x, p.y, seat, 0);
    });
    if (anim && anim.type === 'move') {
      var s = Math.max(0, Math.min(1, (now - anim.start) / anim.ms)), e = 1 - Math.pow(1 - s, 3);
      var a = cellPos(anim.from), z = cellPos(anim.to);
      drawPawn(a.x + (z.x - a.x) * e, a.y + (z.y - a.y) * e, anim.player, Math.sin(Math.PI * s));
    }
    if (ghost && canAct()) {
      if (wallProblem(ghost)) drawWall(ghost, '#e2553f', '#8e1f10', 0.55, 0);
      else {
        drawWall(ghost, COLORS[me], DEEP[me], ghostFixed ? 0.85 : 0.6, 0);
        if (ghostFixed) {
          var g = wallBox(ghost);
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
          rr(g.x - 3, g.y - 3, g.w + 6, g.h + 6, 5); ctx.stroke(); ctx.setLineDash([]);
        }
      }
    }
  }

  // ---- Strips above and below the board ----

  function setHtml(el, html) { if (el._html !== html) { el._html = html; el.innerHTML = html; } }

  function strips() {
    if (!view || !view.pawns.length) return;
    var trying = ghost && canAct();
    var problem = trying ? wallProblem(ghost) : '';
    var ways = trying && !problem ? waysWith(ghost) : view.dist;
    setHtml(infoEl, view.pawns.map(function(_, i) {
      var longer = ways[i] > view.dist[i];
      return '<div class="wr-who' + (view.winner == null && view.currentPlayer === i ? ' is-turn' : '') + '" style="--wr-c:' + COLORS[i] + '">' +
        '<span class="wr-dot">' + (i + 1) + '</span><span class="wr-name">' + esc(i === me ? t('you') : window.getPlayerName(i)) + '</span>' +
        '<span class="wr-num" title="' + t('wr_walls_left') + '">🧱<b>' + view.left[i] + '</b></span>' +
        '<span class="wr-num' + (longer ? ' is-longer' : '') + '" title="' + t('wr_way') + '">👣<b>' + (longer ? view.dist[i] + '→' + ways[i] : view.dist[i]) + '</b></span></div>';
    }).join(''));
    // Emotes pop up at the page's player bar, or here when that is hidden
    var side = root.classList.contains('sideways');
    Array.prototype.forEach.call(infoEl.children, function(n, i) { if (side) n.dataset.emoteSeat = i; else delete n.dataset.emoteSeat; });
    var tip = '';
    if (canAct()) {
      if (view.canPass) tip = t('wr_tip_boxed');
      else if (problem && (ghostFixed || problem === 'wr_bad_closed')) tip = t(problem);
      else if (ghostFixed) tip = t('wr_tip_wall');
      else tip = t(wallsLeft() ? 'wr_tip_turn' : 'wr_tip_step');
    }
    tipEl.classList.toggle('is-bad', !!(canAct() && problem));
    setHtml(tipEl, esc(tip));
    var fixed = canAct() && ghostFixed;
    btnWall.style.display = canAct() && !ghostFixed && (wallsLeft() > 0 || view.canPass) ? '' : 'none';
    btnWall.textContent = view.canPass ? t('wr_pass') : t('wr_build');
    btnTurn.style.display = btnCancel.style.display = btnPlace.style.display = fixed ? '' : 'none';
    btnPlace.disabled = !!problem;
  }

  function refresh() { strips(); draw(); }

  // ---- Moves ----

  function animate(a) {
    stop();
    if (reduced()) return;
    a.start = performance.now();
    a.ms = a.type === 'wall' ? WALL_MS : STEP_MS;
    anim = a;
    raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    raf = null;
    if (!anim) return;
    if (now - anim.start >= anim.ms) anim = null;
    draw(now);
    if (anim) raf = requestAnimationFrame(tick);
  }
  function stop() {
    anim = null;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
  }
  function play(move) {
    sent = move;
    ghost = null; ghostFixed = false;
    sfx(move.type === 'wall' ? 'wall' : 'tap');
    if (move.type === 'wall') animate({ type: 'wall', player: me, r: move.r, c: move.c, d: move.d });
    else animate({ type: 'move', player: me, from: view.pawns[me], to: move.to });
    refresh();
    window.makeGameMove(move);
    // A refusal sends no new state: take the move back
    setTimeout(function() { if (sent === move) { sent = null; stop(); refresh(); } }, 2000);
  }
  function placeGhost() {
    if (ghost && canAct() && !wallProblem(ghost)) play({ type: 'wall', r: ghost.r, c: ghost.c, d: ghost.d });
  }
  function dropGhost() { ghost = null; ghostFixed = false; }

  // ---- Pointer ----

  function pointAt(e) {
    var b = canvas.getBoundingClientRect();
    return { x: ((e.clientX - b.left) * W / b.width - origin()) / step, y: ((e.clientY - b.top) * H / b.height - origin()) / step };
  }
  // The step cell under the pointer, or -1
  function stepAt(p) {
    var sc = Math.floor(p.x), sr = Math.floor(p.y);
    if (sr < 0 || sc < 0 || sr >= N || sc >= N) return -1;
    var side = 1 / (1 + GAP), fx = p.x - sc, fy = p.y - sr;
    if (fx > side || fy > side) return -1;
    var b = toBoard(sr, sc, N - 1), i = b[0] * N + b[1];
    return (view.legalSteps || []).indexOf(i) >= 0 ? i : -1;
  }
  // The wall slot closest to the pointer: the nearest crossing of two grooves, along the nearer groove
  function slotAt(p) {
    var half = GAP / (1 + GAP) / 2;
    var sc = Math.max(0, Math.min(N - 2, Math.round(p.x + half) - 1)), sr = Math.max(0, Math.min(N - 2, Math.round(p.y + half) - 1));
    var dx = Math.abs(p.x + half - (sc + 1)), dy = Math.abs(p.y + half - (sr + 1));
    var b = toBoard(sr, sc, N - 2);
    return { r: b[0], c: b[1], d: turnDir(dx >= dy ? 'h' : 'v') };
  }
  function onGhost(p) {
    var b = wallBox(ghost), x = p.x * step + origin(), y = p.y * step + origin(), m = u * 0.3;
    return x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m;
  }
  function inside(p) { return p.x > -0.1 && p.y > -0.1 && p.x < N && p.y < N; }

  function onClick(e) {
    if (!canAct()) return;
    var p = pointAt(e);
    if (!inside(p)) return;
    var slot = slotAt(p);
    if (ghostFixed && (onGhost(p) || (slot.r === ghost.r && slot.c === ghost.c && slot.d === ghost.d))) { placeGhost(); return; }
    var cell = ghostFixed ? -1 : stepAt(p);
    if (cell >= 0) { play({ type: 'move', to: cell }); return; }
    if (wallsLeft() <= 0) { if (window.showToast) window.showToast(t('wr_tip_step')); return; }
    ghost = slot;
    // A mouse shows the wall before the click, so the click is already the decision
    if (e.pointerType === 'mouse' && !ghostFixed) { if (!wallProblem(ghost)) placeGhost(); else refresh(); return; }
    ghostFixed = true;
    refresh();
  }
  function onHover(e) {
    if (e.pointerType !== 'mouse' || ghostFixed) return;
    var p = pointAt(e), act = canAct() && inside(p);
    var cell = act ? stepAt(p) : -1;
    var g = act && cell < 0 && wallsLeft() > 0 ? slotAt(p) : null;
    if (cell === hoverCell && JSON.stringify(g) === JSON.stringify(ghost)) return;
    hoverCell = cell; ghost = g;
    canvas.style.cursor = cell >= 0 || (g && !wallProblem(g)) ? 'pointer' : '';
    strips();
    if (!anim) draw();
  }

  function button(cls, key, fn) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm ' + cls;
    b.textContent = t(key);
    b.addEventListener('click', fn);
    return b;
  }

  window.gameRenderers.set('wallrace', {
    hintSpots: function(move) {
      var b = move.type === 'wall' ? wallBox(move) : null, p = b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : cellPos(move.to);
      return { canvas: canvas, width: W, at: [{ x: p.x, y: p.y, w: b ? b.w + 8 : u, h: b ? b.h + 8 : u }] };
    },
    init: function(container) {
      stop();
      window.injectStylesOnce('wr-styles', CSS);
      root = document.createElement('div');
      root.className = 'wr-root';
      root.innerHTML = '<div class="wr-info"></div><canvas id="wallCanvas" role="img"></canvas><div class="wr-bar"><div class="wr-tip"></div><div class="wr-btns"></div></div>';
      container.appendChild(root);
      infoEl = root.querySelector('.wr-info');
      canvas = root.querySelector('canvas');
      tipEl = root.querySelector('.wr-tip');
      var info = window.gameCatalog && window.gameCatalog.byId('wallrace');
      canvas.setAttribute('aria-label', (info && info.name) || 'Wall Race');
      ctx = canvas.getContext('2d');
      var bar = root.querySelector('.wr-btns');
      btnWall = button('btn-outline', 'wr_build', function() {
        if (!canAct()) return;
        if (view.canPass) { sent = { type: 'pass' }; refresh(); window.makeGameMove({ pass: true }); return; }
        ghost = firstGhost(); ghostFixed = true; refresh();
      });
      btnTurn = button('btn-outline', 'wr_turn', function() { if (ghost) { ghost = { r: ghost.r, c: ghost.c, d: ghost.d === 'h' ? 'v' : 'h' }; refresh(); } });
      btnCancel = button('btn-outline', 'wr_cancel', function() { dropGhost(); refresh(); });
      btnPlace = button('btn-primary', 'wr_place', placeGhost);
      [btnWall, btnTurn, btnCancel, btnPlace].forEach(function(b) { bar.appendChild(b); b.style.display = 'none'; });
      view = null; sent = null; hoverCell = -1; lastMoves = -1;
      dropGhost();
      me = parseInt(sessionStorage.getItem('playerIndex'), 10);

      var resize = function() {
        var side = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
        root.classList.toggle('sideways', side);
        strips();
        var fit = window.boardFit(container);
        var units = N + (N - 1) * GAP + 2 * RIM;
        var w = side ? fit.w - 160 : fit.w - 2, h = side ? fit.h : fit.h - infoEl.offsetHeight - 106;
        u = Math.max(20, Math.min(w / units, h / units, 62));
        step = u * (1 + GAP);
        W = H = Math.floor(u * units);
        var dpr = window.devicePixelRatio || 1;
        canvas.width = canvas.height = Math.round(W * dpr);
        canvas.style.width = canvas.style.height = W + 'px';
        draw();
      };
      resize();
      if (window._wallResize) window.removeEventListener('resize', window._wallResize);
      window._wallResize = resize;
      window.addEventListener('resize', resize);
      canvas.addEventListener('click', onClick);
      canvas.addEventListener('pointermove', onHover);
      canvas.addEventListener('pointerleave', function() { hoverCell = -1; if (!ghostFixed && ghost) dropGhost(); if (view) refresh(); });
    },

    render: function(state, container, playerIndex) {
      if (!canvas || !state || !state.pawns || !state.pawns.length) return;
      me = playerIndex >= 0 && playerIndex < state.pawns.length ? playerIndex : -1;
      view = state;
      var lm = state.lastMove;
      var mine = sent && lm && lm.player === me;
      if (state.moves !== lastMoves) {
        if (lastMoves >= 0 && state.moves === lastMoves + 1 && lm && !mine && lm.type !== 'pass') {
          sfx(lm.type === 'wall' ? 'wall' : 'tap');
          animate(Object.assign({}, lm));
        } else if (state.moves < lastMoves) stop();
        dropGhost();
      }
      lastMoves = state.moves;
      sent = null;
      refresh();
    }
  });
})();
