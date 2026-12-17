// public/js/renderers/suikabattle.js — 合成大西瓜对战版 (Matter.js 物理)
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  function gIcon(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  var FRUITS = [
    { name: '樱桃', nameEn: 'Cherry', color: '#E74C3C', r: 18, pts: 1 },
    { name: '草莓', nameEn: 'Strawberry', color: '#FF4E6A', r: 24, pts: 3 },
    { name: '葡萄', nameEn: 'Grape', color: '#9B59B6', r: 30, pts: 6 },
    { name: '橘子', nameEn: 'Orange', color: '#F39C12', r: 37, pts: 10 },
    { name: '柠檬', nameEn: 'Lemon', color: '#F1C40F', r: 44, pts: 15 },
    { name: '猕猴桃', nameEn: 'Kiwi', color: '#27AE60', r: 52, pts: 21 },
    { name: '番茄', nameEn: 'Tomato', color: '#C0392B', r: 60, pts: 28 },
    { name: '桃子', nameEn: 'Peach', color: '#FFA07A', r: 68, pts: 36 },
    { name: '菠萝', nameEn: 'Pineapple', color: '#F1C40F', r: 78, pts: 45 },
    { name: '椰子', nameEn: 'Coconut', color: '#8B6914', r: 88, pts: 55 },
    { name: '西瓜', nameEn: 'Watermelon', color: '#2ECC71', r: 100, pts: 66 },
  ];

  var BOX_W = 320, BOX_H = 480;
  var SCALE = 1;
  var canvas, ctx, engine, world, Matter;
  var walls = { left: null, right: null, bottom: null };
  var fruits = []; // [{body, type, merged}]
  var dropping = false;
  var dropX = BOX_W / 2;
  var dropFruitType = 0;
  var nextFruitType = 0;
  var particles = []; // juice drops and the ring of a merge
  var mergeQueue = []; // pairs that touched during the current physics step
  var STEP_MS = 1000 / 60; // fixed physics step, so a 120 Hz screen does not run the game twice as fast
  var acc = 0, lastFrameAt = 0;
  var state, playerIndex;
  var gameOver = false;
  var initialized = false;
  var snapshotRestored = false;
  var aimLineX = BOX_W / 2;
  var DANGER_Y = 60; // overflow line
  var bestType = 0; // biggest fruit reached this game, for the merge chain
  var SIDE_W = 230; // side panel width on wide screens
  var prevWatermelons = null;

  function snapshotKey() {
    var roomId = sessionStorage.getItem('roomId') || 'local';
    var idx = playerIndex !== undefined && playerIndex !== null ? playerIndex : sessionStorage.getItem('playerIndex');
    return 'suikabattle.snapshot.' + roomId + '.' + idx;
  }

  function saveSnapshot() {
    if (!Matter || !world || playerIndex === undefined || playerIndex === null) return;
    try {
      var data = {
        version: 1,
        roomId: sessionStorage.getItem('roomId') || '',
        playerIndex: playerIndex,
        dropFruitType: dropFruitType,
        nextFruitType: nextFruitType,
        aimLineX: aimLineX,
        gameOver: gameOver,
        fruits: fruits.filter(function(f) { return f && f.body && !f.merged; }).map(function(f) {
          return {
            type: f.type,
            x: f.body.position.x,
            y: f.body.position.y,
            vx: f.body.velocity.x,
            vy: f.body.velocity.y,
            angle: f.body.angle,
            angularVelocity: f.body.angularVelocity,
          };
        }),
      };
      sessionStorage.setItem(snapshotKey(), JSON.stringify(data));
    } catch (e) {}
  }

  function clearSnapshot() {
    try { sessionStorage.removeItem(snapshotKey()); } catch (e) {}
  }

  function restoreSnapshot() {
    if (!Matter || !world || snapshotRestored || playerIndex === undefined || playerIndex === null) return false;
    snapshotRestored = true;
    try {
      var raw = sessionStorage.getItem(snapshotKey());
      if (!raw) return false;
      var data = JSON.parse(raw);
      if (!data || data.version !== 1 || data.playerIndex !== playerIndex || !Array.isArray(data.fruits)) return false;
      fruits.slice().forEach(removeFruit);
      data.fruits.forEach(function(item) {
        if (item.type < 0 || item.type >= FRUITS.length) return;
        var body = addFruit(item.x, item.y, item.type);
        Matter.Body.setVelocity(body, { x: item.vx || 0, y: item.vy || 0 });
        Matter.Body.setAngle(body, item.angle || 0);
        Matter.Body.setAngularVelocity(body, item.angularVelocity || 0);
      });
      dropFruitType = typeof data.dropFruitType === 'number' ? data.dropFruitType : 0;
      nextFruitType = typeof data.nextFruitType === 'number' ? data.nextFruitType : nextFruitType;
      aimLineX = typeof data.aimLineX === 'number' ? data.aimLineX : aimLineX;
      gameOver = !!data.gameOver;
      return true;
    } catch (e) {
      return false;
    }
  }

  function wsSend(data) {
    window.makeGameMove && window.makeGameMove(data);
  }

  function waitForMatter(cb) {
    if (window.Matter) { cb(window.Matter); return; }
    var script = document.createElement('script');
    script.src = '/vendor/matter.min.js'; // bundled so it also works on a LAN without internet
    script.onload = function () { cb(window.Matter); };
    document.head.appendChild(script);
  }

  function initPhysics(M) {
    Matter = M;
    engine = Matter.Engine.create({ gravity: { y: 1.5 } });
    world = engine.world;

    var wallOpts = { isStatic: true, restitution: 0.3, friction: 0.5 };
    walls.left = Matter.Bodies.rectangle(-10, BOX_H / 2, 20, BOX_H, wallOpts);
    walls.right = Matter.Bodies.rectangle(BOX_W + 10, BOX_H / 2, 20, BOX_H, wallOpts);
    walls.bottom = Matter.Bodies.rectangle(BOX_W / 2, BOX_H + 10, BOX_W, 20, wallOpts);
    Matter.World.add(world, [walls.left, walls.right, walls.bottom]);

    // Equal fruits that touch are queued here and merged once the step is over (bodies cannot be removed mid-step)
    Matter.Events.on(engine, 'collisionStart', function (ev) {
      ev.pairs.forEach(function (pair) {
        var a = getFruit(pair.bodyA.id);
        var b = getFruit(pair.bodyB.id);
        if (!a || !b || a.merged || b.merged || a.type !== b.type) return;
        a.merged = b.merged = true;
        mergeQueue.push([a, b]);
      });
    });
  }

  function burst(x, y, type) {
    var r = FRUITS[type].r;
    particles.push({ ring: true, x: x, y: y, r: r, life: 1, color: FRUITS[type].color });
    if (window.Motion && window.Motion.reduced && window.Motion.reduced()) return;
    var n = 8 + type;
    for (var i = 0; i < n; i++) {
      var a = (i + Math.random() * 0.6) / n * Math.PI * 2, v = 1.6 + Math.random() * 2.2;
      particles.push({ x: x + Math.cos(a) * r * 0.7, y: y + Math.sin(a) * r * 0.7, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.2, life: 1, color: FRUITS[type].color, r: 2 + Math.random() * 2.6 });
    }
  }

  function mergePairs() {
    if (!mergeQueue.length) return;
    mergeQueue.splice(0).forEach(function (pair) {
      var a = pair[0], b = pair[1], A = a.body, B = b.body;
      var x = (A.position.x + B.position.x) / 2, y = (A.position.y + B.position.y) / 2;
      var m = A.mass + B.mass;
      // The new fruit keeps the momentum of the two it came from
      var v = { x: (A.velocity.x * A.mass + B.velocity.x * B.mass) / m, y: (A.velocity.y * A.mass + B.velocity.y * B.mass) / m };
      var spin = (A.angularVelocity + B.angularVelocity) / 2, angle = A.angle;
      removeFruit(a);
      removeFruit(b);
      // Two watermelons (max size) both disappear and score (official rule)
      var top = a.type >= FRUITS.length - 1, type = top ? a.type : a.type + 1;
      if (!top) {
        var r = FRUITS[type].r;
        var body = addFruit(Math.max(r, Math.min(BOX_W - r, x)), Math.min(BOX_H - r, y), type);
        Matter.Body.setAngle(body, angle);
        Matter.Body.setVelocity(body, v);
        Matter.Body.setAngularVelocity(body, spin);
        getFruit(body.id).born = performance.now();
      }
      burst(x, y, type);
      wsSend({ type: 'merge', fruitType: type });
    });
    saveSnapshot();
  }

  function getFruit(bodyId) {
    return fruits.find(function (f) { return f.body.id === bodyId; });
  }

  function removeFruit(f) {
    Matter.World.remove(world, f.body);
    fruits.splice(fruits.indexOf(f), 1);
  }

  function addFruit(x, y, type) {
    var info = FRUITS[type];
    var body = Matter.Bodies.circle(x, y, info.r, {
      restitution: 0.2,
      friction: 0.4,
      frictionAir: 0.005,
      label: 'fruit',
    });
    Matter.World.add(world, body);
    fruits.push({ body: body, type: type, merged: false, px: x, py: y, pa: body.angle });
    if (type > bestType) { bestType = type; updateSides(); }
    return body;
  }

  // Where the held fruit hangs and drops from: just above the danger line, but never cut off by the top edge
  function holdY(type) {
    var r = FRUITS[type].r;
    return Math.max(r + 2, DANGER_Y - r - 5);
  }

  function drop(x) {
    if (dropping || gameOver || !Matter || !world) return; // physics lib still loading
    dropping = true;
    addFruit(x, holdY(dropFruitType), dropFruitType);
    wsSend({ type: 'drop' });
    dropFruitType = nextFruitType;
    updateSides();
    saveSnapshot();

    // Allow next drop after 500ms
    setTimeout(function () { dropping = false; }, 600);
  }

  function checkOverflow() {
    for (var i = 0; i < fruits.length; i++) {
      var f = fruits[i];
      if (f.body.position.y - FRUITS[f.type].r < DANGER_Y - 10 && Math.abs(f.body.velocity.y) < 0.5) {
        return true;
      }
    }
    return false;
  }

  function drawFruit(type, fx, fy, angle, grow) {
    window.FruitArt.draw(ctx, type, fx, fy, FRUITS[type].r * SCALE, angle, grow, window.devicePixelRatio || 1);
  }

  // A merged fruit swells to full size with a small overshoot
  function growOf(f, now) {
    if (!f.born) return 1;
    var t = (now - f.born) / 220;
    if (t >= 1 || (window.Motion && window.Motion.reduced && window.Motion.reduced())) { f.born = 0; return 1; }
    var u = t - 1;
    return 0.72 + 0.28 * (1 + 2.7 * u * u * u + 1.7 * u * u);
  }

  function drawFrame() {
    if (!ctx) return;
    var now = performance.now(), mix = Math.max(0, Math.min(1, acc / STEP_MS));
    ctx.clearRect(0, 0, canvas.width / (window.devicePixelRatio || 1), canvas.height / (window.devicePixelRatio || 1));
    var cW = BOX_W * SCALE, cH = BOX_H * SCALE;
    var ox = (canvas.width / (window.devicePixelRatio || 1) - cW) / 2;
    var oy = 0;

    // Box background
    var bg = ctx.createLinearGradient(0, oy, 0, oy + cH);
    bg.addColorStop(0, '#FFFBF3'); bg.addColorStop(1, '#FBE9CF');
    ctx.fillStyle = bg;
    ctx.fillRect(ox, oy, cW, cH);
    // soft shade along the walls and floor, so the box reads as having depth
    [[0, 0, 16, 0, 0, 0, 16, cH], [cW, 0, cW - 16, 0, cW - 16, 0, 16, cH], [0, cH, 0, cH - 20, 0, cH - 20, cW, 20]].forEach(function (w) {
      var g = ctx.createLinearGradient(ox + w[0], oy + w[1], ox + w[2], oy + w[3]);
      g.addColorStop(0, 'rgba(146,96,40,.16)'); g.addColorStop(1, 'rgba(146,96,40,0)');
      ctx.fillStyle = g; ctx.fillRect(ox + w[4], oy + w[5], w[6], w[7]);
    });

    // Danger line
    ctx.strokeStyle = 'rgba(231,76,60,0.6)'; ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(ox, oy + DANGER_Y * SCALE); ctx.lineTo(ox + cW, oy + DANGER_Y * SCALE); ctx.stroke();
    ctx.setLineDash([]);

    // Aim line
    if (!dropping && !gameOver) {
      ctx.strokeStyle = 'rgba(200,164,92,0.5)'; ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(ox + aimLineX * SCALE, oy); ctx.lineTo(ox + aimLineX * SCALE, oy + landY(aimLineX, FRUITS[dropFruitType].r) * SCALE); ctx.stroke();
      ctx.setLineDash([]);
      // Held fruit at its real size, so its width can be judged before dropping
      ctx.save();
      ctx.globalAlpha = 0.85;
      drawFruit(dropFruitType, ox + aimLineX * SCALE, oy + holdY(dropFruitType) * SCALE, 0);
      ctx.restore();
    }

    // Fruits
    fruits.forEach(function (f) {
      if (f.merged) return;
      var p = f.body.position;
      // between two physics steps: blend, so 90/120 Hz screens stay smooth
      drawFruit(f.type, ox + (f.px + (p.x - f.px) * mix) * SCALE, oy + (f.py + (p.y - f.py) * mix) * SCALE, f.pa + (f.body.angle - f.pa) * mix, growOf(f, now));
    });

    // Particles
    particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.beginPath();
      if (p.ring) {
        ctx.strokeStyle = p.color; ctx.lineWidth = 3 * SCALE * p.life;
        ctx.globalAlpha = p.life * 0.5;
        ctx.arc(ox + p.x * SCALE, oy + p.y * SCALE, p.r * (1 + (1 - p.life) * 0.35) * SCALE, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.arc(ox + p.x * SCALE, oy + p.y * SCALE, p.r * SCALE, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    });

    if (gameOver) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(ox, oy, cW, cH);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(_t('sk_eliminated'), ox + cW / 2, oy + cH / 2);
    }
  }

  // Where the held fruit would first touch something when dropped straight down (end of the aim line)
  function landY(x, r) {
    var y = BOX_H - r;
    fruits.forEach(function (f) {
      var dx = f.body.position.x - x, sum = FRUITS[f.type].r + r;
      if (!f.merged && Math.abs(dx) < sum) y = Math.min(y, f.body.position.y - Math.sqrt(sum * sum - dx * dx));
    });
    return Math.max(y, holdY(dropFruitType));
  }

  var rafId;
  var overflowTimer = 0;
  function step() {
    fruits.forEach(function (f) { f.px = f.body.position.x; f.py = f.body.position.y; f.pa = f.body.angle; });
    Matter.Engine.update(engine, STEP_MS);
    mergePairs();
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      if (!p.ring) { p.x += p.vx; p.y += p.vy; p.vy += 0.2; }
      p.life -= p.ring ? 0.07 : 0.04;
      if (p.life <= 0) particles.splice(i, 1);
    }
    // Overflow with a grace period
    if (!gameOver && checkOverflow()) {
      overflowTimer++;
      if (overflowTimer > 120) { // 2 seconds of overflow
        gameOver = true;
        wsSend({ type: 'gameover' });
      }
    } else {
      overflowTimer = 0;
    }
  }

  function loop(now) {
    if (!engine) return;
    rafId = requestAnimationFrame(loop);
    if (!lastFrameAt) lastFrameAt = now;
    acc += Math.min(100, now - lastFrameAt); // a hidden tab or a long stall does not fast-forward
    lastFrameAt = now;
    while (acc >= STEP_MS) { step(); acc -= STEP_MS; }
    drawFrame();
  }

  function esc(v) { return String(v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fruitName(info) { return window.__ACTIVE_LANG === 'en' ? (info.nameEn || info.name) : info.name; }
  // DOM fruit ball, same look as the canvas one; d = diameter in px
  function ballHtml(type, d, cls) {
    return '<span class="sk-ball' + (cls ? ' ' + cls : '') + '" style="width:' + d + 'px;height:' + d + 'px;' + window.FruitArt.css(type) + '"></span>';
  }

  // Wide screens only: held/next fruit + merge chain on the left, ranking + rules on the right
  function updateSides() {
    var left = document.getElementById('suika-left');
    var right = document.getElementById('suika-right');
    if (!left || !right) return;
    var cur = FRUITS[dropFruitType], nxt = FRUITS[nextFruitType];
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var pit = sideways ? 0.74 : 1.3; // the largest fruit in hand (lemon, r 44) still fits the pit
    var chain = '';
    for (var i = 0; i < FRUITS.length; i++) {
      chain += '<span class="sk-step' + (i <= bestType ? ' got' : '') + (i === bestType ? ' best' : '') + '" title="' + esc(fruitName(FRUITS[i])) + '">' +
        ballHtml(i, 18 + i * 2.6) + '</span>';
    }
    left.innerHTML =
      '<div class="sk-card sk-hold">' +
        '<div><div class="sk-label">' + _t('sk_side_now') + '</div>' + '<div class="sk-pit">' + ballHtml(dropFruitType, cur.r * pit) + '</div>' + '<div class="sk-fname">' + esc(fruitName(cur)) + '</div></div>' +
        '<div><div class="sk-label">' + _t('sk_side_next') + '</div>' + '<div class="sk-pit">' + ballHtml(nextFruitType, nxt.r * pit) + '</div>' + '<div class="sk-fname">' + esc(fruitName(nxt)) + '</div></div>' +
      '</div>' +
      '<div class="sk-card"><div class="sk-label">' + _t('sk_side_ladder') + '<span>' + _t('sk_side_best') + ' ' + esc(fruitName(FRUITS[bestType])) + '</span></div>' +
        '<div class="sk-chain">' + chain + '</div></div>';

    var st = state || {};
    var n = st._playerCount || 0, rows = [];
    for (var p = 0; p < n; p++) rows.push(p);
    rows.sort(function (a, b) { return ((st.scores && st.scores[b]) || 0) - ((st.scores && st.scores[a]) || 0); });
    var top = Math.max(1, (st.scores && st.scores[rows[0]]) || 0);
    var players = window._players || [];
    var rank = rows.map(function (p, k) {
      var sc = (st.scores && st.scores[p]) || 0;
      var out = st.eliminated && st.eliminated[p];
      var name = p === playerIndex ? _t('sk_side_you') : (players[p] ? players[p].name : (_t('sk_player') + (p + 1)));
      return '<div class="sk-row' + (p === playerIndex ? ' me' : '') + (out ? ' out' : '') + '">' +
        '<span class="sk-no">' + (k + 1) + '</span><span class="sk-who">' + esc(name) + (out ? '<em>' + _t('sk_side_out') + '</em>' : '') + '</span>' +
        '<b>' + sc + '</b><i style="width:' + Math.round(sc / top * 100) + '%"></i></div>';
    }).join('');
    right.innerHTML =
      '<div class="sk-card"><div class="sk-label">' + _t('sk_side_rank') + '</div>' + rank + '</div>' +
      '<div class="sk-card sk-tips"><div class="sk-label">' + _t('sk_side_tips') + '</div><ol>' +
        '<li>' + _t('sk_tip_1') + '</li><li>' + _t('sk_tip_2') + '</li><li>' + _t('sk_tip_3') + '</li><li>' + _t('sk_tip_4') + '</li></ol></div>';
  }

  var CSS = [
    '.sk{display:flex;justify-content:center;align-items:flex-start;gap:24px;width:100%;padding:6px}',
    '.sk-main{display:flex;flex-direction:column;align-items:center;min-width:0}',
    '.sk-side{display:none;width:' + SIDE_W + 'px;flex:none;flex-direction:column;gap:12px}',
    '.sk.wide .sk-side{display:flex}',
    '.sk.wide #suika-opp,.sk.wide #suika-info{display:none !important}',
    '.sk-card{padding:12px 14px;border-radius:var(--radius-sm);background:var(--bg);font-size:13px}',
    '.sk-label{display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:600;color:var(--text-muted);margin-bottom:8px}',
    '.sk-label span{font-weight:400;white-space:nowrap}',
    '.sk-hold{display:grid;grid-template-columns:1fr 1fr;gap:8px;text-align:center}',
    '.sk-hold > div{display:flex;flex-direction:column;align-items:center;justify-content:flex-start}',
    '.sk-hold .sk-label{align-self:stretch;justify-content:center}',
    '.sk-pit{height:60px;display:flex;align-items:center;justify-content:center}',
    '.sk-fname{margin-top:6px;font-size:13px}',
    '.sk-ball{display:inline-block;flex:none;vertical-align:middle}',
    '.sk-main canvas{box-shadow:0 0 0 4px #d8b282,0 0 0 5px #b98e5a,0 8px 20px rgba(120,80,30,.18)}',
    '.sk-chain{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 4px}',
    '.sk-step{display:inline-flex;opacity:.28;filter:grayscale(.8);transition:opacity .3s,filter .3s,transform .3s}',
    '.sk-step.got{opacity:1;filter:none}',
    '.sk-step.best{transform:scale(1.12)}',
    '.sk-row{position:relative;display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:10px;overflow:hidden}',
    '.sk-row + .sk-row{margin-top:2px}',
    '.sk-row i{position:absolute;left:0;bottom:0;height:3px;background:#f39c12;opacity:.55;border-radius:2px;transition:width .4s}',
    '.sk-row.me{background:var(--surface);font-weight:600}',
    '.sk-row.out{color:var(--text-muted)}',
    '.sk-row.out i{background:#ccc}',
    '.sk-no{width:18px;color:var(--text-muted);font-size:12px;text-align:center}',
    '.sk-who{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.sk-who em{margin-left:6px;font-style:normal;font-size:11px;color:#e74c3c}',
    '.sk-row b{font-variant-numeric:tabular-nums;font-size:15px}',
    '.sk-tips ol{margin:0;padding-left:18px;display:grid;gap:6px;color:var(--text-muted);line-height:1.5}',
    '.sk.sideways{gap:12px;padding:0;align-items:center}',
    '.sk.sideways .sk-side{width:160px;gap:6px;overflow-y:auto}',
    '.sk.sideways .sk-card{padding:6px 8px;font-size:11px}',
    '.sk.sideways .sk-label{font-size:11px;margin-bottom:4px}',
    '.sk.sideways .sk-pit{height:34px}',
    '.sk.sideways .sk-fname{margin-top:2px;font-size:11px}',
    '.sk.sideways .sk-row{padding:4px 6px}',
    '.sk.sideways .sk-tips{display:none}',
    ':root[data-theme="dark"] .sk-chip{background:rgba(90,158,111,.16) !important;border-color:rgba(90,158,111,.4) !important}',
    ':root[data-theme="dark"] .sk-chip.out{background:rgba(231,76,60,.16) !important;border-color:rgba(231,76,60,.4) !important}',
  ].join('\n');

  // Box size from the space the stage really has; on wide screens leave room for both side panels
  function resize(container) {
    if (!canvas || !container) return;
    var wrap = container.querySelector('.sk');
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var fitEl = sideways && (container.closest && container.closest('.board-wrap')) || container;
    var fit = window.boardFit ? window.boardFit(fitEl) : { w: window.innerWidth - 20, h: window.innerHeight - 160 };
    var sideW = sideways ? 160 : SIDE_W;
    var wide = sideways
      ? fit.w >= 120 + sideW * 2 + 24
      : (fit.w >= BOX_W * 1.4 + SIDE_W * 2 + 48 && fit.h >= 420);
    if (wrap) {
      wrap.classList.toggle('sideways', sideways);
      wrap.classList.toggle('wide', wide);
    }
    var availW = wide ? fit.w - sideW * 2 - (sideways ? 24 : 60) : fit.w - 12;
    var availH = wide ? fit.h - (sideways ? 4 : 12) : fit.h - 56; // narrow: score and opponent rows sit above the box
    var minScale = sideways ? 0.25 : 0.6;
    SCALE = Math.max(minScale, Math.min(availW / BOX_W, availH / BOX_H, 1.6));
    var left = document.getElementById('suika-left');
    var right = document.getElementById('suika-right');
    var sideMaxH = sideways ? Math.max(110, fit.h - 4) + 'px' : '';
    if (left) left.style.maxHeight = sideMaxH;
    if (right) right.style.maxHeight = sideMaxH;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = BOX_W * SCALE * dpr;
    canvas.height = BOX_H * SCALE * dpr;
    canvas.style.width = BOX_W * SCALE + 'px';
    canvas.style.height = BOX_H * SCALE + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    drawFrame(); // setting canvas.width wiped it
  }

  var renderer = {
    init: function (container) {
      container.innerHTML = '';
      // A rematch calls init again: stop the old loop and drop the old box, or two loops run at double speed
      if (rafId) cancelAnimationFrame(rafId);
      state = null; // the last game's, until render() brings this one's
      rafId = 0; engine = null; world = null; initialized = false; snapshotRestored = false;
      fruits = []; particles = []; mergeQueue = [];
      acc = 0; lastFrameAt = 0; overflowTimer = 0;
      gameOver = false; dropping = false;
      bestType = 0;
      prevWatermelons = null;
      window._beforeLeaveRoom = saveSnapshot;
      window._beforeGameRestart = clearSnapshot;
      window.injectStylesOnce('suika-styles', CSS);
      var wrap = document.createElement('div');
      wrap.className = 'sk';
      wrap.innerHTML = '<aside class="sk-side" id="suika-left"></aside><div class="sk-main"></div><aside class="sk-side" id="suika-right"></aside>';
      container.appendChild(wrap);
      var main = wrap.querySelector('.sk-main');

      // Opponent bar
      var oppBar = document.createElement('div');
      oppBar.id = 'suika-opp';
      oppBar.style.cssText = 'display:flex;gap:8px;margin-bottom:6px;flex-wrap:wrap;justify-content:center;font-size:12px;';
      main.appendChild(oppBar);

      // Score + next fruit info
      var infoBar = document.createElement('div');
      infoBar.id = 'suika-info';
      infoBar.style.cssText = 'display:flex;gap:16px;align-items:center;margin-bottom:6px;font-size:13px;';
      main.appendChild(infoBar);

      canvas = document.createElement('canvas');
      canvas.style.cssText = 'touch-action:none;cursor:crosshair;border-radius:6px;';
      main.appendChild(canvas);
      ctx = canvas.getContext('2d');

      resize(container);
      if (window._suikaResize) window.removeEventListener('resize', window._suikaResize);
      window._suikaResize = function () { resize(container); };
      window.addEventListener('resize', window._suikaResize);

      // Input handlers
      function handleInput(cx) {
        var r = canvas.getBoundingClientRect();
        var scaleX = r.width > 0 ? (BOX_W / r.width) : (1 / SCALE);
        aimLineX = Math.max(FRUITS[dropFruitType].r + 2, Math.min(cx * scaleX, BOX_W - FRUITS[dropFruitType].r - 2));
      }
      canvas.addEventListener('mousemove', function (e) {
        var r = canvas.getBoundingClientRect();
        handleInput(e.clientX - r.left);
      });
      canvas.addEventListener('touchstart', function (e) {
        e.preventDefault();
        if (e.touches && e.touches[0]) {
          var r = canvas.getBoundingClientRect();
          handleInput(e.touches[0].clientX - r.left);
        }
      }, { passive: false });
      canvas.addEventListener('touchmove', function (e) {
        e.preventDefault();
        if (e.touches && e.touches[0]) {
          var r = canvas.getBoundingClientRect();
          handleInput(e.touches[0].clientX - r.left);
        }
      }, { passive: false });
      canvas.addEventListener('click', function (e) {
        var r = canvas.getBoundingClientRect();
        handleInput(e.clientX - r.left);
        drop(aimLineX);
      });
      canvas.addEventListener('touchend', function (e) {
        e.preventDefault();
        if (e.changedTouches && e.changedTouches[0]) {
          var r = canvas.getBoundingClientRect();
          handleInput(e.changedTouches[0].clientX - r.left);
        }
        drop(aimLineX);
      }, { passive: false });

      waitForMatter(function (M) {
        initPhysics(M);
        initialized = true;
        restoreSnapshot();
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(loop);
        // The first state usually arrives while the physics library is still loading, and render() skips it
        if (state) renderer.render(state, container, playerIndex, state.winner);
      });
    },

    render: function (st, container, pi, winner) {
      state = st;
      playerIndex = pi;
      var wm = (st && Array.isArray(st.watermelons)) ? st.watermelons : null;
      if (wm) {
        var isNewSk = prevWatermelons && (prevWatermelons.length !== wm.length || (wm.every(function(v) { return v === 0; }) && prevWatermelons.some(function(v) { return v > 0; })));
        if (prevWatermelons === null || isNewSk) {
          prevWatermelons = wm.slice();
        } else {
          var skPlayers = window._players || window.gamePlayers || [];
          for (var wi = 0; wi < wm.length; wi++) {
            if (wm[wi] > (prevWatermelons[wi] || 0) && window.Motion && window.Motion.announce) {
              var wmWho = wi === pi ? _t('sk_side_you') : (skPlayers[wi] ? skPlayers[wi].name : (window.getPlayerName ? window.getPlayerName(wi) : (_t('sk_player') + (wi + 1))));
              window.Motion.announce(_tf('sk_ann_watermelon', wmWho), { icon: '🍉', tone: 'gain' });
            }
          }
          prevWatermelons = wm.slice();
        }
      }

      if (!initialized) return;
      var restored = restoreSnapshot();

      // Update next fruit from server state
      if (st.next && st.next[pi] !== undefined) {
        nextFruitType = st.next[pi];
      }
      if (!restored && st.current && st.current[pi] !== undefined) {
        dropFruitType = st.current[pi];
      }

      // Info bar
      var infoBar = document.getElementById('suika-info');
      if (infoBar) {
        var nextInfo = FRUITS[nextFruitType];
        infoBar.innerHTML = '<span>' + _t('sk_score_label') + '<b>' + (st.scores && st.scores[pi] || 0) + '</b></span>' +
          '<span>' + _t('sk_next_label') + ballHtml(nextFruitType, 24) + ' ' + (window.__ACTIVE_LANG === 'en' ? (nextInfo.nameEn || nextInfo.name) : nextInfo.name) + '</span>';
      }

      // Opponent bar
      var oppBar = document.getElementById('suika-opp');
      if (oppBar) {
        oppBar.innerHTML = '';
        var players = window._players || [];
        for (var i = 0; i < (st._playerCount || 0); i++) {
          if (i === pi) continue;
          var pname = players[i] ? players[i].name : (_t('sk_player') + (i + 1));
          var elim = st.eliminated && st.eliminated[i];
          var chip = document.createElement('div');
          chip.className = 'sk-chip' + (elim ? ' out' : '');
          chip.style.cssText = 'padding:3px 10px;border-radius:12px;background:' + (elim ? '#fee' : '#f0f9f0') + ';border:1px solid ' + (elim ? '#fcc' : '#c0e0c0') + ';';
          chip.textContent = pname + ': ' + (elim ? '' : (st.scores && st.scores[i] || 0) + _t('sk_pts'));
          if (elim && window.GameIcons) chip.insertAdjacentHTML('beforeend', gIcon('cross'));
          oppBar.appendChild(chip);
        }
      }

      // Check win/loss
      if (winner !== null && winner !== undefined && !gameOver) {
        if (winner === pi) {
          // Show win overlay
        }
      }
      if (st.eliminated && st.eliminated[pi] && !gameOver) {
        gameOver = true;
      }
      updateSides();
      resize(container);
    },
  };
  window.gameRenderers.set('suikabattle', renderer);
})();
