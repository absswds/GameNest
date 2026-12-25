// public/js/renderers/sheeptile.js — 羊了个羊（关卡制堆叠三消，重做）
// 读 state.layout 几何 + 自己的 removed/patterns。白底圆角卡牌、暗牌牌背、飞入槽位 + 三连消除动画。
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  var ICONS = ['sheep', 'watermelon', 'carrot', 'corn', 'tomato', 'eggplant', 'chili', 'onion', 'potato', 'mushroom', 'chestnut', 'sunflower', 'grapes', 'broccoli'];
  function gi(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  function art(html) { return window.GameIcons ? window.GameIcons.inHtml(html) : html; }
  function drawPattern(pat, x, y, size) { if (window.GameIcons) window.GameIcons.draw(ctx, ICONS[pat % ICONS.length], x, y, size); }
  // 高对比牌面：不能再使用接近白色的色块，否则 Windows emoji 会像半透明。
  var EMOJI_BG = ['#ffd6d2', '#ffe39b', '#ffd0a8', '#c9f0a8', '#ffc9c9', '#ddcbff', '#ffd0b5', '#ffe3a8', '#f8c6bd', '#ffc9d7', '#e8d19b', '#fff0a8', '#e4c6ff', '#bfeecb'];

  var canvas, ctx, panel, oppBar, wrapEl, stageEl;
  var SIDE_W = 220; // side panel width on wide screens
  var W, H, TS, boardBottom, slotY, slotCS, slotPad;
  var state, playerIndex, winnerIdx = null;
  var rects = {};      // tileId -> {x,y,s,z} 屏幕矩形（当前关卡）
  var curBounds = null;
  // 动画
  var prevSlotLen = 0, prevLevel = 1, prevEliminated = false;
  var anim = { rafId: null, flies: [], merges: [], banners: [], running: false };

  function wsSend(d) { window.makeGameMove && window.makeGameMove(d); }
  function me() { return state.players[playerIndex]; }

  function myPat(tile) {
    var p = state.players[playerIndex];
    if (p.shuffleOverride && p.shuffleOverride[tile.id] !== undefined) return p.shuffleOverride[tile.id];
    var b = state.sameBoard ? 0 : playerIndex;
    return state.patterns[b][tile.id];
  }
  function curLevelTiles() {
    var lv = me().level;
    return state.layout.filter(function (t) { return t.level === lv; });
  }
  function isBlocked(tile, tiles, removed) {
    for (var i = 0; i < tiles.length; i++) {
      var t = tiles[i];
      if (t === tile || removed[t.id]) continue;
      if (t.z > tile.z && Math.abs(t.x - tile.x) < 1 && Math.abs(t.y - tile.y) < 1) return true;
    }
    return false;
  }

  // ---------- 尺寸 / 布局 ----------
  function computeSize() {
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var sideW = sideways ? 160 : SIDE_W;
    var bw = stageEl && stageEl.closest && stageEl.closest('.board-wrap');
    var fitEl = (sideways && bw) || stageEl;
    var fit = window.boardFit && fitEl ? window.boardFit(fitEl) : { w: window.innerWidth - 32, h: window.innerHeight - 210 };
    var wide = sideways
      ? fit.w >= 200 + sideW * 2 + 24
      : (fit.w >= 560 + SIDE_W * 2 + 48 && window.innerHeight >= 600);
    if (wrapEl) {
      wrapEl.classList.toggle('sideways', sideways);
      wrapEl.classList.toggle('wide', wide);
    }
    if (sideways) {
      var availW = wide ? (fit.w - sideW * 2 - 24) : (fit.w - 12);
      W = Math.max(180, Math.min(availW, 420));
      var pH = (panel && panel.offsetHeight ? panel.offsetHeight : 38) + 4 +
        (!wide && oppBar && oppBar.offsetParent ? oppBar.offsetHeight + 4 : 0);
      H = Math.max(115, Math.min(fit.h - pH, 720));
    } else {
      W = Math.max(300, Math.min(window.innerWidth - 12, 560));
      // 高度 = 视口 - 画布顶部 - 道具栏高度(含边距)，保证槽位和道具栏不用滚动就能看到
      // 用 .board-wrap 顶部（#boardArea 会在其中居中，自身位置不稳定）
      var top = bw ? bw.getBoundingClientRect().top + (window.scrollY || 0) : 0;
      var panelH = Math.max(52, panel ? panel.offsetHeight : 0) + 8 +
        (oppBar && oppBar.offsetParent ? oppBar.offsetHeight + 8 : 0);
      var ga = document.getElementById('gameActions');
      panelH += ga && ga.offsetParent ? ga.offsetHeight + 8 : 0; // 底部"离开"操作栏也在流内
      H = top > 0 ? window.innerHeight - top - panelH - 24 : window.innerHeight - 210;
      H = Math.max(360, Math.min(H, 720));
    }
    var left = document.getElementById('sheep-left');
    var right = document.getElementById('sheep-right');
    var sideMaxH = sideways ? Math.max(120, fit.h) + 'px' : '';
    if (left) left.style.maxHeight = sideMaxH;
    if (right) right.style.maxHeight = sideMaxH;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.scale(dpr, dpr);
    layoutBoard();
  }

  function layoutBoard() {
    if (!state) return;
    var tiles = curLevelTiles();
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    tiles.forEach(function (t) {
      if (t.x < minX) minX = t.x; if (t.x > maxX) maxX = t.x;
      if (t.y < minY) minY = t.y; if (t.y > maxY) maxY = t.y;
    });
    curBounds = { minX: minX, maxX: maxX, minY: minY, maxY: maxY };
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    // 槽位条
    slotCS = sideways
      ? Math.min((W - 12) / 7, Math.max(20, Math.floor(H * 0.22)), 56)
      : Math.min((W - 16) / 7, 56);
    slotPad = sideways ? 4 : 8;
    var slotH = slotCS + slotPad * 2;
    boardBottom = H - slotH - (sideways ? 4 : 8);
    slotY = boardBottom + (sideways ? 4 : 8) + slotPad;
    // 棋盘缩放（顶部留关卡标题）
    var topPad = sideways ? 18 : 30, padX = sideways ? 6 : 10;
    var spanX = (maxX - minX) + 1, spanY = (maxY - minY) + 1;
    var availW = W - padX * 2, availH = boardBottom - topPad - (sideways ? 4 : 8);
    TS = Math.min(availW / spanX, availH / spanY, 64);
    var boardW = spanX * TS, boardH = spanY * TS;
    var offX = (W - boardW) / 2, offY = topPad + (availH - boardH) / 2;
    rects = {};
    tiles.forEach(function (t) {
      rects[t.id] = {
        x: offX + (t.x - minX) * TS,
        y: offY + (t.y - minY) * TS - t.z * TS * 0.04,
        s: TS, z: t.z, tile: t
      };
    });
  }

  // ---------- 绘制 ----------
  function drawBoard() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#cfe8d6'; ctx.fillRect(0, 0, W, H);

    // 关卡标题 + 剩余
    var lv = me().level;
    var tiles = curLevelTiles();
    var remain = tiles.filter(function (t) { return !me().removed[t.id]; }).length;
    ctx.fillStyle = '#2e6b46'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + (H < 220 ? 13 : 18) + 'px sans-serif';
    ctx.fillText(_tf('st_level_remaining', lv, remain), W / 2, H < 220 ? 10 : 16);

    // 卡牌：低 z 先画
    var ids = tiles.map(function (t) { return t.id; }).filter(function (id) { return !me().removed[id]; });
    ids.sort(function (a, b) { return rects[a].z - rects[b].z; });
    ids.forEach(function (id) {
      var blocked = isBlocked(rects[id].tile, tiles, me().removed);
      drawTile(rects[id], myPat(rects[id].tile), blocked, rects[id].tile.faceDown);
    });

    drawSlot();
    drawFlies();
    drawBanners();
  }

  function drawTile(r, pat, blocked, faceDown) {
    var x = r.x, y = r.y, s = r.s, pad = s * 0.06;
    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    roundRect(x + pad + 1, y + pad + 3, s - 2 * pad, s - 2 * pad, s * 0.18); ctx.fill();
    if (faceDown && blocked) {
      // 暗牌牌背
      ctx.fillStyle = '#e6d8b8';
      roundRect(x + pad, y + pad, s - 2 * pad, s - 2 * pad, s * 0.18); ctx.fill();
      ctx.strokeStyle = '#c9b78a'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#bfa878'; ctx.font = '800 ' + Math.floor(s * 0.5) + 'px "Nunito", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', x + s / 2, y + s / 2);
    } else {
      // 被遮挡只代表暂时不能点，不应该把牌面画成半透明灰块。
      ctx.fillStyle = EMOJI_BG[pat % EMOJI_BG.length] || '#fff';
      roundRect(x + pad, y + pad, s - 2 * pad, s - 2 * pad, s * 0.18); ctx.fill();
      // 底部立体边
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      roundRect(x + pad, y + s - pad - s * 0.1, s - 2 * pad, s * 0.1, s * 0.06); ctx.fill();
      ctx.strokeStyle = blocked ? '#88998a' : '#8b6d45'; ctx.lineWidth = 2;
      roundRect(x + pad, y + pad, s - 2 * pad, s - 2 * pad, s * 0.18); ctx.stroke();
      drawPattern(pat, x + s / 2, y + s * 0.47, s * 0.68);
      if (blocked) {
        ctx.fillStyle = 'rgba(40,44,40,0.035)';
        roundRect(x + pad, y + pad, s - 2 * pad, s - 2 * pad, s * 0.18); ctx.fill();
      }
    }
  }

  function drawSlot() {
    var slot = me().slot;
    var totalW = 7 * slotCS;
    var startX = (W - totalW) / 2;
    // 槽位托盘
    ctx.fillStyle = '#b9986a';
    roundRect(startX - 6, slotY - 6, totalW + 12, slotCS + 12, 12); ctx.fill();
    for (var i = 0; i < 7; i++) {
      var cx = startX + i * slotCS;
      ctx.fillStyle = '#a6855a';
      roundRect(cx + 2, slotY + 2, slotCS - 4, slotCS - 4, 8); ctx.fill();
      var cell = slot[i];
      if (cell) {
        ctx.fillStyle = EMOJI_BG[cell.pattern % EMOJI_BG.length] || '#fff';
        roundRect(cx + 3, slotY + 3, slotCS - 6, slotCS - 6, 8); ctx.fill();
        drawPattern(cell.pattern, cx + slotCS / 2, slotY + slotCS / 2, slotCS * 0.66);
      }
    }
    // 合并闪光
    var now = Date.now();
    anim.merges = anim.merges.filter(function (m) { return now - m.start < 320; });
    anim.merges.forEach(function (m) {
      var p = (now - m.start) / 320;
      ctx.save(); ctx.globalAlpha = 1 - p;
      ctx.fillStyle = '#fff6c8';
      var cx = startX + m.idx * slotCS;
      roundRect(cx + 3 - p * 6, slotY + 3 - p * 6, slotCS - 6 + p * 12, slotCS - 6 + p * 12, 8); ctx.fill();
      ctx.restore();
    });
  }

  function drawFlies() {
    var now = Date.now();
    anim.flies = anim.flies.filter(function (f) { return now - f.start < f.dur; });
    anim.flies.forEach(function (f) {
      var p = Math.min((now - f.start) / f.dur, 1);
      var e = 1 - Math.pow(1 - p, 3); // ease-out
      var x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e;
      var s = f.s * (1 - 0.25 * e);
      ctx.fillStyle = EMOJI_BG[f.pattern % EMOJI_BG.length] || '#fff';
      roundRect(x, y, s, s, s * 0.18); ctx.fill();
      ctx.strokeStyle = '#e3d9c2'; ctx.lineWidth = 1.5; ctx.stroke();
      drawPattern(f.pattern, x + s / 2, y + s / 2, s * 0.66);
    });
  }

  function drawBanners() {
    var now = Date.now();
    anim.banners = anim.banners.filter(function (b) { return now - b.start < b.dur; });
    anim.banners.forEach(function (b) {
      var p = Math.min((now - b.start) / b.dur, 1);
      var alpha = p < 0.18 ? p / 0.18 : (p > 0.82 ? (1 - p) / 0.18 : 1);
      var y = H * 0.2 - (1 - alpha) * 20;
      ctx.save();
      ctx.globalAlpha = alpha * 0.96;
      ctx.fillStyle = b.bg;
      roundRect(W * 0.18, y, W * 0.64, 52, 22); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, W / 2, y + 26);
      ctx.restore();
    });
  }

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---------- 动画循环 ----------
  function ensureLoop() {
    if (anim.running) return;
    anim.running = true;
    tick();
  }

  function pushBanner(text, bg, dur) {
    anim.banners.push({ text: text, bg: bg, dur: dur || 900, start: Date.now() });
    ensureLoop();
  }
  function tick() {
    drawBoard();
    if (anim.flies.length > 0 || anim.merges.length > 0 || anim.banners.length > 0) {
      anim.rafId = requestAnimationFrame(tick);
    } else {
      anim.running = false;
    }
  }

  // ---------- 交互 ----------
  function onClick(e) {
    if (!state || state.phase !== 'playing' || me().eliminated) return;
    if (winnerIdx !== null) return;
    var r = canvas.getBoundingClientRect();
    var mx = (e.clientX - r.left) * (W / r.width);
    var my = (e.clientY - r.top) * (H / r.height);
    var tiles = curLevelTiles();
    // 与 drawBoard 的绘制顺序一致（z 升序、同 z 按布局顺序），从最上面画的那张往下命中：
    // 同层相邻的牌绘制区域会重叠，必须点中肉眼看到的那一张
    var cand = tiles.filter(function (t) { return !me().removed[t.id]; })
      .sort(function (a, b) { return rects[b.id].z - rects[a.id].z || tiles.indexOf(b) - tiles.indexOf(a); });
    for (var i = 0; i < cand.length; i++) {
      var rc = rects[cand[i].id];
      if (mx >= rc.x && mx <= rc.x + rc.s && my >= rc.y && my <= rc.y + rc.s) {
        if (isBlocked(cand[i], tiles, me().removed)) return; // 被遮挡
        startFly(cand[i]);
        wsSend({ type: 'pick', tileId: cand[i].id });
        return;
      }
    }
  }

  function startFly(tile) {
    var rc = rects[tile.id];
    if (!rc) return;
    var slotLen = me().slot.length;
    var totalW = 7 * slotCS, startX = (W - totalW) / 2;
    anim.flies.push({
      x0: rc.x, y0: rc.y, x1: startX + slotLen * slotCS, y1: slotY,
      s: rc.s, pattern: myPat(tile), start: Date.now(), dur: 240
    });
    ensureLoop();
  }

  // ---------- DOM 面板 ----------
  function buildPanel() {
    if (!panel) return;
    panel.innerHTML = '';
    var p = me();
    var powers = [
      { k: 'power_undo', label: _t('st_undo'), n: p.powers.undo },
      { k: 'power_shuffle', label: _t('st_shuffle'), n: p.powers.shuffle },
      { k: 'power_pop3', label: _t('st_pop3'), n: p.powers.pop3 },
    ];
    powers.forEach(function (pw) {
      var b = document.createElement('button');
      b.className = 'btn';
      b.style.cssText = 'font-size:13px;padding:6px 12px;' + (pw.n <= 0 ? 'opacity:.4;' : '');
      b.innerHTML = art(pw.label) + ' ×' + pw.n;
      b.disabled = pw.n <= 0 || p.eliminated || winnerIdx !== null;
      b.onclick = function () { if (pw.n > 0) wsSend({ type: pw.k }); };
      panel.appendChild(b);
    });
  }

  function buildOppBar() {
    if (!oppBar) return;
    oppBar.innerHTML = '';
    for (var i = 0; i < state._playerCount; i++) {
      if (i === playerIndex) continue;
      var op = state.players[i];
      var lvT = state.layout.filter(function (t) { return t.level === op.level; });
      var remain = lvT.filter(function (t) { return !op.removed[t.id]; }).length;
      var chip = document.createElement('div');
      chip.className = 'st-chip';
      chip.style.cssText = 'padding:4px 10px;border-radius:12px;font-size:12px;background:#fff;border:1px solid var(--border);' + (op.eliminated ? 'opacity:.45;text-decoration:line-through;' : '');
      var nm = (window._players && window._players[i]) ? window._players[i].name : _t('st_player') + (i + 1);
      chip.textContent = nm + _t('st_colon') + _tf('st_opponent_info', op.level, remain) + (op.eliminated ? _t('st_burst_slot') : _tf('st_slot_count', op.slot.length));
      oppBar.appendChild(chip);
    }
  }

  // ---------- 宽屏侧栏 ----------
  var esc = window.escapeHtml;
  function pname(i) {
    if (i === playerIndex) return _t('st_side_you');
    return (window._players && window._players[i]) ? window._players[i].name : _t('st_player') + (i + 1);
  }
  function levelCount(lv) { return state.layout.filter(function (t) { return t.level === lv; }).length; }
  // p.removed keeps the tiles of the levels before this one
  function removedInLevel(p) {
    return state.layout.filter(function (t) { return t.level === p.level && p.removed[t.id]; }).length;
  }
  // 总进度 0..1：已过关卡的牌 + 当前关已消除的牌
  function progressOf(p) {
    var total = state.layout.length || 1, done = 0;
    for (var lv = 1; lv < p.level; lv++) done += levelCount(lv);
    return Math.min(1, (done + removedInLevel(p)) / total);
  }

  function buildSides() {
    var left = document.getElementById('sheep-left'), right = document.getElementById('sheep-right');
    if (!left || !right || !state || !state.players || !state.players[playerIndex]) return;
    var p = me(), total = levelCount(p.level);
    var remain = total - removedInLevel(p);
    var size = state.slotSize || 7, fill = p.slot.length;
    // Same scope as the "x / total" figure above and the board title: the current level
    var pct = total ? Math.round((total - remain) / total * 100) : 0;
    var cells = '';
    for (var i = 0; i < size; i++) {
      var c = p.slot[i];
      cells += '<span class="st-cell" style="' + (c ? 'background:' + EMOJI_BG[c.pattern % EMOJI_BG.length] : '') + '">' + (c ? gi(ICONS[c.pattern % ICONS.length]) : '') + '</span>';
    }
    var warn = !p.eliminated && fill >= size - 2;
    var pw = p.powers || {};
    left.innerHTML =
      '<div class="st-card"><div class="st-label">' + _t('st_side_mine') + '<span>' + _tf('st_side_level', p.level) + '</span></div>' +
        '<div class="st-big">' + remain + '<small> / ' + total + ' ' + _t('st_side_tiles') + '</small></div>' +
        '<div class="st-bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="st-sub">' + _t('st_side_cleared') + ' ' + pct + '%</div></div>' +
      '<div class="st-card' + (warn ? ' warn' : '') + '"><div class="st-label">' + _t('st_side_slot') + '<span>' + fill + ' / ' + size + '</span></div>' +
        '<div class="st-cells">' + cells + '</div>' +
        (warn ? '<div class="st-warnmsg">' + _t('st_side_slot_warn') + '</div>' : '') + '</div>' +
      '<div class="st-card"><div class="st-label">' + _t('st_side_tools') + '</div>' +
        '<div class="st-tool"><span>' + art(_t('st_undo')) + '</span><b>×' + (pw.undo || 0) + '</b></div>' +
        '<div class="st-tool"><span>' + art(_t('st_shuffle')) + '</span><b>×' + (pw.shuffle || 0) + '</b></div>' +
        '<div class="st-tool"><span>' + art(_t('st_pop3')) + '</span><b>×' + (pw.pop3 || 0) + '</b></div></div>';

    var rows = [];
    for (var k = 0; k < state._playerCount; k++) rows.push(k);
    rows.sort(function (a, b) {
      var pa = state.players[a], pb = state.players[b];
      if (!!pa.eliminated !== !!pb.eliminated) return pa.eliminated ? 1 : -1;
      return progressOf(pb) - progressOf(pa);
    });
    var race = rows.map(function (k, n) {
      var q = state.players[k], pc = Math.round(progressOf(q) * 100);
      return '<div class="st-row' + (k === playerIndex ? ' me' : '') + (q.eliminated ? ' out' : '') + '">' +
        '<span class="st-no">' + (winnerIdx === k ? gi('trophy') : n + 1) + '</span>' +
        '<span class="st-who">' + esc(pname(k)) + (q.eliminated ? '<em>' + _t('st_side_out') + '</em>' : '') + '</span>' +
        '<b>' + pc + '%</b><i style="width:' + pc + '%"></i></div>';
    }).join('');
    right.innerHTML =
      '<div class="st-card"><div class="st-label">' + _t('st_side_race') + '</div>' + race + '</div>' +
      '<div class="st-card st-tips"><div class="st-label">' + _t('st_side_tips') + '</div><ol>' +
        '<li>' + _t('st_side_tip_1') + '</li><li>' + _t('st_side_tip_2') + '</li><li>' + _t('st_side_tip_3') + '</li><li>' + _t('st_side_tip_4') + '</li></ol></div>';
  }

  var CSS = [
    '.st-wrap{display:flex;justify-content:center;align-items:flex-start;gap:24px;width:100%;padding:6px}',
    '.st-main{display:flex;flex-direction:column;align-items:center;min-width:0}',
    '.st-side{display:none;width:' + SIDE_W + 'px;flex:none;flex-direction:column;gap:12px}',
    '.st-wrap.wide .st-side{display:flex}',
    '.st-wrap.wide #sheep-opp{display:none !important}',
    '.st-card{padding:12px 14px;border-radius:var(--radius-sm);background:var(--bg);font-size:13px}',
    '.st-card.warn{background:#fdecea}',
    '.st-label{display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:600;color:var(--text-muted);margin-bottom:8px}',
    '.st-label span{font-weight:400;white-space:nowrap}',
    '.st-big{font-size:30px;font-weight:800;font-variant-numeric:tabular-nums;color:#2e6b46}',
    '.st-big small{font-size:13px;font-weight:400;color:var(--text-muted)}',
    '.st-bar{height:6px;border-radius:3px;background:var(--surface);margin:8px 0 6px;overflow:hidden}',
    '.st-bar i{display:block;height:100%;background:#4c8f63;border-radius:3px;transition:width .4s}',
    '.st-sub{font-size:12px;color:var(--text-muted)}',
    '.st-cells{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}',
    '.st-cell{aspect-ratio:1;display:flex;align-items:center;justify-content:center;border-radius:6px;background:var(--surface);font-size:15px;line-height:1}',
    '.st-warnmsg{margin-top:8px;font-size:12px;color:#c45d52;font-weight:600}',
    '.st-tool{display:flex;justify-content:space-between;padding:4px 0}',
    '.st-tool b{font-variant-numeric:tabular-nums}',
    '.st-row{position:relative;display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:10px;overflow:hidden}',
    '.st-row + .st-row{margin-top:2px}',
    '.st-row i{position:absolute;left:0;bottom:0;height:3px;background:#4c8f63;opacity:.6;border-radius:2px;transition:width .4s}',
    '.st-row.me{background:var(--surface);font-weight:600}',
    '.st-row.out{color:var(--text-muted)}',
    '.st-row.out i{background:#ccc}',
    '.st-no{width:20px;color:var(--text-muted);font-size:12px;text-align:center}',
    '.st-who{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.st-who em{margin-left:6px;font-style:normal;font-size:11px;color:#c45d52}',
    '.st-row b{font-variant-numeric:tabular-nums;font-size:14px}',
    '.st-tips ol{margin:0;padding-left:18px;display:grid;gap:6px;color:var(--text-muted);line-height:1.5}',
    '.st-wrap.sideways{gap:12px;padding:0;align-items:center}',
    '.st-wrap.sideways .st-side{width:160px;gap:6px;overflow-y:auto}',
    '.st-wrap.sideways .st-card{padding:6px 8px;font-size:11px}',
    '.st-wrap.sideways .st-label{font-size:11px;margin-bottom:4px}',
    '.st-wrap.sideways .st-big{font-size:18px}',
    '.st-wrap.sideways .st-cell{font-size:12px}',
    '.st-wrap.sideways .st-row{padding:4px 6px}',
    '.st-wrap.sideways .st-tips{display:none}',
    '.st-wrap.sideways #sheep-panel{margin-top:4px !important;gap:6px !important}',
    '.st-wrap.sideways #sheep-panel .btn{min-height:36px;height:36px;padding:0 10px !important;font-size:12px !important}',
    ':root[data-theme="dark"] .st-chip{background:var(--surface) !important}',
    ':root[data-theme="dark"] .st-card.warn{background:rgba(231,76,60,.16)}',
    ':root[data-theme="dark"] .st-big{color:#7fd39b}',
  ].join('\n');

  // ---------- 渲染入口 ----------
  // -2: a solo run filled the slot
  function result(state, r) {
    if (r.winner === -2) return { outcome: 'lose', sub: r.t('st_solo_lost'), status: r.t('st_solo_lost') };
  }

  window.gameRenderers.set('sheeptile', {
    result: result,
    init: function (container) {
      container.innerHTML = '';
      state = null; prevSlotLen = 0; prevLevel = 1; prevEliminated = false;
      anim.flies = []; anim.merges = []; anim.banners = []; anim.running = false;
      window.injectStylesOnce('st-side-styles', CSS);
      wrapEl = document.createElement('div');
      wrapEl.className = 'st-wrap';
      wrapEl.innerHTML = '<aside class="st-side" id="sheep-left"></aside><div class="st-main"></div><aside class="st-side" id="sheep-right"></aside>';
      container.appendChild(wrapEl);
      stageEl = container;
      var wrap = wrapEl.querySelector('.st-main');
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'border-radius:12px;box-shadow:0 4px 18px rgba(46,107,70,.2);touch-action:manipulation;';
      wrap.appendChild(canvas);
      ctx = canvas.getContext('2d');
      canvas.addEventListener('click', onClick);
      canvas.addEventListener('touchstart', function (e) { e.preventDefault(); if (e.touches[0]) onClick(e.touches[0]); }, { passive: false });

      oppBar = document.createElement('div');
      oppBar.id = 'sheep-opp';
      oppBar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:8px;';
      wrap.appendChild(oppBar);

      panel = document.createElement('div');
      panel.id = 'sheep-panel';
      panel.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:8px;';
      wrap.appendChild(panel);

      computeSize();
      if (window._sheepResize) window.removeEventListener('resize', window._sheepResize);
      window._sheepResize = function () { if (state && !me()) return; computeSize(); if (state) drawBoard(); };
      window.addEventListener('resize', window._sheepResize);
    },

    render: function (st, container, pi, winner) {
      var prev = state && state.players && state.players[pi];
      state = st; playerIndex = pi;
      winnerIdx = (winner === null || winner === undefined) ? null : winner;
      if (!st || !st.players) return;
      canvas.style.display = me() ? '' : 'none';
      if (!me()) { wrapEl.classList.remove('wide'); buildOppBar(); return; } // only watching: just how everyone is doing
      var cur = me(), count = function (o) { return Object.keys(o).length; };
      // Undo and "remove 3" also empty the slot: that is no triple
      var usedPower = !!prev && cur.level === prev.level && (cur.powers.undo < prev.powers.undo || cur.powers.pop3 < prev.powers.pop3);
      // Every state is a new object, so a restart shows as progress going backwards
      var newGame = !prev || cur.level < prev.level || (!usedPower && count(cur.removed) < count(prev.removed));

      var statusEl = document.getElementById('status');
      if (statusEl) {
        if (winner !== null && winner !== undefined) {
          var wn = (window._players && window._players[winner]) ? window._players[winner].name : _t('st_player') + ' ' + (winner + 1);
          statusEl.textContent = winner === -2 ? _t('st_solo_lost') : winner === pi ? _t('st_you_win') : wn + ' ' + _t('st_other_wins');
        } else if (me().eliminated) {
          statusEl.textContent = _t('st_spectating');
        } else { statusEl.textContent = ''; }
      }

      buildPanel();
      buildOppBar();
      buildSides();
      computeSize();

      if (newGame) {
        prevSlotLen = 0; prevLevel = me().level; layoutBoard();
        // 页面布局稳定后按实际画布位置重算高度
        requestAnimationFrame(function () { if (state) { computeSize(); drawBoard(); } });
      }

      // 关卡切换 → 重算布局
      if (me().level !== prevLevel) {
        pushBanner(_tf('st_level_up', me().level), '#4c8f63', 1100);
        prevLevel = me().level;
        prevSlotLen = 0;
        layoutBoard();
      }

      // 检测三连消除（slot 减少）→ 合并动画
      var curSlot = me().slot.length;
      if (curSlot < prevSlotLen && !usedPower) {
        for (var k = 0; k < 3; k++) anim.merges.push({ idx: k, start: Date.now() });
        pushBanner(_t('st_triple_match'), '#c8a45c', 720);
        ensureLoop();
      }
      prevSlotLen = curSlot;

      if (me().eliminated && !prevEliminated && winner === null) {
        pushBanner(_t('st_eliminated'), '#c45d52', 1100);
      }
      prevEliminated = !!me().eliminated;

      drawBoard();
      ensureLoop();
    },
  });
})();
