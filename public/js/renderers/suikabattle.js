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
  var ROCK_R = 28;
  var ROCK_MS = 20000;
  var FOG_MS = 4000;
  var MIRROR_MS = 5000;
  var ITEM_ICONS = {
    rock: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 17l-2-5 4-6h8l4 6-3 5z" fill="#7f8c8d" stroke="#566573" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 10l3 2 2-3" fill="none" stroke="#d5dbdb" stroke-width="1.4" stroke-linecap="round"/></svg>',
    fog: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 16h10a3.5 3.5 0 0 0 .6-6.9A4.8 4.8 0 0 0 8.5 8a3.8 3.8 0 0 0-1.5 8z" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    mirror: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 8l-4 4 4 4M17 8l4 4-4 4M3 12h18" fill="none" stroke="#8e44ad" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    clean: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" fill="#2ecc71" stroke="#1e8449" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  };
  var canvas, ctx, engine, world, Matter;
  var walls = { left: null, right: null, bottom: null };
  var fruits = []; // [{body, type, merged, isRock?, expiresAt?, flashAt?}]
  var dropping = false;
  var dropX = BOX_W / 2;
  var dropFruitType = 0;
  var nextFruitType = 0;
  var particles = []; // juice drops, rock shards and the ring of a merge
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
  var seenSeq = null; // last processed item attack sequence (null before first render so reconnects skip old attacks)
  var fogEndAt = 0;   // performance.now() timestamp when fog clears
  var mirrorEndAt = 0; // performance.now() timestamp when mirror control clears
  var selectedItemIdx = -1;
  var itemsActive = false;
  var lastItemsKey = '';
  var lastTargetsKey = '';
  var lastFxKey = '';

  function isItemsOn(st) {
    if (!st || (st._playerCount || 0) < 2) return false;
    var o = st._options;
    return !!(o && (o.suikaItems === true || o.suikaItems === 'true'));
  }

  function isFogged() { return performance.now() < fogEndAt; }
  function isMirrored() { return performance.now() < mirrorEndAt; }
  function itemLabel(item) { return _t('sk_item_' + item); }
  function seatName(seat) {
    if (seat === playerIndex) return _t('sk_side_you');
    var players = window._players || window.gamePlayers || [];
    if (players[seat] && players[seat].name) return players[seat].name;
    return window.getPlayerName ? window.getPlayerName(seat) : (_t('sk_player') + (seat + 1));
  }

  function snapshotKey() {
    var roomId = sessionStorage.getItem('roomId') || 'local';
    var idx = playerIndex !== undefined && playerIndex !== null ? playerIndex : sessionStorage.getItem('playerIndex');
    return 'suikabattle.snapshot.' + roomId + '.' + idx;
  }

  function saveSnapshot() {
    if (!Matter || !world || !state || playerIndex === undefined || playerIndex === null) return;
    try {
      var now = performance.now();
      var data = {
        version: 1,
        roomId: sessionStorage.getItem('roomId') || '',
        playerIndex: playerIndex,
        gameId: state.gameId,
        dropFruitType: dropFruitType,
        nextFruitType: nextFruitType,
        aimLineX: aimLineX,
        gameOver: gameOver,
        fruits: fruits.filter(function(f) { return f && f.body && !f.merged; }).map(function(f) {
          var item = {
            type: f.type,
            x: f.body.position.x,
            y: f.body.position.y,
            vx: f.body.velocity.x,
            vy: f.body.velocity.y,
            angle: f.body.angle,
            angularVelocity: f.body.angularVelocity,
          };
          if (f.isRock) {
            item.isRock = true;
            item.remainMs = Math.max(0, Math.round((f.expiresAt || now) - now));
          }
          return item;
        }),
      };
      sessionStorage.setItem(snapshotKey(), JSON.stringify(data));
    } catch (e) {}
  }

  function clearSnapshot() {
    try { sessionStorage.removeItem(snapshotKey()); } catch (e) {}
  }

  function restoreSnapshot() {
    if (!Matter || !world || !state || snapshotRestored || playerIndex === undefined || playerIndex === null) return false;
    snapshotRestored = true;
    try {
      var raw = sessionStorage.getItem(snapshotKey());
      if (!raw) return false;
      var data = JSON.parse(raw);
      // A box left over from an earlier game in this room stays out: the host may start the next one from any page
      if (!data || data.version !== 1 || data.playerIndex !== playerIndex || data.gameId !== state.gameId || !Array.isArray(data.fruits)) return false;
      fruits.slice().forEach(removeFruit);
      data.fruits.forEach(function(item) {
        var body;
        if (item.isRock) {
          if (typeof item.remainMs === 'number' && item.remainMs <= 0) return;
          body = addRock(item.x, item.y, item.remainMs || ROCK_MS);
        } else {
          if (item.type < 0 || item.type >= FRUITS.length) return;
          body = addFruit(item.x, item.y, item.type);
        }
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
    // Thick, and higher than the box: a full box presses small fruits right through a thin wall
    var T = 200, sideH = BOX_H * 2 + T, sideY = T / 2;
    walls.left = Matter.Bodies.rectangle(-T / 2, sideY, T, sideH, wallOpts);
    walls.right = Matter.Bodies.rectangle(BOX_W + T / 2, sideY, T, sideH, wallOpts);
    walls.bottom = Matter.Bodies.rectangle(BOX_W / 2, BOX_H + T / 2, BOX_W, T, wallOpts);
    Matter.World.add(world, [walls.left, walls.right, walls.bottom]);

    // Equal fruits that touch are queued here and merged once the step is over (bodies cannot be removed mid-step)
    Matter.Events.on(engine, 'collisionStart', function (ev) {
      ev.pairs.forEach(function (pair) {
        var a = getFruit(pair.bodyA.id);
        var b = getFruit(pair.bodyB.id);
        if (a && b) queueMerge(a, b);
      });
    });
  }

  function queueMerge(a, b) {
    if (a.isRock || b.isRock || a.merged || b.merged || a.type !== b.type) return;
    a.merged = b.merged = true;
    mergeQueue.push([a, b]);
  }

  // A fruit is a polygon to Matter, a little smaller than the circle on the screen: twins can lie side by side
  // and look as if they touch without a collision
  function mergeTouching() {
    for (var i = 0; i < fruits.length; i++) {
      for (var j = i + 1; j < fruits.length; j++) {
        var a = fruits[i], b = fruits[j];
        if (a.isRock || b.isRock || a.type !== b.type) continue;
        var dx = a.body.position.x - b.body.position.x, dy = a.body.position.y - b.body.position.y, reach = FRUITS[a.type].r * 2;
        if (dx * dx + dy * dy <= reach * reach) queueMerge(a, b);
      }
    }
  }

  function burstColor(x, y, r, color, count) {
    particles.push({ ring: true, x: x, y: y, r: r, life: 1, color: color });
    if (window.Motion && window.Motion.reduced && window.Motion.reduced()) return;
    for (var i = 0; i < count; i++) {
      var a = (i + Math.random() * 0.6) / count * Math.PI * 2, v = 1.6 + Math.random() * 2.2;
      particles.push({ x: x + Math.cos(a) * r * 0.7, y: y + Math.sin(a) * r * 0.7, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.2, life: 1, color: color, r: 2 + Math.random() * 2.6 });
    }
  }

  function burst(x, y, type) {
    burstColor(x, y, FRUITS[type].r, FRUITS[type].color, 8 + type);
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

  function addRock(x, y, remainMs) {
    var body = Matter.Bodies.circle(x, y, ROCK_R, {
      restitution: 0.15,
      friction: 0.6,
      frictionAir: 0.008,
      density: 0.004,
      label: 'rock',
    });
    Matter.World.add(world, body);
    fruits.push({
      body: body,
      type: -1,
      isRock: true,
      merged: false,
      expiresAt: performance.now() + (remainMs > 0 ? remainMs : ROCK_MS),
      flashAt: performance.now(),
      px: x,
      py: y,
      pa: body.angle,
    });
    return body;
  }

  function dropOrRestartRock(remainMs) {
    if (!Matter || !world) return;
    var dur = remainMs > 0 ? remainMs : ROCK_MS;
    var existing = fruits.find(function (f) { return f.isRock && !f.merged; });
    if (existing) {
      // Restart timer instead of stacking multiple rocks
      existing.expiresAt = performance.now() + dur;
      existing.flashAt = performance.now();
      burstColor(existing.body.position.x, existing.body.position.y, ROCK_R, '#7f8c8d', 8);
    } else {
      var x = ROCK_R + 12 + Math.random() * (BOX_W - ROCK_R * 2 - 24);
      addRock(x, ROCK_R + 4, dur);
    }
    saveSnapshot();
  }

  function cleanSmallestFruits(count) {
    if (!Matter || !world) return;
    var list = fruits.filter(function (f) { return !f.isRock && !f.merged; });
    list.sort(function (a, b) {
      return a.type - b.type || a.body.position.y - b.body.position.y;
    });
    var victims = list.slice(0, count);
    victims.forEach(function (f) {
      burstColor(f.body.position.x, f.body.position.y, FRUITS[f.type].r, '#2ecc71', 8);
      removeFruit(f);
    });
    if (victims.length) saveSnapshot();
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
      if (f.isRock) continue;
      if (f.body.position.y - FRUITS[f.type].r < DANGER_Y - 10 && Math.abs(f.body.velocity.y) < 0.5) {
        return true;
      }
    }
    return false;
  }

  function drawRock(fx, fy, angle, remainSec, flash) {
    var r = ROCK_R * SCALE;
    var shakeX = 0, shakeY = 0;
    var reduced = window.Motion && window.Motion.reduced && window.Motion.reduced();
    if (!reduced && remainSec > 0 && remainSec <= 3) {
      shakeX = Math.sin(performance.now() / 35) * 1.5 * SCALE;
      shakeY = Math.cos(performance.now() / 42) * 1.0 * SCALE;
    }
    ctx.save();
    ctx.translate(fx + shakeX, fy + shakeY);
    ctx.save();
    ctx.rotate(angle || 0);
    ctx.beginPath();
    var pts = [[-0.85, -0.35], [-0.45, -0.92], [0.35, -0.95], [0.88, -0.45], [0.95, 0.25], [0.55, 0.85], [-0.25, 0.94], [-0.88, 0.52]];
    ctx.moveTo(pts[0][0] * r, pts[0][1] * r);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * r, pts[i][1] * r);
    ctx.closePath();
    ctx.fillStyle = flash ? '#95a5a6' : '#7f8c8d';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, 2 * SCALE);
    ctx.strokeStyle = '#4f5b62';
    ctx.stroke();
    // Highlight facet & crack
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(-0.42 * r, -0.82 * r); ctx.lineTo(0.28 * r, -0.84 * r); ctx.lineTo(0.08 * r, -0.1 * r); ctx.lineTo(-0.62 * r, -0.22 * r);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3d474c';
    ctx.lineWidth = Math.max(1, 1.3 * SCALE);
    ctx.beginPath();
    ctx.moveTo(-0.18 * r, -0.12 * r); ctx.lineTo(0.15 * r, 0.18 * r); ctx.lineTo(0.02 * r, 0.52 * r);
    ctx.stroke();
    ctx.restore();
    // Countdown label
    var label = String(Math.max(0, Math.ceil(remainSec)));
    ctx.font = 'bold ' + Math.max(11, Math.round(13 * SCALE)) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(20,24,28,0.85)';
    ctx.strokeText(label, 0, 1);
    ctx.fillStyle = remainSec <= 3 ? '#ffd166' : '#ffffff';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  function drawFogOverlay(ox, oy, cW, cH, remainSec) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, cW, cH);
    ctx.clip();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.86)';
    ctx.fillRect(ox, oy, cW, cH);
    var puffs = [
      [0.2, 0.25, 0.36], [0.72, 0.22, 0.42], [0.46, 0.48, 0.45],
      [0.18, 0.72, 0.38], [0.8, 0.68, 0.4], [0.5, 0.84, 0.36],
    ];
    for (var i = 0; i < puffs.length; i++) {
      var px = ox + puffs[i][0] * cW, py = oy + puffs[i][1] * cH, pr = puffs[i][2] * cW;
      var g = ctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
      g.addColorStop(0, 'rgba(248, 250, 252, 0.96)');
      g.addColorStop(1, 'rgba(203, 213, 225, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(51, 65, 85, 0.9)';
    ctx.font = 'bold ' + Math.max(14, Math.round(16 * SCALE)) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(_t('sk_fx_fog') + ' ' + Math.max(1, Math.ceil(remainSec)) + 's', ox + cW / 2, oy + cH / 2);
    ctx.restore();
  }

  function drawMirrorBanner(ox, oy, cW, remainSec) {
    var bh = Math.max(20, Math.round(24 * SCALE));
    ctx.save();
    ctx.fillStyle = 'rgba(142, 68, 173, 0.88)';
    ctx.fillRect(ox, oy, cW, bh);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + Math.max(11, Math.round(12 * SCALE)) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⇄ ' + _t('sk_fx_mirror') + ' ' + Math.max(1, Math.ceil(remainSec)) + 's', ox + cW / 2, oy + bh / 2);
    ctx.restore();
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
    var mirrored = now < mirrorEndAt;
    if (!dropping && !gameOver) {
      ctx.strokeStyle = mirrored ? 'rgba(142,68,173,0.7)' : 'rgba(200,164,92,0.5)'; ctx.lineWidth = mirrored ? 1.5 : 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(ox + aimLineX * SCALE, oy); ctx.lineTo(ox + aimLineX * SCALE, oy + landY(aimLineX, FRUITS[dropFruitType].r) * SCALE); ctx.stroke();
      ctx.setLineDash([]);
      // Held fruit at its real size, so its width can be judged before dropping
      ctx.save();
      ctx.globalAlpha = 0.85;
      drawFruit(dropFruitType, ox + aimLineX * SCALE, oy + holdY(dropFruitType) * SCALE, 0);
      ctx.restore();
    }

    // Fruits & rocks
    fruits.forEach(function (f) {
      if (f.merged) return;
      var p = f.body.position;
      var fx = ox + (f.px + (p.x - f.px) * mix) * SCALE;
      var fy = oy + (f.py + (p.y - f.py) * mix) * SCALE;
      var fa = f.pa + (f.body.angle - f.pa) * mix;
      if (f.isRock) {
        drawRock(fx, fy, fa, Math.max(0, (f.expiresAt - now) / 1000), f.flashAt && now - f.flashAt < 250);
      } else {
        // between two physics steps: blend, so 90/120 Hz screens stay smooth
        drawFruit(f.type, fx, fy, fa, growOf(f, now));
      }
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

    if (now < fogEndAt && !gameOver) {
      drawFogOverlay(ox, oy, cW, cH, (fogEndAt - now) / 1000);
    }
    if (mirrored && !gameOver) {
      drawMirrorBanner(ox, oy, cW, (mirrorEndAt - now) / 1000);
    }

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
      var fr = f.isRock ? ROCK_R : FRUITS[f.type].r;
      var dx = f.body.position.x - x, sum = fr + r;
      if (!f.merged && Math.abs(dx) < sum) y = Math.min(y, f.body.position.y - Math.sqrt(sum * sum - dx * dx));
    });
    return Math.max(y, holdY(dropFruitType));
  }

  var rafId;
  var overflowTimer = 0;
  function step() {
    var now = performance.now();
    fruits.forEach(function (f) { f.px = f.body.position.x; f.py = f.body.position.y; f.pa = f.body.angle; });
    Matter.Engine.update(engine, STEP_MS);
    mergeTouching();
    mergePairs();
    var rockCrumbed = false;
    for (var ri = fruits.length - 1; ri >= 0; ri--) {
      var rf = fruits[ri];
      if (rf.isRock && !rf.merged && now >= rf.expiresAt) {
        burstColor(rf.body.position.x, rf.body.position.y, ROCK_R, '#95a5a6', 12);
        removeFruit(rf);
        rockCrumbed = true;
      }
    }
    if (rockCrumbed) saveSnapshot();
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      if (!p.ring) { p.x += p.vx; p.y += p.vy; p.vy += 0.2; }
      p.life -= p.ring ? 0.07 : 0.04;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (itemsActive) updateFxBar(now);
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

  var esc = window.escapeHtml;
  function fruitName(info) { return window._pick(info.name, info.nameEn); }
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

  function aliveOpponents(st, pi) {
    var list = [];
    var n = (st && st._playerCount) || 0;
    for (var i = 0; i < n; i++) {
      if (i !== pi && !(st.eliminated && st.eliminated[i])) list.push(i);
    }
    return list;
  }

  function updateFxBar(now) {
    var bar = document.getElementById('suika-fx');
    if (!bar) return;
    var fogSec = now < fogEndAt ? Math.ceil((fogEndAt - now) / 1000) : 0;
    var mirSec = now < mirrorEndAt ? Math.ceil((mirrorEndAt - now) / 1000) : 0;
    var rock = fruits.find(function (f) { return f.isRock && !f.merged; });
    var rockSec = rock ? Math.max(0, Math.ceil((rock.expiresAt - now) / 1000)) : 0;
    var key = fogSec + ':' + mirSec + ':' + rockSec;
    if (key === lastFxKey) return;
    lastFxKey = key;
    if (!fogSec && !mirSec && !rockSec) {
      bar.style.display = 'none';
      bar.innerHTML = '';
      return;
    }
    bar.style.display = 'flex';
    var html = '';
    if (rockSec > 0) html += '<span class="sk-fx-pill sk-fx-rock">' + ITEM_ICONS.rock + ' ' + _t('sk_fx_rock') + ' ' + rockSec + 's</span>';
    if (fogSec > 0) html += '<span class="sk-fx-pill sk-fx-fog">' + ITEM_ICONS.fog + ' ' + _t('sk_fx_fog') + ' ' + fogSec + 's</span>';
    if (mirSec > 0) html += '<span class="sk-fx-pill sk-fx-mirror">' + ITEM_ICONS.mirror + ' ' + _t('sk_fx_mirror') + ' ' + mirSec + 's</span>';
    bar.innerHTML = html;
  }

  function handleItemClick(idx) {
    if (!state || gameOver || !itemsActive) return;
    var hand = (state.items && state.items[playerIndex]) || [];
    var item = hand[idx];
    if (!item) return;
    if (item === 'clean') {
      selectedItemIdx = -1;
      wsSend({ type: 'use_item', itemIndex: idx });
      updateItemBar();
      return;
    }
    var opps = aliveOpponents(state, playerIndex);
    if (!opps.length) return;
    if (opps.length === 1) {
      selectedItemIdx = -1;
      wsSend({ type: 'use_item', itemIndex: idx, target: opps[0] });
    } else {
      selectedItemIdx = selectedItemIdx === idx ? -1 : idx;
    }
    updateItemBar();
  }

  function updateItemBar() {
    var bar = document.getElementById('suika-items');
    var tgtBar = document.getElementById('suika-targets');
    if (!bar || !tgtBar) return;
    var show = itemsActive && !gameOver && state && !(state.eliminated && state.eliminated[playerIndex]);
    if (!show) {
      if (lastItemsKey !== 'hidden') {
        lastItemsKey = 'hidden';
        bar.style.display = 'none';
        bar.innerHTML = '';
      }
      if (lastTargetsKey !== 'hidden') {
        lastTargetsKey = 'hidden';
        tgtBar.style.display = 'none';
        tgtBar.innerHTML = '';
      }
      selectedItemIdx = -1;
      return;
    }

    var hand = (state.items && Array.isArray(state.items[playerIndex])) ? state.items[playerIndex] : [];
    if (selectedItemIdx >= hand.length || !hand[selectedItemIdx] || hand[selectedItemIdx] === 'clean') {
      selectedItemIdx = -1;
    }
    var opps = aliveOpponents(state, playerIndex);
    if (opps.length <= 1) selectedItemIdx = -1;

    var iKey = hand.join(',') + '|' + selectedItemIdx + '|' + opps.length;
    if (iKey !== lastItemsKey) {
      lastItemsKey = iKey;
      bar.style.display = 'flex';
      bar.innerHTML = '';
      for (var slot = 0; slot < 2; slot++) {
        var it = hand[slot];
        var btn = document.createElement('button');
        btn.type = 'button';
        if (it) {
          btn.className = 'sk-item-btn' + (selectedItemIdx === slot ? ' is-sel' : '');
          btn.disabled = it !== 'clean' && opps.length === 0;
          btn.innerHTML = (ITEM_ICONS[it] || '') + '<span class="sk-item-name">' + esc(itemLabel(it)) + '</span>';
          btn.title = itemLabel(it);
          (function (s) {
            btn.addEventListener('click', function () { handleItemClick(s); });
          })(slot);
        } else {
          btn.className = 'sk-item-btn is-empty';
          btn.disabled = true;
          btn.textContent = _t('sk_item_empty');
        }
        bar.appendChild(btn);
      }
    }

    var tKey = selectedItemIdx >= 0 ? (selectedItemIdx + '|' + opps.join(',')) : 'none';
    if (tKey !== lastTargetsKey) {
      lastTargetsKey = tKey;
      if (selectedItemIdx < 0 || !opps.length) {
        tgtBar.style.display = 'none';
        tgtBar.innerHTML = '';
      } else {
        tgtBar.style.display = 'flex';
        tgtBar.innerHTML = '';
        var lbl = document.createElement('span');
        lbl.className = 'sk-target-lbl';
        lbl.textContent = _t('sk_pick_target');
        tgtBar.appendChild(lbl);
        opps.forEach(function (oppSeat) {
          var tBtn = document.createElement('button');
          tBtn.type = 'button';
          tBtn.className = 'sk-target-btn';
          tBtn.textContent = seatName(oppSeat);
          tBtn.addEventListener('click', function () {
            var idx = selectedItemIdx;
            selectedItemIdx = -1;
            wsSend({ type: 'use_item', itemIndex: idx, target: oppSeat });
            updateItemBar();
          });
          tgtBar.appendChild(tBtn);
        });
        var cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'sk-target-btn is-cancel';
        cancelBtn.textContent = _t('sk_item_cancel');
        cancelBtn.addEventListener('click', function () {
          selectedItemIdx = -1;
          updateItemBar();
        });
        tgtBar.appendChild(cancelBtn);
      }
    }
  }

  function applyItemEvent(ev, serverNow, pi) {
    if (!ev || typeof ev !== 'object') return;
    if (ev.to === pi) {
      var remain = typeof ev.until === 'number' ? Math.max(500, ev.until - serverNow) : 0;
      if (ev.item === 'rock') {
        dropOrRestartRock(remain > 0 ? Math.min(ROCK_MS, remain) : ROCK_MS);
      } else if (ev.item === 'fog') {
        fogEndAt = performance.now() + (remain > 0 ? Math.min(FOG_MS, remain) : FOG_MS);
      } else if (ev.item === 'mirror') {
        mirrorEndAt = performance.now() + (remain > 0 ? Math.min(MIRROR_MS, remain) : MIRROR_MS);
      } else if (ev.item === 'clean') {
        cleanSmallestFruits(3);
      }
    }
    if (window.showToast) {
      if (ev.to === pi && ev.from !== pi) {
        window.showToast(_tf('sk_toast_hit_by', seatName(ev.from), itemLabel(ev.item)));
      } else if (ev.from === pi && ev.to !== pi) {
        window.showToast(_tf('sk_toast_used_on', seatName(ev.to), itemLabel(ev.item)));
      } else if (ev.from === pi && ev.to === pi && ev.item === 'clean') {
        window.showToast(_tf('sk_toast_used_clean', itemLabel('clean')));
      }
    }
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
    '.sk-items{display:none;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;width:100%;max-width:340px;margin-top:8px;min-width:0;box-sizing:border-box}',
    '.sk-item-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:1 1 0;min-width:96px;min-height:44px;padding:6px 10px;border-radius:12px;border:1.5px solid var(--border);background:var(--ge-paper,var(--surface));color:var(--ge-ink,var(--text));font:inherit;font-size:13px;font-weight:600;cursor:pointer;touch-action:manipulation;box-sizing:border-box;transition:transform 120ms ease,border-color 120ms ease}',
    '.sk-item-btn:active:not(:disabled){transform:scale(0.96)}',
    '.sk-item-btn.is-sel{border-color:var(--ge-gold,var(--accent));box-shadow:0 0 0 2px var(--accent-glow,rgba(200,164,92,0.3))}',
    '.sk-item-btn.is-empty{opacity:.5;border-style:dashed;cursor:default;font-weight:400;color:var(--text-muted);background:var(--bg)}',
    '.sk-item-btn:disabled{cursor:default}',
    '.sk-item-btn:focus-visible,.sk-target-btn:focus-visible{outline:2px solid var(--ge-gold,var(--accent));outline-offset:2px}',
    '.sk-item-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sk-targets{display:none;gap:6px;justify-content:center;align-items:center;flex-wrap:wrap;width:100%;max-width:340px;margin-top:6px;min-width:0;box-sizing:border-box}',
    '.sk-target-lbl{font-size:12px;color:var(--text-muted);font-weight:600}',
    '.sk-target-btn{min-height:40px;min-width:44px;padding:4px 12px;border-radius:999px;border:1px solid var(--ge-gold,var(--accent));background:var(--ge-paper,var(--surface));color:var(--ge-ink,var(--text));font:inherit;font-size:13px;font-weight:600;cursor:pointer;touch-action:manipulation}',
    '.sk-target-btn.is-cancel{border-color:var(--border);color:var(--text-muted)}',
    '.sk-fx-bar{display:none;gap:6px;justify-content:center;align-items:center;flex-wrap:wrap;margin-bottom:4px;max-width:100%;min-width:0}',
    '.sk-fx-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:var(--bg);color:var(--ge-ink,var(--text));border:1px solid var(--border);font-variant-numeric:tabular-nums}',
    '.sk-fx-pill.sk-fx-rock{border-color:#7f8c8d}',
    '.sk-fx-pill.sk-fx-fog{border-color:#64748b}',
    '.sk-fx-pill.sk-fx-mirror{border-color:#8e44ad}',
    '.sk.sideways .sk-items{margin-top:4px;gap:6px;max-width:260px}',
    '.sk.sideways .sk-item-btn{min-height:40px;padding:4px 8px;font-size:12px;min-width:80px}',
    '.sk.sideways .sk-targets{margin-top:4px;max-width:260px}',
    '@media (hover: hover){.sk-item-btn:not(:disabled):hover{border-color:var(--ge-gold,var(--accent))}.sk-target-btn:hover{background:var(--accent-dim,rgba(200,164,92,0.12))}}',
    '@media (prefers-reduced-motion: reduce){.sk-item-btn,.sk-step,.sk-row i{transition:none !important;transform:none !important}}',
    ':root[data-theme="dark"] .sk-chip{background:rgba(90,158,111,.16) !important;border-color:rgba(90,158,111,.4) !important}',
    ':root[data-theme="dark"] .sk-chip.out{background:rgba(231,76,60,.16) !important;border-color:rgba(231,76,60,.4) !important}',
    ':root[data-theme="dark"] .sk-item-btn{background:var(--surface);border-color:var(--border);color:var(--text)}',
    ':root[data-theme="dark"] .sk-item-btn.is-empty{background:rgba(255,255,255,0.03);color:var(--text-muted)}',
    ':root[data-theme="dark"] .sk-target-btn{background:var(--surface);color:var(--text)}',
    ':root[data-theme="dark"] .sk-fx-pill{background:var(--surface);color:var(--text)}',
  ].join('\n');

  var lastSideways = false;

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
    // the side cards draw smaller fruit on a sideways phone: redraw them when it turns
    if (sideways !== lastSideways) { lastSideways = sideways; updateSides(); }
    var extraItemH = itemsActive ? (sideways ? 48 : 58) : 0;
    var availW = wide ? fit.w - sideW * 2 - (sideways ? 24 : 60) : fit.w - 12;
    var availH = wide ? fit.h - (sideways ? 4 : 12) - extraItemH : fit.h - 56 - extraItemH; // narrow: score and opponent rows sit above the box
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
      seenSeq = null;
      fogEndAt = 0;
      mirrorEndAt = 0;
      selectedItemIdx = -1;
      itemsActive = false;
      lastItemsKey = '';
      lastTargetsKey = '';
      lastFxKey = '';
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

      // Active item effect pills & item bar (hidden unless suikaItems is on with 2+ players)
      var fxBar = document.createElement('div');
      fxBar.id = 'suika-fx';
      fxBar.className = 'sk-fx-bar';
      main.appendChild(fxBar);

      var itemBar = document.createElement('div');
      itemBar.id = 'suika-items';
      itemBar.className = 'sk-items';
      main.appendChild(itemBar);

      var targetBar = document.createElement('div');
      targetBar.id = 'suika-targets';
      targetBar.className = 'sk-targets';
      main.appendChild(targetBar);

      resize(container);
      if (window._suikaResize) window.removeEventListener('resize', window._suikaResize);
      window._suikaResize = function () { resize(container); };
      window.addEventListener('resize', window._suikaResize);

      // Input handlers
      function handleInput(cx) {
        var r = canvas.getBoundingClientRect();
        var w = r.width > 0 ? r.width : (BOX_W * SCALE);
        var effCx = isMirrored() ? (w - cx) : cx;
        var scaleX = r.width > 0 ? (BOX_W / r.width) : (1 / SCALE);
        aimLineX = Math.max(FRUITS[dropFruitType].r + 2, Math.min(effCx * scaleX, BOX_W - FRUITS[dropFruitType].r - 2));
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
      // Started again from the waiting room, or mid-game: the page keeps this renderer, so empty the box here
      if (state && st && st.gameId !== state.gameId) renderer.init(container);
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

      itemsActive = isItemsOn(st);
      var seq = (st && typeof st.attackSeq === 'number') ? st.attackSeq : 0;
      var serverNow = (st && typeof st.serverNow === 'number') ? st.serverNow : Date.now();
      if (seenSeq === null) {
        // First state after join or reconnect: do NOT replay old attacks or toasts
        seenSeq = seq;
        if (itemsActive && st.effects && st.effects[pi]) {
          var myEff = st.effects[pi];
          if (myEff.fogUntil > serverNow) fogEndAt = performance.now() + Math.min(FOG_MS, myEff.fogUntil - serverNow);
          if (myEff.mirrorUntil > serverNow) mirrorEndAt = performance.now() + Math.min(MIRROR_MS, myEff.mirrorUntil - serverNow);
        }
      } else if (seq > seenSeq) {
        if (itemsActive && Array.isArray(st.itemLog)) {
          var fresh = st.itemLog.filter(function (ev) { return ev && ev.seq > seenSeq; });
          fresh.sort(function (a, b) { return a.seq - b.seq; });
          fresh.forEach(function (ev) { applyItemEvent(ev, serverNow, pi); });
        }
        seenSeq = seq;
      }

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
          '<span>' + _t('sk_next_label') + ballHtml(nextFruitType, 24) + ' ' + fruitName(nextInfo) + '</span>';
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
      updateItemBar();
      updateFxBar(performance.now());
      updateSides();
      resize(container);
    },
  };
  window.gameRenderers.set('suikabattle', renderer);
})();
