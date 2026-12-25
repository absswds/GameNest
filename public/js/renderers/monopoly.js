// public/js/renderers/monopoly.js — 大富翁（视觉重做 + 动画）
// 棋盘元数据从 state.board 读取（不再镜像常量）。动画：骰子滚动/棋子逐格移动/收租飘字/机会卡。
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  var PLAYER_COLORS = ['#E74C3C','#3498DB','#2ECC71','#F39C12','#9B59B6','#1ABC9C'];
  function gi(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  function drawIcon(name, x, y, size, tint, shade) { if (window.GameIcons) window.GameIcons.draw(ctx, name, x, y, size, tint, shade); }

  var canvas, ctx, playerIndex, winnerIdx = null, _cont, wasConnected = false, wrapEl, sideEl, stageEl, cardLayerEl;
  var W, H, CS, CO;        // 画布尺寸、边格短边、角格边长
  var cells = [];          // 28 个格子的几何
  var latestState = null;  // 最新服务端 state
  var displayState = null;  // 当前展示用 state（动画期间滞后于 latest）
  var prevSnap = null;     // {movesSig, cardSig, rentSig, taxSig, tradeSig, dice, rollCount, owners, jail, elim}
  var eventLog = [];       // 中央事件 log（最近 3 条）
  var idleWaiters = [];
  var idleTimer = null;
  var activeCardCleanup = null;

  // 动画状态机
  var anim = { running: false, rafId: null, queue: [], cur: null, startTime: 0, moving: null, floats: [], dice: null, total: null };

  var isReduced = window.reducedMotion;
  function isAnimBusy() {
    return anim.running || !!anim.cur || anim.queue.length > 0;
  }
  function clearIdleTimer() {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  }
  function clearIdle() {
    clearIdleTimer();
    idleWaiters = [];
  }
  function flushIdleWaiters() {
    idleTimer = null;
    if (isAnimBusy()) return;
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
  function clearCardOverlay() {
    if (activeCardCleanup) {
      var fn = activeCardCleanup;
      activeCardCleanup = null;
      try { fn(); } catch (e) {}
    }
    if (cardLayerEl) cardLayerEl.innerHTML = '';
  }

  function wsSend(data) { window.makeGameMove && window.makeGameMove(data); }
  function priceTextColor(color) {
    var hex = (color || '').replace('#', '');
    if (hex.length !== 6) return '#2d2114';
    var r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
    return (r * 0.299 + g * 0.587 + b * 0.114) > 156 ? '#2d2114' : '#fffdf7';
  }
  function nameOf(i) { return (window._players && window._players[i]) ? window._players[i].name : _t('mp_player') + ' ' + (i + 1); }
  var escHtml = window.escapeHtml;
  function spName(sp) { return sp ? window._pick(sp.name, sp.nameEn) : ''; }

  // ---------- 布局 ----------
  function computeSize() {
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    if (sideways) {
      var fit = window.boardFit && _cont ? window.boardFit(_cont) : { h: window.innerHeight - 110 };
      W = Math.max(200, Math.min(fit.h - 8, 680));
    } else {
      W = Math.max(280, Math.min(window.innerWidth - 12, window.innerHeight - 310, 510));
    }
    if (wrapEl) {
      // phone held sideways: board on the left, controls in a narrow column on the right
      wrapEl.classList.toggle('mono-sideways', sideways);
      wrapEl.style.flexDirection = sideways ? 'row' : 'column';
      wrapEl.style.alignItems = sideways ? 'flex-start' : 'center';
      wrapEl.style.justifyContent = sideways ? 'center' : '';
      wrapEl.style.gap = sideways ? '12px' : '';
      sideEl.style.cssText = sideways ? 'display:flex;flex-direction:column;align-items:center;width:220px;overflow-y:auto;' : 'display:contents;';
      sideEl.style.maxHeight = sideways ? Math.round(W) + 'px' : '';
      var pn = document.getElementById('mono-panel'), lg = document.getElementById('mono-legend');
      if (pn) {
        pn.style.width = sideways ? '' : '100%';
        pn.style.maxWidth = sideways ? 'none' : W + 'px';
        pn.style.marginTop = sideways ? '0' : '10px';
        pn.style.gap = sideways ? '5px' : '8px';
      }
      if (lg) lg.style.maxWidth = sideways ? 'none' : W + 'px';
    }
    CS = W / 8.6;            // 6 边格 + 2 角格(1.3) = 6 + 2.6 = 8.6
    CO = CS * 1.3;
    W = Math.round(CO * 2 + CS * 6);
    H = W;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    cells = layoutCells();
  }

  // 角: 0(右下) 7(左下) 14(左上) 21(右上)
  function layoutCells() {
    var c = [];
    function put(i, x, y, w, h, side, corner) { c[i] = { x: x, y: y, w: w, h: h, side: side, corner: !!corner }; }
    put(0, W - CO, H - CO, CO, CO, 'corner', true);                       // GO 右下
    for (var k = 1; k <= 6; k++) put(k, W - CO - k * CS, H - CO, CS, CO, 'bottom'); // 底边 右→左
    put(7, 0, H - CO, CO, CO, 'corner', true);                            // 左下
    for (var k2 = 8; k2 <= 13; k2++) put(k2, 0, H - CO - (k2 - 7) * CS, CO, CS, 'left'); // 左边 下→上
    put(14, 0, 0, CO, CO, 'corner', true);                               // 左上
    for (var k3 = 15; k3 <= 20; k3++) put(k3, CO + (k3 - 15) * CS, 0, CS, CO, 'top'); // 顶边 左→右
    put(21, W - CO, 0, CO, CO, 'corner', true);                          // 右上
    for (var k4 = 22; k4 <= 27; k4++) put(k4, W - CO, CO + (k4 - 22) * CS, CO, CS, 'right'); // 右边 上→下
    return c;
  }

  function cellCenter(i) { var g = cells[i]; return { x: g.x + g.w / 2, y: g.y + g.h / 2 }; }

  // ---------- 绘制 ----------
  function drawFrame(st) {
    if (!st) return;
    var board = st.board || [];
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#efe7d8'; ctx.fillRect(0, 0, W, H);

    drawCenter(st);
    for (var i = 0; i < 28; i++) drawCell(st, board, i);
    drawTokens(st);
    drawFloats();
  }

  function deckCenter() {
    var w = W - 2 * CO, h = H - 2 * CO;
    return { x: CO + w * 0.82, y: CO + h * 0.19 };
  }
  function logCenter() {
    var h = H - 2 * CO;
    return { x: W / 2, y: CO + h * 0.82 };
  }

  function drawCenter(st) {
    var x = CO, y = CO, w = W - 2 * CO, h = H - 2 * CO;
    // 中央底板
    ctx.fillStyle = '#fbf7ee';
    roundRect(x + 4, y + 4, w - 8, h - 8, 10); ctx.fill();
    ctx.strokeStyle = '#d8cbb0'; ctx.lineWidth = 1; ctx.stroke();

    // 中央机会卡牌堆
    var dc = deckCenter();
    var dw = Math.max(20, CS * 0.62), dh = dw * 1.32;
    ctx.save();
    for (var sIdx = 2; sIdx >= 0; sIdx--) {
      var ox = sIdx * 2, oy = -sIdx * 2;
      ctx.fillStyle = sIdx === 0 ? '#d2ab58' : '#e7d6b0';
      ctx.strokeStyle = sIdx === 0 ? '#fff9eb' : '#bfa77a';
      ctx.lineWidth = 1.5;
      roundRect(dc.x - dw / 2 + ox, dc.y - dh / 2 + oy, dw, dh, 4);
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#fffdf7';
    ctx.font = 'bold ' + Math.floor(dw * 0.52) + 'px "Nunito", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', dc.x, dc.y + 1);
    ctx.restore();

    // 斜向标题缎带
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 9);
    ctx.fillStyle = '#c8a45c';
    ctx.font = 'bold ' + Math.floor(CO * 0.62) + 'px "Ma Shan Zheng", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(_t('mp_title'), 0, -h * 0.18);
    ctx.restore();

    // 骰子
    var dice = anim.dice ? anim.dice.faces : st.dice;
    if (dice && (dice[0] || dice[1])) {
      var ds = CO * 0.62, gap = CO * 0.2;
      var dx = W / 2 - ds - gap / 2, dy = H / 2 - ds * 0.2;
      var tp = (!isReduced() && anim.dice && anim.dice.p < 1) ? anim.dice.p : -1;
      if (tp >= 0) {
        // Thrown: bigger, tumbling and bouncing, settling as p -> 1.
        var big = ds * (1.45 - 0.45 * tp);
        var hop = -Math.abs(Math.sin(tp * Math.PI * 3)) * (1 - tp) * CO * 0.9;
        drawDie(W / 2 - big - gap / 2, dy + ds / 2 - big / 2 + hop, big, dice[0], (1 - tp) * (1 - tp) * Math.PI * 5);
        drawDie(W / 2 + gap / 2, dy + ds / 2 - big / 2 + hop * 0.8, big, dice[1], -(1 - tp) * (1 - tp) * Math.PI * 4);
      } else {
        drawDie(dx, dy, ds, dice[0]);
        drawDie(dx + ds + gap, dy, ds, dice[1]);
      }
    }

    // 当前玩家
    ctx.fillStyle = '#5a4a32';
    ctx.font = Math.floor(CS * 0.3) + 'px "Nunito", "LXGW WenKai", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var tot = anim.total, tAge = tot ? Date.now() - tot.start : 0;
    if (tot && tAge < tot.dur) {
      // Dice total takes the turn line for a moment, in the title's brush font.
      ctx.save();
      ctx.globalAlpha = Math.min(1, tAge / 200, (tot.dur - tAge) / 300);
      ctx.fillStyle = tot.doubles ? '#c0392b' : '#b9954f';
      ctx.font = 'bold ' + Math.floor(CS * 0.5) + 'px "Ma Shan Zheng", serif';
      ctx.fillText(tot.text, W / 2, H / 2 + h * 0.17);
      ctx.restore();
    } else if (winnerIdx === null || winnerIdx === undefined) {
      ctx.fillText(_tf('mp_turn_prefix', nameOf(st.currentPlayer)), W / 2, H / 2 + h * 0.16);
    }

    // 事件 log
    ctx.font = Math.floor(CS * 0.24) + 'px "Nunito", "LXGW WenKai", sans-serif';
    ctx.fillStyle = '#8a7a5e';
    if (!eventLog.length && st.phase !== 'gameover') ctx.fillText(_t('mp_deed_hint'), W / 2, H / 2 + h * 0.27);
    for (var i = 0; i < eventLog.length; i++) {
      ctx.fillText(eventLog[i], W / 2, H / 2 + h * 0.27 + i * (CS * 0.3));
    }
  }

  function drawDie(x, y, s, val, angle) {
    if (angle) {
      ctx.save();
      ctx.translate(x + s / 2, y + s / 2); ctx.rotate(angle); ctx.translate(-x - s / 2, -y - s / 2);
      ctx.shadowColor = 'rgba(90,74,50,.35)'; ctx.shadowBlur = s * 0.25; ctx.shadowOffsetY = s * 0.12;
      drawDie(x, y, s, val);
      ctx.restore();
      return;
    }
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#c8a45c'; ctx.lineWidth = 2;
    roundRect(x, y, s, s, s * 0.18); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#333';
    var v = Math.max(1, Math.min(6, val || 1));
    var r = s * 0.09, q = s * 0.26;
    var pips = {
      1: [[0.5, 0.5]], 2: [[0.3, 0.3], [0.7, 0.7]],
      3: [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
      4: [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]],
      5: [[0.3, 0.3], [0.7, 0.3], [0.5, 0.5], [0.3, 0.7], [0.7, 0.7]],
      6: [[0.3, 0.28], [0.7, 0.28], [0.3, 0.5], [0.7, 0.5], [0.3, 0.72], [0.7, 0.72]]
    }[v];
    pips.forEach(function (p) { ctx.beginPath(); ctx.arc(x + p[0] * s, y + p[1] * s, r, 0, Math.PI * 2); ctx.fill(); });
  }

  function drawCell(st, board, idx) {
    var g = cells[idx]; if (!g) return;
    var sp = board[idx] || {};
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.strokeStyle = '#cbbfa6'; ctx.lineWidth = 1;
    ctx.strokeRect(g.x, g.y, g.w, g.h);

    if (g.corner) { drawCorner(g, sp, idx); return; }

    // 色带（内缘）
    var bar = (g.side === 'bottom' || g.side === 'top') ? g.w : g.h;
    var bt = Math.min(g.w, g.h) * 0.26;
    if (sp.type === 'property' && sp.color) {
      ctx.fillStyle = sp.color;
      if (g.side === 'bottom') ctx.fillRect(g.x, g.y, g.w, bt);
      else if (g.side === 'top') ctx.fillRect(g.x, g.y + g.h - bt, g.w, bt);
      else if (g.side === 'left') ctx.fillRect(g.x + g.w - bt, g.y, bt, g.h);
      else ctx.fillRect(g.x, g.y, bt, g.h);
    }

    // 类型图标 + 名称 + 价格
    var cx = g.x + g.w / 2;
    var textW = g.w - 4;
    if (sp.type === 'property' && sp.color && (g.side === 'left' || g.side === 'right')) { // keep clear of the colour bar
      cx += g.side === 'left' ? -bt / 2 : bt / 2;
      textW -= bt;
    }
    var icon = typeIcon(sp);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var minDim = Math.min(g.w, g.h);
    var fs = Math.max(8, Math.floor(minDim * (icon ? 0.16 : 0.2)));
    ctx.font = fs + 'px "Nunito", "LXGW WenKai", sans-serif';
    var label = spName(sp) || (sp.type === 'chance' ? _t('mp_chance') : '');
    var iconY = 0.36, iconSize = 0.36;
    ctx.fillStyle = '#3a3020';
    if (label) {
      var fits = function (s) { return ctx.measureText(s).width <= textW; };
      var lines = wrapLabel(label, icon ? 8 : 10, fits);
      var widest = Math.max.apply(null, lines.map(function (ln) { return ctx.measureText(ln).width; }));
      if (widest > textW) {
        ctx.font = Math.max(6, fs * textW / widest) + 'px "Nunito", "LXGW WenKai", sans-serif';
      }
      var textY = icon ? g.y + g.h * 0.64 : g.y + g.h * 0.45;
      if (icon && lines.length > 1) { iconY = 0.2; iconSize = 0.28; textY = g.y + g.h * 0.58; }
      lines.forEach(function (ln, li) {
        ctx.fillText(ln, cx, textY + (li - (lines.length - 1) / 2) * (fs + 1));
      });
    }
    if (icon) drawIcon(icon, cx, g.y + g.h * iconY, minDim * iconSize);
    if (sp.price) {
      ctx.fillStyle = g.side === 'top' ? priceTextColor(sp.color) : '#6b5537';
      ctx.font = '700 ' + Math.floor(fs * 0.9) + 'px "Nunito", "LXGW WenKai", sans-serif';
      ctx.fillText('$' + sp.price, cx, g.y + g.h * 0.92);
    }

    // 所有权 + 房子
    var prop = st.properties && st.properties[idx];
    if (prop) {
      var oc = PLAYER_COLORS[prop.owner % PLAYER_COLORS.length];
      // 内缘 owner 条
      ctx.fillStyle = oc;
      var ob = bt * 0.45;
      if (g.side === 'bottom') ctx.fillRect(g.x, g.y + bt, g.w, ob);
      else if (g.side === 'top') ctx.fillRect(g.x, g.y + g.h - bt - ob, g.w, ob);
      else if (g.side === 'left') ctx.fillRect(g.x + g.w - bt - ob, g.y, ob, g.h);
      else ctx.fillRect(g.x + bt, g.y, ob, g.h);
      // 房子/旅馆
      var houses = prop.houses || 0;
      if (houses > 0) {
        // Between the name and the price, under the name unless the row would run into the colour bar
        var hy = g.y + g.h * (g.side === 'top' ? 0.63 : 0.68);
        var upright = g.side === 'left' || g.side === 'right';
        var freeW = upright ? g.w - bt - ob : g.w;
        var hs = houses >= 5 ? minDim * 0.3 : Math.min(minDim * 0.24, freeW * 0.96 / houses);
        var half = (houses >= 5 ? hs : hs * houses) / 2;
        var hx = g.side === 'left' ? Math.min(cx, g.x + freeW - half) : g.side === 'right' ? Math.max(cx, g.x + g.w - freeW + half) : cx;
        if (houses >= 5) {
          drawIcon('hotel', hx, hy, hs);
        } else {
          for (var h = 0; h < houses; h++) drawIcon('house', hx + (h - (houses - 1) / 2) * hs, hy, hs);
        }
      }
    }
  }

  function drawCorner(g, sp, idx) {
    var cx = g.x + g.w / 2, cy = g.y + g.h / 2;
    var bg = { go: '#d6f0d8', jail_visit: '#e8e8e8', free_parking: '#dff3df', go_to_jail: '#f6dcdc' }[sp.type] || '#f0ece0';
    ctx.fillStyle = bg; ctx.fillRect(g.x + 1, g.y + 1, g.w - 2, g.h - 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    drawIcon({ go: 'go', jail_visit: 'jail', free_parking: 'parking', go_to_jail: 'policecar' }[sp.type], cx, cy - g.h * 0.12, g.w * 0.42);
    ctx.fillStyle = '#5a4a32'; ctx.font = 'bold ' + Math.floor(g.w * 0.17) + 'px "Nunito", "LXGW WenKai", sans-serif';
    var labelMap = { go: _t('mp_go'), jail_visit: _t('mp_jail_visit'), free_parking: _t('mp_free_parking'), go_to_jail: _t('mp_go_to_jail') };
    var label = labelMap[sp.type] || '';
    ctx.fillText(label, cx, cy + g.h * 0.26);
  }

  function typeIcon(sp) {
    return { railroad: 'train', utility: 'bolt', chance: 'chance', tax: 'money' }[sp.type] || '';
  }

  function wrapLabel(s, per, fits) {
    var isCJK = /[\u4e00-\u9fff\u3400-\u4dbf]/.test(s);
    if (s.length <= per && (isCJK || fits(s))) return [s];
    if (isCJK) return [s.slice(0, per), s.slice(per, per * 2)];
    var words = s.split(' ');
    var lines = []; var cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + ' ' + words[i] : words[i];
      if ((test.length > per || !fits(test)) && cur) { lines.push(cur); cur = words[i]; }
      else cur = test;
    }
    if (cur) lines.push(cur);
    return lines.length > 2 ? [lines[0], lines.slice(1).join(' ')] : lines;
  }

  function drawTokens(st) {
    var n = st._playerCount || 0;
    for (var p = 0; p < n; p++) {
      if (st.eliminated && st.eliminated[p]) continue;
      if (anim.moving && anim.moving.player === p) continue; // 移动中的棋子由 overlay 画
      var pos = st.positions[p];
      if (pos === undefined || !cells[pos]) continue;
      var ctr = cellCenter(pos);
      drawToken(ctr.x + tokenOffX(p), ctr.y + tokenOffY(p), p, st.currentPlayer === p && (winnerIdx === null || winnerIdx === undefined));
    }
    // 移动中的棋子
    if (anim.moving) {
      var m = anim.moving;
      drawToken(m.x, m.y, m.player, false, m.alpha);
    }
  }

  function tokenOffX(p) { return (p % 2 === 0 ? -1 : 1) * CS * 0.16; }
  function tokenOffY(p) { return (p < 2 ? -1 : (p < 4 ? 1 : 0)) * CS * 0.16; }

  function drawToken(x, y, p, pulse, alpha) {
    var r = CS * 0.2;
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha = alpha;
    if (pulse) {
      var t = (Date.now() % 1000) / 1000;
      ctx.beginPath(); ctx.arc(x, y, r + 3 + Math.sin(t * Math.PI * 2) * 2, 0, Math.PI * 2);
      ctx.fillStyle = PLAYER_COLORS[p % 6] + '44'; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = PLAYER_COLORS[p % 6]; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold ' + Math.floor(r * 1.1) + 'px "Nunito", "LXGW WenKai", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('' + (p + 1), x, y);
    ctx.restore();
  }

  function drawFloats() {
    var now = Date.now();
    for (var i = 0; i < anim.floats.length; i++) {
      var f = anim.floats[i];
      var prog = (now - f.start) / f.dur;
      if (prog >= 1) continue;
      ctx.save();
      ctx.globalAlpha = 1 - prog;
      ctx.fillStyle = f.color;
      ctx.font = 'bold ' + Math.floor(CS * 0.34) + 'px "Nunito", "LXGW WenKai", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(f.text, f.x, f.y - prog * CS * 1.2);
      ctx.restore();
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---------- 卡片 / 提示卡叠层 ----------
  function ensureCardStyles() {
    if (!document || !document.head || document.getElementById('monoCardStyles')) return;
    var s = document.createElement('style');
    s.id = 'monoCardStyles';
    s.textContent =
      '.mo-card-wrap{position:absolute;left:50%;top:46%;width:min(70%,240px);perspective:900px;' +
        'transform:translate(-50%,-50%);pointer-events:auto;cursor:pointer;z-index:20;user-select:none;}' +
      '.mo-card-flipper{position:relative;width:100%;transform-style:preserve-3d;will-change:transform;}' +
      '.mo-card-face{backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:14px;' +
        'border:2px solid #c8a45c;box-shadow:0 12px 28px rgba(45,33,20,.24),0 2px 6px rgba(45,33,20,.12);' +
        'box-sizing:border-box;}' +
      '.mo-card-back{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
        'background:linear-gradient(145deg,#dcba6a,#b48836);border-color:#fff9ea;color:#fffdf6;}' +
      '.mo-card-back-inner{width:calc(100% - 14px);height:calc(100% - 14px);border:1.5px dashed rgba(255,250,235,.72);' +
        'border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;}' +
      '.mo-card-front{position:relative;transform:rotateY(180deg);padding:14px 16px 12px;text-align:center;}' +
      '.mo-card-hdr{font-size:12px;font-weight:800;opacity:.85;margin-bottom:6px;display:flex;align-items:center;justify-content:center;gap:5px;}' +
      '.mo-card-txt{font-size:15px;font-weight:800;line-height:1.4;margin-bottom:6px;word-break:break-word;}' +
      '.mo-card-eff{font-size:12px;font-weight:700;padding:4px 8px;border-radius:8px;background:rgba(255,255,255,.65);display:inline-block;margin-bottom:4px;}' +
      '.mo-card-hint{font-size:10px;opacity:.62;margin-top:4px;}' +
      '.mo-pop-card{position:absolute;left:50%;top:44%;min-width:150px;max-width:min(72%,230px);padding:12px 16px;' +
        'border-radius:14px;border:2px solid;text-align:center;transform:translate(-50%,-50%);' +
        'box-shadow:0 10px 26px rgba(45,33,20,.22);pointer-events:auto;cursor:pointer;z-index:20;user-select:none;}' +
      '.mo-pop-icon{font-size:30px;line-height:1.1;margin-bottom:4px;}' +
      '.mo-pop-title{font-size:15px;font-weight:800;line-height:1.3;}' +
      '.mo-pop-sub{font-size:13px;font-weight:700;margin-top:3px;opacity:.88;}';
    document.head.appendChild(s);
  }

  function startCardOverlay(ev) {
    clearCardOverlay();
    if (!cardLayerEl) {
      if (ev.logLine && !ev._logged) { ev._logged = true; pushLog(ev.logLine); }
      ev.done = true;
      return;
    }
    ensureCardStyles();
    var pal = cardEffectPalette(ev.tone);
    var wrap = document.createElement('div');
    wrap.className = 'mo-card-wrap';
    var flipper = document.createElement('div');
    flipper.className = 'mo-card-flipper';

    var back = document.createElement('div');
    back.className = 'mo-card-face mo-card-back';
    var backInner = document.createElement('div');
    backInner.className = 'mo-card-back-inner';
    var backMark = document.createElement('div');
    backMark.style.cssText = 'font-size:30px;font-weight:900;line-height:1;';
    backMark.textContent = '?';
    var backLbl = document.createElement('div');
    backLbl.style.cssText = 'font-size:11px;font-weight:800;letter-spacing:.08em;';
    backLbl.textContent = _t('mp_chance');
    backInner.appendChild(backMark);
    backInner.appendChild(backLbl);
    back.appendChild(backInner);

    var front = document.createElement('div');
    front.className = 'mo-card-face mo-card-front';
    front.style.background = pal.bg;
    front.style.borderColor = pal.border;
    front.style.color = pal.text;

    var hdr = document.createElement('div');
    hdr.className = 'mo-card-hdr';
    hdr.innerHTML = gi('card') + '<span>' + escHtml(ev.who) + '</span>';
    front.appendChild(hdr);

    var txt = document.createElement('div');
    txt.className = 'mo-card-txt';
    txt.textContent = ev.cardText;
    front.appendChild(txt);

    if (ev.effBadge) {
      var effEl = document.createElement('div');
      effEl.className = 'mo-card-eff';
      effEl.textContent = ev.effBadge;
      front.appendChild(effEl);
    }

    var hint = document.createElement('div');
    hint.className = 'mo-card-hint';
    hint.textContent = _t('mp_tap_dismiss');
    front.appendChild(hint);

    flipper.appendChild(back);
    flipper.appendChild(front);
    wrap.appendChild(flipper);
    cardLayerEl.appendChild(wrap);

    var closed = false, holdTimer = null, phaseTimer = null;
    function finish() {
      if (closed) return;
      closed = true;
      clearTimeout(holdTimer); clearTimeout(phaseTimer);
      activeCardCleanup = null;
      if (wrap.parentNode) wrap.remove();
      if (ev.logLine && !ev._logged) { ev._logged = true; pushLog(ev.logLine); }
      ev.done = true;
    }
    activeCardCleanup = function() {
      closed = true;
      clearTimeout(holdTimer); clearTimeout(phaseTimer);
      if (wrap.parentNode) wrap.remove();
    };

    var reduced = isReduced();
    var canAnim = typeof wrap.animate === 'function' && typeof flipper.animate === 'function';
    var shrinkStarted = false;

    function shrinkOut() {
      if (closed || shrinkStarted) return;
      shrinkStarted = true;
      clearTimeout(holdTimer);
      if (!canAnim) { finish(); return; }
      if (reduced) {
        var fa = wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
        fa.onfinish = finish;
        return;
      }
      var lc = logCenter();
      var dx = lc.x - W * 0.5;
      var dy = lc.y - H * 0.46;
      var sa = wrap.animate([
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: 'translate(-50%,-50%) translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(0.16)', opacity: 0 }
      ], { duration: 300, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });
      sa.onfinish = finish;
    }

    wrap.addEventListener('click', shrinkOut);

    if (reduced || !canAnim) {
      flipper.style.transform = 'rotateY(180deg)';
      if (canAnim) {
        wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
      }
      holdTimer = setTimeout(shrinkOut, reduced ? 1400 : 1600);
      return;
    }

    var dc = deckCenter();
    var fromDx = dc.x - W * 0.5;
    var fromDy = dc.y - H * 0.46;
    wrap.animate([
      { transform: 'translate(-50%,-50%) translate(' + fromDx.toFixed(1) + 'px,' + fromDy.toFixed(1) + 'px) scale(0.28)', opacity: 0.9 },
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }
    ], { duration: 450, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });

    var flipAnim = flipper.animate([
      { transform: 'rotateY(0deg)' },
      { transform: 'rotateY(180deg)' }
    ], { duration: 450, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });

    flipAnim.onfinish = function() {
      if (closed) return;
      holdTimer = setTimeout(shrinkOut, 1600);
    };
  }

  function startPopCardOverlay(ev) {
    clearCardOverlay();
    if (ev.floatText && ev.space != null && cells[ev.space]) {
      spawnFloat(cellCenter(ev.space), ev.floatText, ev.floatColor || '#e74c3c');
    }
    if (!cardLayerEl) {
      if (ev.logLine && !ev._logged) { ev._logged = true; pushLog(ev.logLine); }
      ev.done = true;
      return;
    }
    ensureCardStyles();
    var pal = ev.tone === 'warn'
      ? { bg: '#fff6e6', border: '#d98a1c', text: '#6b4210' }
      : cardEffectPalette(ev.tone);
    var box = document.createElement('div');
    box.className = 'mo-pop-card';
    box.style.background = pal.bg;
    box.style.borderColor = pal.border;
    box.style.color = pal.text;

    var iconEl = document.createElement('div');
    iconEl.className = 'mo-pop-icon';
    iconEl.innerHTML = gi(ev.icon || 'card');
    box.appendChild(iconEl);

    var titleEl = document.createElement('div');
    titleEl.className = 'mo-pop-title';
    titleEl.textContent = ev.title || '';
    box.appendChild(titleEl);

    if (ev.sub) {
      var subEl = document.createElement('div');
      subEl.className = 'mo-pop-sub';
      subEl.textContent = ev.sub;
      box.appendChild(subEl);
    }

    cardLayerEl.appendChild(box);

    var closed = false, holdTimer = null, outStarted = false;
    function finish() {
      if (closed) return;
      closed = true;
      clearTimeout(holdTimer);
      activeCardCleanup = null;
      if (box.parentNode) box.remove();
      if (ev.logLine && !ev._logged) { ev._logged = true; pushLog(ev.logLine); }
      ev.done = true;
    }
    activeCardCleanup = function() {
      closed = true;
      clearTimeout(holdTimer);
      if (box.parentNode) box.remove();
    };

    var reduced = isReduced();
    var canAnim = typeof box.animate === 'function';
    function closeOut() {
      if (closed || outStarted) return;
      outStarted = true;
      clearTimeout(holdTimer);
      if (!canAnim) { finish(); return; }
      if (reduced) {
        box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).onfinish = finish;
        return;
      }
      var lc = logCenter();
      var dx = lc.x - W * 0.5;
      var dy = lc.y - H * 0.44;
      box.animate([
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: 'translate(-50%,-50%) translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(0.2)', opacity: 0 }
      ], { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }).onfinish = finish;
    }

    box.addEventListener('click', closeOut);

    if (canAnim) {
      box.animate(reduced ? [{ opacity: 0 }, { opacity: 1 }] : [
        { transform: 'translate(-50%,-50%) scale(0.84)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(1.05)', opacity: 1, offset: 0.68 },
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }
      ], { duration: reduced ? 160 : 250, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    holdTimer = setTimeout(closeOut, reduced ? 550 : 650);
  }

  // ---------- 动画运行 ----------
  function startAnim() {
    clearIdleTimer();
    if (anim.running) return;
    anim.running = true;
    tick();
  }
  function stopAnim() {
    anim.running = false;
    if (anim.rafId) cancelAnimationFrame(anim.rafId);
    anim.rafId = null;
    anim.cur = null; anim.moving = null; anim.dice = null; anim.total = null;
    clearCardOverlay();
  }

  function tick() {
    if (wasConnected && (!_cont || !_cont.isConnected)) {
      stopAnim();
      anim.queue = [];
      return;
    }
    var now = Date.now();
    // 清理过期 float
    anim.floats = anim.floats.filter(function (f) { return now - f.start < f.dur; });

    if (!anim.cur) {
      if (anim.queue.length === 0) {
        // 动画全部完成 → 对齐到最新 state
        if (anim.total && now - anim.total.start >= anim.total.dur) anim.total = null;
        if (anim.floats.length === 0 && !anim.total) {
          anim.running = false;
          anim.rafId = null;
          displayState = cloneForDisplay(latestState);
          drawFrame(displayState);
          buildPanel(displayState);
          scheduleIdleFlush();
          return;
        }
        drawFrame(displayState);
        anim.rafId = requestAnimationFrame(tick);
        return;
      }
      anim.cur = anim.queue.shift();
      anim.cur.startTime = now;
      beginEvent(anim.cur);
    }

    var ev = anim.cur;
    var elapsed = Math.max(0, now - ev.startTime);
    var p;
    if (ev.manualDone) {
      p = (ev.done || (ev.maxDur && elapsed >= ev.maxDur)) ? 1 : 0;
    } else {
      p = ev.dur > 0 ? Math.min(elapsed / ev.dur, 1) : 1;
    }

    if (ev.type === 'dice') {
      if (isReduced()) {
        anim.dice = { faces: ev.final, p: 1 };
      } else {
        // Faces change on a slowing schedule (quick at first, then settling) instead of every frame.
        var step = Math.floor((1 - Math.pow(1 - p, 2)) * 11);
        if (step !== ev.step) {
          ev.step = step;
          ev.faces = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
        }
        anim.dice = { faces: p < 1 ? ev.faces : ev.final, p: p };
      }
    } else if (ev.type === 'move') {
      updateMove(ev, p);
    }

    drawFrame(displayState);

    if (p >= 1) {
      finishEvent(ev);
      anim.cur = null;
    }
    anim.rafId = requestAnimationFrame(tick);
  }

  function beginEvent(ev) {
    if (ev.type === 'announce' && window.Motion && Motion.announce) Motion.announce(ev.title, ev.opts);
    if (ev.type === 'card') { startCardOverlay(ev); return; }
    if (ev.type === 'popcard') { startPopCardOverlay(ev); return; }
    if (ev.type === 'rent') {
      if (ev.logLine && !ev._logged) { ev._logged = true; pushLog(ev.logLine); }
      var c = cellCenter(ev.space);
      spawnFloat(c, '-' + ev.amount, '#e74c3c');
      return;
    }
    if (ev.type === 'move' && ev.kind !== 'teleport') {
      // 构造路径
      var path = [ev.from];
      var dir = ev.steps >= 0 ? 1 : -1;
      var n = Math.abs(ev.steps);
      var cur = ev.from;
      for (var k = 0; k < n; k++) { cur = (cur + dir + 28) % 28; path.push(cur); }
      ev.path = path;
      ev.dur = isReduced() ? 120 : Math.max(500, n * 240); // one hop at a time, slow enough to count along
    } else if (ev.type === 'move' && ev.kind === 'teleport' && isReduced()) {
      ev.dur = 120;
    }
  }

  function updateMove(ev, p) {
    if (ev.kind === 'teleport' || isReduced()) {
      var ctr = cellCenter(p < 0.5 ? ev.from : ev.to);
      anim.moving = { player: ev.player, x: ctr.x + tokenOffX(ev.player), y: ctr.y + tokenOffY(ev.player), alpha: Math.abs(p - 0.5) * 2 };
      return;
    }
    var hops = ev.path.length - 1;
    if (hops <= 0) {
      var stay = cellCenter(ev.to);
      anim.moving = { player: ev.player, x: stay.x + tokenOffX(ev.player), y: stay.y + tokenOffY(ev.player) };
      return;
    }
    var fp = p * hops;
    var seg = Math.min(Math.floor(fp), hops - 1);
    var lt = fp - seg;
    var a = cellCenter(ev.path[seg]), b = cellCenter(ev.path[seg + 1]);
    var arc = -Math.sin(lt * Math.PI) * CS * 0.3;
    anim.moving = {
      player: ev.player,
      x: a.x + (b.x - a.x) * lt + tokenOffX(ev.player),
      y: a.y + (b.y - a.y) * lt + tokenOffY(ev.player) + arc
    };
  }

  function finishEvent(ev) {
    if (ev.type === 'move') {
      anim.moving = null;
      // 移动结束后，把展示 state 的该玩家位置推进到终点（其余仍为旧值）
      if (displayState && displayState.positions) displayState.positions[ev.player] = ev.to;
      if (ev.passedGo) spawnFloat(cellCenter(0), '+200', '#27ae60');
    } else if (ev.type === 'dice') {
      anim.dice = { faces: ev.final, p: 1 };
      var sum = ev.final[0] + ev.final[1], dbl = ev.final[0] === ev.final[1];
      anim.total = { text: _tf(dbl ? 'mp_doubles_float' : 'mp_total_float', sum), doubles: dbl, start: Date.now(), dur: 2600 };
    } else if (ev.type === 'card' || ev.type === 'popcard') {
      if (ev.logLine && !ev._logged) { ev._logged = true; pushLog(ev.logLine); }
      clearCardOverlay();
    }
  }

  function spawnFloat(ctr, text, color) {
    anim.floats.push({ x: ctr.x, y: ctr.y, text: text, color: color, start: Date.now(), dur: 1400 });
  }

  function cardTextOf(card) {
    if (!card) return '';
    return window._pick(card.text, card.textEn) || '';
  }
  function cardSignature(st) {
    if (!st.lastCard) return '';
    var eff = st.lastCardEffect;
    return [st.rollCount || 0, st.lastCard.text || '', eff ? (eff.player + '|' + (eff.delta || 0) + '|' + (eff.summary || '')) : ''].join('#');
  }
  function rentSignature(r) {
    return r ? [r.payer, r.owner, r.amount, r.space].join('|') : '';
  }
  function taxSignature(t) {
    return t ? [t.player, t.space, t.amount].join('|') : '';
  }
  function tradeSignature(tr) {
    return tr ? [tr.from, tr.to, tr.accepted ? 1 : 0, tr.offerCash || 0, tr.requestCash || 0].join('|') : '';
  }
  function movesListOf(st) {
    if (st.lastMoves && st.lastMoves.length) return st.lastMoves;
    return st.lastMove ? [st.lastMove] : [];
  }
  function movesSignature(st) {
    var list = movesListOf(st);
    return list.map(moveSignature).join(';');
  }

  // ---------- diff → 事件 ----------
  function buildEvents(st) {
    var evs = [];
    var moves = movesListOf(st);
    var curMovesSig = movesSignature(st);
    var rolled = prevSnap && st.rollCount != null ? st.rollCount !== prevSnap.rollCount
      : moves.length > 0 && curMovesSig !== (prevSnap && prevSnap.movesSig) && moves[0].kind === 'walk' && moves[0].steps === (st.dice[0] + st.dice[1]);
    if (rolled && st.dice && st.dice[0]) {
      evs.push({ type: 'dice', dur: isReduced() ? 150 : 400, final: [st.dice[0], st.dice[1]] });
      // Hold on the result so the total can be read before the token starts walking.
      evs.push({ type: 'wait', dur: isReduced() ? 80 : 260 });
    }

    var movesChanged = moves.length > 0 && curMovesSig !== (prevSnap && prevSnap.movesSig);
    var cardChanged = !!(st.lastCard && cardSignature(st) !== (prevSnap && prevSnap.cardSig));
    var taxChanged = !!(st.lastTax && taxSignature(st) !== (prevSnap && prevSnap.taxSig));
    var newlyJailed = [];
    if (prevSnap) {
      (st.inJail || []).forEach(function (j, i) {
        if (j && !prevSnap.jail[i]) newlyJailed.push(i);
      });
    }

    function pushMoveEv(mv) {
      evs.push({ type: 'move', player: mv.player, from: mv.from, to: mv.to, steps: mv.steps, kind: mv.kind, passedGo: mv.passedGo, dur: 380 });
    }
    function pushCardEv() {
      var cText = cardTextOf(st.lastCard);
      var eff = st.lastCardEffect;
      var actor = eff ? eff.player : st.currentPlayer;
      var who = actor === playerIndex ? _t('mp_you_drew_card') : _tf('mp_drew_card', nameOf(actor));
      var tone = eff && eff.tone === 'gain' ? 'gain' : eff && eff.tone === 'loss' ? 'loss' : (!eff ? 'gain' : 'info');
      var effBadge = '';
      if (eff && eff.delta) effBadge = (eff.delta > 0 ? '+$' + eff.delta : '-$' + Math.abs(eff.delta));
      else if (eff && eff.summary && eff.summary !== cText) effBadge = eff.summary;
      evs.push({
        type: 'card',
        manualDone: true,
        maxDur: 1650,
        dur: 1400,
        who: who,
        cardText: cText,
        effBadge: effBadge,
        tone: tone,
        logLine: cText
      });
    }
    function pushJailPopEv(pi) {
      var whoName = pi === playerIndex ? _t('mp_you') : nameOf(pi);
      var txt = _tf('mp_ann_jail', whoName);
      evs.push({
        type: 'popcard',
        manualDone: true,
        maxDur: 1100,
        dur: 900,
        icon: 'policecar',
        title: txt,
        tone: 'warn',
        logLine: txt
      });
    }

    var jailShown = false;
    if (movesChanged) {
      var m0 = moves[0];
      if (m0.cause === 'jail' && newlyJailed.indexOf(m0.player) >= 0) {
        // 3rd double straight to jail: pop jail card then teleport
        pushJailPopEv(m0.player);
        jailShown = true;
      }
      pushMoveEv(m0);

      // Between primary walk and any follow-up move: show Chance card OR Go-to-Jail pop
      if (cardChanged) {
        pushCardEv();
        if (st.lastCard && st.lastCard.type === 'jail') jailShown = true;
      } else if (moves.length > 1 && moves[1].cause === 'jail' && newlyJailed.indexOf(moves[1].player) >= 0) {
        pushJailPopEv(moves[1].player);
        jailShown = true;
      }

      for (var mi = 1; mi < moves.length; mi++) {
        if (mi > 1 && moves[mi].cause === 'jail' && newlyJailed.indexOf(moves[mi].player) >= 0 && !jailShown) {
          pushJailPopEv(moves[mi].player);
          jailShown = true;
        }
        pushMoveEv(moves[mi]);
      }
    } else if (cardChanged) {
      pushCardEv();
      if (st.lastCard && st.lastCard.type === 'jail') jailShown = true;
    }

    if (taxChanged) {
      var tx = st.lastTax;
      var spLabel = window._pick(tx.name, tx.nameEn) || '';
      var actorLabel = tx.player === playerIndex ? _t('mp_you') : nameOf(tx.player);
      evs.push({
        type: 'popcard',
        manualDone: true,
        maxDur: 1800,
        dur: 1400,
        icon: 'money',
        title: spLabel,
        sub: '-$' + tx.amount,
        tone: 'loss',
        space: tx.space,
        floatText: '-$' + tx.amount,
        floatColor: '#e74c3c',
        logLine: _tf('mp_paid_tax', actorLabel, spLabel, tx.amount)
      });
    }

    if (st.lastRent && rentSignature(st.lastRent) !== (prevSnap && prevSnap.rentSig) && st.lastRent.amount > 0) {
      evs.push({
        type: 'rent',
        space: st.lastRent.space,
        amount: st.lastRent.amount,
        owner: st.lastRent.owner,
        logLine: _tf('mp_pay_rent', nameOf(st.lastRent.payer), st.lastRent.amount, nameOf(st.lastRent.owner)),
        dur: 300
      });
    }

    if (prevSnap) {
      var board = st.board || [];
      var owners = ownersOf(st);
      Object.keys(owners).forEach(function (i) {
        var prop = { owner: owners[i] }, before = prevSnap.owners[i];
        if (prop.owner != null && before == null && !(st.lastTrade && tradeSignature(st.lastTrade) !== prevSnap.tradeSig)) {
          announceEv(evs, _tf('mp_ann_bought', prop.owner === playerIndex ? _t('mp_you') : nameOf(prop.owner), spName(board[i])), { icon: '🏠', tone: 'gain', ms: 1300 });
        }
      });
      if (!jailShown) {
        newlyJailed.forEach(function (i) { pushJailPopEv(i); });
      }
      if (st.lastTrade && st.lastTrade.accepted && tradeSignature(st.lastTrade) !== prevSnap.tradeSig) {
        announceEv(evs, _t('mp_ann_trade_done'), { icon: '🤝', sub: nameOf(st.lastTrade.from) + ' ⇄ ' + nameOf(st.lastTrade.to), tone: 'info', ms: 1600 });
      }
      (st.eliminated || []).forEach(function (e, i) {
        if (e && !prevSnap.elim[i]) announceEv(evs, _tf('mp_ann_bankrupt', i === playerIndex ? _t('mp_you') : nameOf(i)), { icon: '💸', tone: 'loss', ms: 2000 });
      });
    }
    return evs;
  }

  // Queue an announcement card after the moves before it, and pause the board while it shows.
  function announceEv(evs, title, opts) {
    evs.push({ type: 'announce', title: title, opts: opts, dur: Math.min(opts.ms || 1500, 1600) });
  }

  function pushLog(s) { eventLog.push(s); if (eventLog.length > 3) eventLog.shift(); }

  function getBuildableSpaces(st, pi) {
    var board = st.board || [];
    var buildable = [];
    for (var i = 0; i < board.length; i++) {
      var s = board[i];
      if (!s || s.type !== 'property') continue;
      var prop = st.properties[i];
      if (!prop || prop.owner !== pi || (prop.houses || 0) >= 5) continue;
      var grp = s.group;
      var gs = [];
      board.forEach(function (b, j) { if (b && b.group === grp) gs.push(j); });
      if (gs.every(function (j) { return st.properties[j] && st.properties[j].owner === pi; })) buildable.push(i);
    }
    return buildable;
  }

  function cardEffectPalette(tone) {
    if (tone === 'gain') return { bg: '#e8f6ee', border: '#43a36d', text: '#205f3d' };
    if (tone === 'loss') return { bg: '#fbeaea', border: '#d76b6b', text: '#7a2727' };
    return { bg: '#f6efe2', border: '#c8a45c', text: '#6b5537' };
  }

  function buildCardEffectBanner(st, pi) {
    var effect = st.lastCardEffect;
    if (!effect) return null;
    var palette = cardEffectPalette(effect.tone);
    var box = document.createElement('div');
    var actorName = effect.player === pi ? _t('mp_you') : nameOf(effect.player);
    var prefix = effect.player === pi ? _t('mp_you_drew_card') : _tf('mp_drew_card', actorName);
    box.style.cssText = 'width:100%;padding:10px 12px;border-radius:12px;border:1px solid ' + palette.border + ';background:' + palette.bg + ';color:' + palette.text + ';box-shadow:0 6px 18px rgba(90,74,50,.08);';

    var title = document.createElement('div');
    title.style.cssText = 'font-size:13px;font-weight:800;margin-bottom:4px;';
    title.textContent = prefix;
    box.appendChild(title);

    var summary = document.createElement('div');
    summary.style.cssText = 'font-size:12px;line-height:1.45;';
    summary.textContent = effect.summary || (st.lastCard && st.lastCard.text) || '';
    box.appendChild(summary);

    return box;
  }

  function snapOf(st) {
    return {
      lastMove: moveSignature(st.lastMove),
      movesSig: movesSignature(st),
      cardSig: cardSignature(st),
      rentSig: rentSignature(st.lastRent),
      taxSig: taxSignature(st.lastTax),
      tradeSig: tradeSignature(st.lastTrade),
      dice: st.dice ? [st.dice[0], st.dice[1]] : [0, 0],
      rollCount: st.rollCount,
      round: st.round,
      owners: ownersOf(st),
      jail: (st.inJail || []).slice(),
      elim: (st.eliminated || []).slice()
    };
  }

  // properties is keyed by board index (object or array); map index -> owner
  function ownersOf(st) {
    var o = {};
    Object.keys(st.properties || {}).forEach(function (k) { var p = st.properties[k]; o[k] = p ? p.owner : null; });
    return o;
  }

  function moveSignature(move) {
    return move ? [move.player, move.from, move.to, move.steps, move.kind, move.passedGo ? 1 : 0].join('|') : '';
  }

  function cloneForDisplay(st) {
    // 仅克隆动画会改写的字段，其余引用共享
    var c = Object.assign({}, st);
    c.positions = st.positions ? st.positions.slice() : [];
    return c;
  }

  // ---------- 操作面板 ----------
  function buildPanel(st) {
    var panel = document.getElementById('mono-panel');
    if (!panel || !st) return;
    panel.innerHTML = '';
    var pi = playerIndex;
    var board = st.board || [];
    var isMyTurn = st.currentPlayer === pi && (winnerIdx === null || winnerIdx === undefined);
    if (isMyTurn && anim.queue.length === 0 && !anim.cur && anim.running) {
      anim.running = false;
    }
    var animating = anim.running;
    var cash = (st.cash && st.cash[pi] !== undefined) ? st.cash[pi] : 0;
    var effectBanner = buildCardEffectBanner(st, pi);

    var cashEl = document.createElement('div');
    cashEl.className = 'mono-cash';
    cashEl.style.cssText = 'font-size:15px;font-weight:800;color:#5a4a32;';
    setText(cashEl, _tf('mp_cash', cash));
    panel.appendChild(cashEl);

    var roundInfo = buildRoundInfo(st);
    if (roundInfo) panel.appendChild(roundInfo);

    if (effectBanner) panel.appendChild(effectBanner);

    if (st.tradeOffer) {
      panel.appendChild(buildTradeOfferCard(st, pi));
      return;
    }

    if (!isMyTurn) {
      var w = document.createElement('div');
      w.style.cssText = 'color:var(--text-muted);font-size:13px;';
      w.textContent = animating ? '…' : _tf('mp_waiting', nameOf(st.currentPlayer));
      panel.appendChild(w);
      return;
    }
    if (animating) { var d = document.createElement('div'); d.style.cssText = 'color:var(--text-muted);font-size:13px;'; d.textContent = '…'; panel.appendChild(d); return; }

    if (st.inJail && st.inJail[pi]) {
      var jl = document.createElement('div');
      jl.style.cssText = 'font-size:12px;color:#e74c3c;width:100%;text-align:center;';
      jl.textContent = _tf('mp_in_jail', (st.jailTurns[pi] || 0));
      panel.appendChild(jl);
    }

    if (st.phase === 'waiting') {
      addBtn(panel, _t('mp_roll_dice'), 'btn-primary', function () { wsSend({ type: 'roll' }); });
      if (!(st.tradeTries >= 3)) addBtn(panel, _t('mp_trade'), '', function () { openTradeDialog(st, pi); });
    } else if (st.phase === 'landed' && st.pendingAction === 'can_buy') {
      var sp = board[st.positions[pi]] || {};
      addBtn(panel, _tf('mp_buy', spName(sp), (sp.price || 0)), 'btn-primary', function () { wsSend({ type: 'buy' }); });
      addBtn(panel, _t('mp_skip'), '', function () { wsSend({ type: 'skip_buy' }); });
    } else if (st.phase === 'landed' && st.pendingAction === 'can_build') {
      var ownSpace = board[st.positions[pi]] || {};
      var ownProp = st.properties[st.positions[pi]] || { houses: 0 };
      addBtn(panel, _tf('mp_upgrade', spName(ownSpace), ownProp.houses, ownProp.houses + 1, ((ownSpace.price || 0) / 2)), 'btn-primary', function () {
        wsSend({ type: 'build' });
      });
      addBtn(panel, _t('mp_skip_upgrade'), '', function () { wsSend({ type: 'skip_buy' }); });
    } else if (st.phase === 'end_turn') {
      // 可建房的垄断地产
      var buildable = getBuildableSpaces(st, pi);
      buildable.forEach(function (i) {
        var s = board[i];
        addBtn(panel, spName(s) + ' (' + (st.properties[i].houses || 0) + '→' + ((st.properties[i].houses || 0) + 1) + ') $' + (s.price / 2), '', function () { wsSend({ type: 'build', spaceIndex: i }); }, '11px', 'build');
      });
      if (!(st.tradeTries >= 3)) addBtn(panel, _t('mp_trade'), '', function () { openTradeDialog(st, pi); });
      addBtn(panel, _t('mp_end_turn'), 'btn-primary', function () { wsSend({ type: 'end_turn' }); });
    }
  }

  function groupHasHousesClient(st, pos) {
    var board = st.board || [];
    var s = board[pos];
    if (!s || s.type !== 'property') return false;
    for (var i = 0; i < board.length; i++) {
      var sp = board[i];
      if (sp && sp.group === s.group && st.properties[i] && (st.properties[i].houses || 0) > 0) return true;
    }
    return false;
  }

  function buildTradeOfferCard(st, pi) {
    var offer = st.tradeOffer;
    var board = st.board || [];
    var card = document.createElement('div');
    card.className = 'mono-trade-offer-card';
    card.style.cssText = 'background:#fffdf7;border:2px solid #c8a45c;border-radius:10px;padding:12px;margin:8px 0;width:100%;max-width:480px;box-shadow:0 4px 12px rgba(0,0,0,0.08);';

    function propNames(arr) {
      if (!arr || arr.length === 0) return _t('mp_trade_no_props');
      return arr.map(function(idx) { return spName(board[idx]); }).join(', ');
    }

    if (offer.to === pi) {
      var title = document.createElement('div');
      title.style.cssText = 'font-weight:700;font-size:14px;color:#2c3e50;margin-bottom:8px;';
      title.textContent = _tf('mp_trade_proposal', nameOf(offer.from));
      card.appendChild(title);

      var details = document.createElement('div');
      details.style.cssText = 'font-size:13px;line-height:1.6;color:#555;margin-bottom:12px;';
      details.innerHTML = '<div><strong>' + _t('mp_trade_gives') + ':</strong> ' + (offer.offerCash ? ('$' + offer.offerCash + ' ') : '') + propNames(offer.offerProps) + '</div>' +
                          '<div><strong>' + _t('mp_trade_wants') + ':</strong> ' + (offer.requestCash ? ('$' + offer.requestCash + ' ') : '') + propNames(offer.requestProps) + '</div>';
      card.appendChild(details);

      var btnRow = document.createElement('div');
      btnRow.className = 'mono-trade-offer-actions';
      btnRow.style.cssText = 'display:flex;gap:8px;justify-content:center;width:100%;';
      addBtn(btnRow, _t('mp_trade_accept'), 'btn-primary', function() { wsSend({ type: 'trade_accept' }); });
      addBtn(btnRow, _t('mp_trade_decline'), '', function() { wsSend({ type: 'trade_decline' }); });
      card.appendChild(btnRow);
    } else if (offer.from === pi) {
      var outMsg = document.createElement('div');
      outMsg.style.cssText = 'font-size:13px;color:#7f8c8d;margin-bottom:8px;text-align:center;';
      outMsg.textContent = _tf('mp_trade_outgoing', nameOf(offer.to));
      card.appendChild(outMsg);

      var btnRow = document.createElement('div');
      btnRow.className = 'mono-trade-offer-actions';
      btnRow.style.cssText = 'display:flex;justify-content:center;width:100%;';
      addBtn(btnRow, _t('mp_trade_cancel'), '', function() { wsSend({ type: 'trade_cancel' }); });
      card.appendChild(btnRow);
    } else {
      var otherMsg = document.createElement('div');
      otherMsg.style.cssText = 'font-size:13px;color:#7f8c8d;text-align:center;';
      otherMsg.textContent = _tf('mp_trade_waiting_other', nameOf(offer.from), nameOf(offer.to));
      card.appendChild(otherMsg);
    }
    return card;
  }

  function openTradeDialog(st, pi) {
    var oldModal = document.getElementById('mono-trade-modal');
    if (oldModal) oldModal.remove();

    var modal = document.createElement('div');
    modal.id = 'mono-trade-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;';

    var box = document.createElement('div');
    box.style.cssText = 'background:#fffdf7;border-radius:12px;padding:20px;width:100%;max-width:520px;max-height:85vh;overflow-y:auto;box-shadow:0 10px 30px rgba(0,0,0,0.3);display:flex;flex-direction:column;gap:12px;';

    var header = document.createElement('div');
    header.style.cssText = 'font-size:16px;font-weight:700;color:#2c3e50;display:flex;justify-content:space-between;align-items:center;';
    header.innerHTML = '<span></span>';
    setText(header.firstChild, _t('mp_trade'));
    var closeCross = document.createElement('span');
    closeCross.style.cssText = 'cursor:pointer;font-size:18px;color:#888;';
    closeCross.textContent = '✕';
    function closeTradeModal() {
      if (window.Motion && Motion.hideModal) Motion.hideModal(modal, function() { modal.remove(); });
      else modal.remove();
    }
    closeCross.onclick = closeTradeModal;
    header.appendChild(closeCross);
    box.appendChild(header);

    // Target player select
    var targetRow = document.createElement('div');
    targetRow.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px;';
    targetRow.innerHTML = '<label>' + _t('mp_trade_select_player') + ':</label>';
    var select = document.createElement('select');
    select.style.cssText = 'flex:1;padding:4px 8px;border-radius:6px;border:1px solid #ccc;';

    var targets = [];
    for (var p = 0; p < (st._playerCount || 0); p++) {
      if (p !== pi && (!st.eliminated || !st.eliminated[p])) {
        targets.push(p);
        var opt = document.createElement('option');
        opt.value = p;
        opt.textContent = nameOf(p) + ' ($' + (st.cash[p] || 0) + ')';
        select.appendChild(opt);
      }
    }
    targetRow.appendChild(select);
    box.appendChild(targetRow);

    if (targets.length === 0) {
      modal.remove();
      return;
    }

    var bodyContainer = document.createElement('div');
    box.appendChild(bodyContainer);

    var offerSlider = null, requestSlider = null;

    function renderTradeColumns() {
      bodyContainer.innerHTML = '';
      offerSlider = null;
      requestSlider = null;
      var targetIdx = parseInt(select.value, 10);
      var grid = document.createElement('div');
      grid.className = 'mono-trade-grid';

      // Left Column: You Offer
      var leftCol = document.createElement('div');
      leftCol.style.cssText = 'border:1px solid #e0d5c1;border-radius:8px;padding:10px;background:#fcf9f2;';
      leftCol.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:8px;color:#8B5A2B;">' + _t('mp_trade_my_offer') + '</div>';
      var offerCashWrap = document.createElement('div');
      offerCashWrap.style.marginBottom = '8px';
      if (window.GNUI && window.GNUI.sliderSteps) {
        offerSlider = window.GNUI.sliderSteps({
          label: _t('mp_trade_cash'),
          min: 0,
          max: Math.max(0, st.cash[pi] || 0),
          step: 50,
          value: 0
        });
        offerCashWrap.appendChild(offerSlider);
      }
      leftCol.appendChild(offerCashWrap);
      var leftPropsLbl = document.createElement('div');
      leftPropsLbl.style.cssText = 'font-size:12px;font-weight:600;margin-bottom:4px;';
      leftPropsLbl.textContent = _t('mp_trade_props') + ':';
      leftCol.appendChild(leftPropsLbl);
      var leftProps = document.createElement('div');
      leftProps.style.cssText = 'display:flex;flex-direction:column;gap:4px;max-height:160px;overflow-y:auto;font-size:12px;';

      var myPropCount = 0;
      for (var i = 0; i < (st.board || []).length; i++) {
        var prop = st.properties[i];
        if (prop && prop.owner === pi) {
          myPropCount++;
          var s = st.board[i];
          var hasHouses = groupHasHousesClient(st, i);
          var row = document.createElement('label');
          row.style.cssText = 'display:flex;align-items:center;gap:4px;' + (hasHouses ? 'opacity:0.5;color:#999;' : '');
          row.innerHTML = '<input type="checkbox" class="trade-offer-prop" value="' + i + '" ' + (hasHouses ? 'disabled' : '') + ' />' +
                          '<span>' + spName(s) + (hasHouses ? ' (' + _t('mp_trade_has_houses') + ')' : '') + '</span>';
          leftProps.appendChild(row);
        }
      }
      if (myPropCount === 0) leftProps.innerHTML = '<span style="color:#999;font-size:11px;">' + _t('mp_trade_no_props') + '</span>';
      leftCol.appendChild(leftProps);
      grid.appendChild(leftCol);

      // Right Column: You Request
      var rightCol = document.createElement('div');
      rightCol.style.cssText = 'border:1px solid #e0d5c1;border-radius:8px;padding:10px;background:#fcf9f2;';
      rightCol.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:8px;color:#2980b9;">' + _t('mp_trade_target_offer') + '</div>';
      var requestCashWrap = document.createElement('div');
      requestCashWrap.style.marginBottom = '8px';
      if (window.GNUI && window.GNUI.sliderSteps) {
        requestSlider = window.GNUI.sliderSteps({
          label: _t('mp_trade_cash'),
          min: 0,
          max: Math.max(0, st.cash[targetIdx] || 0),
          step: 50,
          value: 0
        });
        requestCashWrap.appendChild(requestSlider);
      }
      rightCol.appendChild(requestCashWrap);
      var rightPropsLbl = document.createElement('div');
      rightPropsLbl.style.cssText = 'font-size:12px;font-weight:600;margin-bottom:4px;';
      rightPropsLbl.textContent = _t('mp_trade_props') + ':';
      rightCol.appendChild(rightPropsLbl);
      var rightProps = document.createElement('div');
      rightProps.style.cssText = 'display:flex;flex-direction:column;gap:4px;max-height:160px;overflow-y:auto;font-size:12px;';

      var targetPropCount = 0;
      for (var j = 0; j < (st.board || []).length; j++) {
        var tProp = st.properties[j];
        if (tProp && tProp.owner === targetIdx) {
          targetPropCount++;
          var ts = st.board[j];
          var tHasHouses = groupHasHousesClient(st, j);
          var tRow = document.createElement('label');
          tRow.style.cssText = 'display:flex;align-items:center;gap:4px;' + (tHasHouses ? 'opacity:0.5;color:#999;' : '');
          tRow.innerHTML = '<input type="checkbox" class="trade-request-prop" value="' + j + '" ' + (tHasHouses ? 'disabled' : '') + ' />' +
                           '<span>' + spName(ts) + (tHasHouses ? ' (' + _t('mp_trade_has_houses') + ')' : '') + '</span>';
          rightProps.appendChild(tRow);
        }
      }
      if (targetPropCount === 0) rightProps.innerHTML = '<span style="color:#999;font-size:11px;">' + _t('mp_trade_no_props') + '</span>';
      rightCol.appendChild(rightProps);
      grid.appendChild(rightCol);

      bodyContainer.appendChild(grid);
    }

    select.onchange = renderTradeColumns;
    renderTradeColumns();

    var footer = document.createElement('div');
    footer.className = 'mono-trade-modal-actions';
    footer.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:8px;flex-wrap:nowrap;width:100%;';
    addBtn(footer, _t('mp_trade_send'), 'btn-primary', function() {
      var targetIdx = parseInt(select.value, 10);
      var offerCash = offerSlider ? offerSlider.getValue() : 0;
      var requestCash = requestSlider ? requestSlider.getValue() : 0;

      var offerProps = [];
      document.querySelectorAll('.trade-offer-prop:checked').forEach(function(el) {
        offerProps.push(parseInt(el.value, 10));
      });
      var requestProps = [];
      document.querySelectorAll('.trade-request-prop:checked').forEach(function(el) {
        requestProps.push(parseInt(el.value, 10));
      });

      if (offerCash === 0 && requestCash === 0 && offerProps.length === 0 && requestProps.length === 0) {
        return;
      }

      wsSend({
        type: 'trade_offer',
        to: targetIdx,
        offerCash: offerCash,
        offerProps: offerProps,
        requestCash: requestCash,
        requestProps: requestProps,
      });
      closeTradeModal();
    });
    addBtn(footer, _t('mp_trade_close'), '', closeTradeModal);
    box.appendChild(footer);

    modal.appendChild(box);
    document.body.appendChild(modal);
  }


  // 限时赛：显示 第 x/y 轮；因轮数上限结束时列出各人资产
  function buildRoundInfo(st) {
    if (!st.round) return null;
    var el = document.createElement('div');
    el.style.cssText = 'font-size:12px;color:var(--text-muted);';
    var txt = st.roundLimit
      ? window._pick('第 %s 轮', 'Round %s').replace('%s', st.round + '/' + st.roundLimit)
      : window._pick('第 %s 轮', 'Round %s').replace('%s', st.round);
    if (st.phase === 'gameover' && st.endReason === 'rounds' && st.assets) {
      txt += window._pick(' · 轮数已满，按资产排名：', ' · Round limit reached, ranked by assets: ');
      txt += st.assets.map(function (a, i) { return nameOf(i) + ' $' + a; }).join(' / ');
    }
    el.textContent = txt;
    return el;
  }

  // Plain text, with any emoji from the language file swapped for its drawing
  function setText(el, text, icon) {
    if (window.GameIcons) el.innerHTML = (icon ? gi(icon) + ' ' : '') + window.GameIcons.inHtml(escHtml(text));
    else el.textContent = text;
  }

  function addBtn(panel, text, cls, onclick, fontSize, icon) {
    var b = document.createElement('button');
    b.className = 'btn ' + (cls || '');
    setText(b, text, icon);
    b.style.whiteSpace = 'nowrap';
    if (fontSize) { b.style.fontSize = fontSize; b.style.padding = '10px 12px'; } // a late game has many houses to build: keep End turn on the screen
    b.onclick = onclick;
    panel.appendChild(b);
  }

  function buildLegend(st) {
    var legend = document.getElementById('mono-legend');
    if (!legend || !st) return;
    legend.innerHTML = '';
    for (var p = 0; p < (st._playerCount || 0); p++) {
      var chip = document.createElement('div');
      var elim = st.eliminated && st.eliminated[p];
      chip.className = 'mono-legend-chip' + (p === playerIndex ? ' is-me' : '') + (elim ? ' is-elim' : '');
      chip.style.background = PLAYER_COLORS[p] + '22';
      chip.style.borderColor = PLAYER_COLORS[p];
      var nameSpan = document.createElement('span');
      nameSpan.className = 'mono-chip-name';
      nameSpan.textContent = (p + 1) + '·' + nameOf(p) + ' ';
      var cashSpan = document.createElement('span');
      cashSpan.className = 'mono-chip-cash';
      cashSpan.textContent = '$' + (st.cash[p] || 0);
      chip.appendChild(nameSpan);
      chip.appendChild(cashSpan);
      legend.appendChild(chip);
    }
  }

  // ---------- 地契 ----------
  // The print on a phone-sized board is tiny, so tapping a space (or resting the mouse on it) opens its deed.
  var RAIL_RENT = [25, 50, 100, 200]; // mirrors RAILROAD_RENT in games/monopoly.js
  var deed = { el: null, idx: -1, hoverTimer: null, byHover: false };

  // What the deed says. Kept free of DOM so the test can compare it with the server's rules.
  function deedInfo(st, idx) {
    var sp = (st.board || [])[idx];
    if (!sp || ['property', 'railroad', 'utility'].indexOf(sp.type) < 0) return null;
    var props = st.properties || {};
    var own = props[idx] || null;
    var same = [];
    st.board.forEach(function (b, i) {
      if (b && b.type === sp.type && (sp.type !== 'property' || b.group === sp.group)) same.push(i);
    });
    var held = own ? same.filter(function (i) { return props[i] && props[i].owner === own.owner; }).length : 0;
    var full = !!own && held === same.length;
    var rows = [], now = -1;
    if (sp.type === 'property') {
      var h = own ? own.houses || 0 : -1;
      rows = [{ k: _t('mp_deed_land'), v: sp.rent[0] }, { k: _t('mp_deed_full'), v: sp.rent[0] * 2 }];
      for (var n = 1; n <= 4; n++) rows.push({ icon: 'house', k: '× ' + n, v: sp.rent[n] });
      rows.push({ icon: 'hotel', k: '', v: sp.rent[5] });
      if (own) now = h === 0 ? (full ? 1 : 0) : h + 1;
    } else if (sp.type === 'railroad') {
      rows = RAIL_RENT.map(function (v, i) { return { icon: 'train', k: '× ' + (i + 1), v: v }; });
      if (own) now = held - 1;
    }
    return { sp: sp, owner: own ? own.owner : -1, rows: rows, now: now, build: sp.type === 'property' ? sp.price / 2 : 0 };
  }
  window._monoDeedInfo = deedInfo;

  function closeDeed() {
    clearTimeout(deed.hoverTimer);
    if (deed.el) deed.el.remove();
    deed.el = null; deed.idx = -1; deed.byHover = false;
  }

  function showDeed(idx, byHover) {
    var info = latestState && deedInfo(latestState, idx);
    if (!info) { closeDeed(); return; }
    var fresh = deed.idx !== idx;
    if (fresh) closeDeed();
    window.injectStylesOnce('mono-deed-styles',
      '.mono-deed{position:absolute;left:50%;top:50%;z-index:6;width:min(250px,74%);box-sizing:border-box;transform:translate(-50%,-50%);border-radius:14px;overflow:hidden;background:#fffdf8;color:#3a3020;line-height:1.35;box-shadow:0 2px 6px rgba(60,45,20,.2),0 18px 44px rgba(60,45,20,.36);cursor:pointer;}' +
      '.mono-deed.is-hover{pointer-events:none;}' +
      '.mono-deed-head{padding:10px 14px;text-align:center;font-size:19px;font-weight:800;}' +
      '.mono-deed-body{padding:8px 14px 12px;font-size:14px;}' +
      '.mono-deed-row{display:flex;justify-content:space-between;gap:12px;padding:3px 8px;margin:0 -8px;border-radius:7px;font-variant-numeric:tabular-nums;}' +
      '.mono-deed-row.is-now{background:#f4e6c3;font-weight:800;}' +
      '.mono-deed-foot{margin-top:6px;padding-top:7px;border-top:1px dashed #cbbfa6;}' +
      '.mono-deed-own{display:inline-flex;align-items:center;gap:6px;min-width:0;}' +
      '.mono-deed-own i{flex:none;width:11px;height:11px;border-radius:50%;}' +
      '.mono-deed-own b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:130px;}' +
      '@media (orientation:landscape) and (max-height:540px){.mono-deed-head{padding:5px 12px;font-size:15px;}.mono-deed-body{padding:4px 14px 6px;font-size:12px;}.mono-deed-row{padding-block:1px;}.mono-deed-foot{margin-top:3px;padding-top:3px;}}');
    var sp = info.sp;
    var row = function (k, v, now) { return '<div class="mono-deed-row' + (now ? ' is-now' : '') + '"><span>' + k + '</span><span>' + v + '</span></div>'; };
    var html = '<div class="mono-deed-head" style="background:' + (sp.color || '#6b5537') + ';color:' + (sp.color === '#F1C40F' || sp.color === '#F39C12' ? '#3a2a08' : '#fff') + '">' +
      (typeIcon(sp) ? gi(typeIcon(sp)) + ' ' : '') + escHtml(spName(sp)) + '</div><div class="mono-deed-body">' +
      info.rows.map(function (r, i) { return row((r.icon ? gi(r.icon) + ' ' : '') + r.k, '$' + r.v, i === info.now); }).join('') +
      (sp.type === 'utility' ? '<div class="mono-deed-row">' + _t('mp_deed_utility') + '</div>' : '') +
      '<div class="mono-deed-foot">' + row(_t('mp_deed_price'), '$' + sp.price) +
      (info.build ? row(_t('mp_deed_build'), '$' + info.build) : '') +
      row(_t('mp_deed_owner'), info.owner < 0 ? _t('mp_deed_none')
        : '<span class="mono-deed-own"><i style="background:' + PLAYER_COLORS[info.owner % PLAYER_COLORS.length] + '"></i><b>' + escHtml(nameOf(info.owner)) + '</b></span>') +
      '</div></div>';
    if (!deed.el) {
      deed.el = document.createElement('div');
      deed.el.addEventListener('click', closeDeed);
      stageEl.appendChild(deed.el);
    }
    deed.idx = idx; deed.byHover = !!byHover;
    deed.el.className = 'mono-deed' + (byHover ? ' is-hover' : '');
    if (deed.html !== html || fresh) { deed.el.innerHTML = html; deed.html = html; }
    if (fresh && deed.el.animate) {
      var small = isReduced() ? 'translate(-50%,-50%)' : 'translate(-50%,-50%) scale(.92)';
      deed.el.animate([{ opacity: 0, transform: small }, { opacity: 1, transform: 'translate(-50%,-50%)' }], { duration: 160, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }

  function cellAt(e) {
    var r = canvas.getBoundingClientRect();
    var x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
    for (var i = 0; i < cells.length; i++) {
      var g = cells[i];
      if (g && x >= g.x && x < g.x + g.w && y >= g.y && y < g.y + g.h) return i;
    }
    return -1;
  }

  function bindDeeds() {
    canvas.addEventListener('click', function (e) {
      if (mag.suppressClick) { clearSuppressClick(); return; }
      if (mag.el) return;
      var i = cellAt(e);
      if (i < 0 || (i === deed.idx && !deed.byHover)) closeDeed();
      else showDeed(i, false);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var i = cellAt(e);
      canvas.style.cursor = i >= 0 && latestState && deedInfo(latestState, i) ? 'pointer' : '';
      if (i === deed.idx || (deed.el && !deed.byHover)) return;
      closeDeed();
      if (i >= 0) deed.hoverTimer = setTimeout(function () { showDeed(i, true); }, 350);
    });
    canvas.addEventListener('pointerleave', function () {
      clearTimeout(deed.hoverTimer);
      if (deed.byHover) closeDeed();
    });
  }

  // ---------- 长按放大卡片 ----------
  // Board text is tiny on phones: holding any space ~450ms (or right-click on desktop) opens an enlarged card.
  var MAG_HOLD_MS = 450;
  var MAG_MOVE_PX = 10;
  var MAG_HEAD_BG = {
    railroad: '#4a5568', utility: '#2b6cb0', chance: '#9a7732', tax: '#a94442',
    go: '#2f7d4d', jail_visit: '#5d5850', free_parking: '#3a7a5c', go_to_jail: '#c0392b'
  };
  var mag = {
    el: null, idx: -1, mode: '', html: '',
    holdTimer: null, suppressTimer: null, suppressClick: false,
    pointerId: null, startX: 0, startY: 0,
    onWinRelease: null, onKeyDown: null
  };

  function ensureMagnifyStyles() {
    if (!window.injectStylesOnce) return;
    window.injectStylesOnce('monomag-styles',
      '.monomag-backdrop{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;' +
        'padding:12px;background:rgba(28,27,25,.42);box-sizing:border-box;touch-action:none;' +
        'user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;}' +
      '.monomag-card{position:relative;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 24px);' +
        'max-height:calc(100dvh - 24px);overflow-y:auto;border-radius:16px;' +
        'background:var(--ge-paper,#fffdf8);color:var(--ge-ink,#1c1b19);' +
        'border:1px solid var(--ge-line,rgba(28,27,25,.12));' +
        'box-shadow:var(--ge-shadow-lift,0 4px 12px rgba(0,0,0,.12),0 16px 32px rgba(0,0,0,.14));' +
        'box-sizing:border-box;line-height:1.4;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;}' +
      '.monomag-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;}' +
      '.monomag-head-text{min-width:0;flex:1 1 auto;}' +
      '.monomag-name{font-size:21px;font-weight:800;line-height:1.25;word-break:break-word;display:flex;align-items:center;gap:6px;flex-wrap:wrap;}' +
      '.monomag-name svg{width:1.05em;height:1.05em;flex:none;}' +
      '.monomag-sub{font-size:13px;font-weight:700;opacity:.92;margin-top:3px;}' +
      '.monomag-close{flex:0 0 auto;min-width:40px;min-height:40px;border:0;border-radius:999px;' +
        'background:rgba(255,255,255,.22);color:inherit;font-size:20px;font-weight:700;line-height:1;' +
        'display:inline-flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent;}' +
      '.monomag-head.is-light .monomag-close{background:rgba(28,27,25,.1);}' +
      '.monomag-close:focus-visible{outline:2px solid currentColor;outline-offset:2px;}' +
      '@media (hover:hover){.monomag-close:hover{background:rgba(255,255,255,.34);}.monomag-head.is-light .monomag-close:hover{background:rgba(28,27,25,.18);}}' +
      '.monomag-body{padding:12px 16px 14px;font-size:15px;display:flex;flex-direction:column;gap:8px;}' +
      '.monomag-section-title{font-size:12px;font-weight:800;color:var(--ge-ink-soft,#5d5850);letter-spacing:.04em;margin-bottom:2px;}' +
      '.monomag-rows{display:flex;flex-direction:column;gap:2px;}' +
      '.monomag-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:4px 8px;margin:0 -8px;border-radius:8px;font-variant-numeric:tabular-nums;}' +
      '.monomag-row.is-now{background:var(--accent-dim,#f4e6c3);font-weight:800;}' +
      '.monomag-row-k{display:inline-flex;align-items:center;gap:5px;min-width:0;}' +
      '.monomag-row-v{flex:0 0 auto;text-align:right;font-weight:700;}' +
      '.monomag-foot{padding-top:8px;border-top:1px dashed var(--ge-line,rgba(28,27,25,.16));display:flex;flex-direction:column;gap:2px;}' +
      '.monomag-own{display:inline-flex;align-items:center;gap:6px;min-width:0;}' +
      '.monomag-own i{flex:none;width:11px;height:11px;border-radius:50%;}' +
      '.monomag-own b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px;}' +
      '.monomag-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:800;' +
        'background:var(--accent-dim,#f4e6c3);color:var(--ge-ink,#1c1b19);}' +
      '.monomag-badge.is-warn{background:rgba(192,57,43,.14);color:var(--ge-red,#c0392b);}' +
      '.monomag-desc{font-size:14px;line-height:1.5;color:var(--ge-ink-soft,#5d5850);padding:2px 0;}' +
      '.monomag-hint{font-size:12px;color:var(--ge-ink-soft,#5d5850);text-align:center;padding-top:4px;opacity:.85;}' +
      '@media (orientation:landscape) and (max-height:540px){' +
        '.monomag-card{width:min(520px,calc(100vw - 24px));max-height:calc(100vh - 16px);max-height:calc(100dvh - 16px);}' +
        '.monomag-head{padding:9px 14px;}' +
        '.monomag-name{font-size:18px;}' +
        '.monomag-body{padding:8px 14px 10px;font-size:13px;gap:6px;}' +
        '.monomag-body.has-rent{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:8px 16px;align-items:start;}' +
        '.monomag-body.has-rent .monomag-foot{padding-top:0;border-top:0;border-left:1px dashed var(--ge-line,rgba(28,27,25,.16));padding-left:14px;}' +
        '.monomag-body.has-rent .monomag-hint{grid-column:1 / -1;padding-top:2px;}' +
        '.monomag-row{padding:2px 6px;margin:0 -6px;}' +
      '}' +
      ':root[data-theme="dark"] .monomag-backdrop{background:rgba(0,0,0,.58);}' +
      ':root[data-theme="dark"] .monomag-card{background:var(--surface,#1b1e24);color:var(--text,#f1f1f3);' +
        'border-color:var(--border,rgba(255,255,255,.12));box-shadow:var(--shadow-lg,0 8px 32px rgba(0,0,0,.45));}' +
      ':root[data-theme="dark"] .monomag-section-title,:root[data-theme="dark"] .monomag-desc,' +
        ':root[data-theme="dark"] .monomag-hint{color:var(--text-muted,#9da2ac);}' +
      ':root[data-theme="dark"] .monomag-foot{border-top-color:var(--border,rgba(255,255,255,.14));}' +
      ':root[data-theme="dark"] .monomag-body.has-rent .monomag-foot{border-left-color:var(--border,rgba(255,255,255,.14));}' +
      ':root[data-theme="dark"] .monomag-row.is-now{background:var(--accent-dim,#2e2819);color:var(--text,#f1f1f3);}' +
      ':root[data-theme="dark"] .monomag-badge{background:var(--accent-dim,#2e2819);color:var(--text,#f1f1f3);}' +
      ':root[data-theme="dark"] .monomag-badge.is-warn{background:rgba(212,105,90,.24);color:#ff9e92;}' +
      '@media (prefers-reduced-motion:reduce){.monomag-card,.monomag-close{transition:none;animation:none;}}'
    );
  }

  function magnifySpaceName(sp) {
    var nm = spName(sp);
    if (nm) return nm;
    var map = {
      go: _t('mp_go'), jail_visit: _t('mp_jail_visit'), free_parking: _t('mp_free_parking'),
      go_to_jail: _t('mp_go_to_jail'), chance: _t('mp_chance')
    };
    return map[sp.type] || '';
  }

  function magnifyInfo(st, idx) {
    var board = st && st.board || [];
    var sp = board[idx];
    if (!sp) return null;
    var props = st.properties || {};
    var own = props[idx] || null;
    var deedPart = deedInfo(st, idx);
    var isProp = sp.type === 'property';
    var isBuyable = !!deedPart;
    var group = isProp && typeof sp.group === 'number' ? sp.group : -1;
    var groupSize = 0, groupHeld = 0;
    if (isProp || sp.type === 'railroad' || sp.type === 'utility') {
      for (var i = 0; i < board.length; i++) {
        var b = board[i];
        if (!b || b.type !== sp.type || (isProp && b.group !== sp.group)) continue;
        groupSize++;
        if (own && props[i] && props[i].owner === own.owner) groupHeld++;
      }
    }
    var groupLabel = '';
    if (isProp && group >= 0) {
      groupLabel = _t('mp_mag_group_' + group);
      groupLabel += own ? ' · ' + _tf('mp_mag_held_fmt', groupHeld, groupSize) : ' (' + groupSize + ')';
    } else if (sp.type === 'railroad') {
      groupLabel = _t('mp_mag_type_railroad');
      groupLabel += own ? ' · ' + _tf('mp_mag_held_fmt', groupHeld, groupSize) : ' (' + groupSize + ')';
    } else if (sp.type === 'utility') {
      groupLabel = _t('mp_mag_type_utility');
    } else if (sp.type === 'chance') {
      groupLabel = _t('mp_mag_type_chance');
    } else if (sp.type === 'tax') {
      groupLabel = _t('mp_mag_type_tax');
    } else {
      groupLabel = _t('mp_mag_type_corner');
    }
    var descMap = {
      go: _t('mp_mag_desc_go'), chance: _t('mp_mag_desc_chance'), tax: _t('mp_mag_desc_tax'),
      jail_visit: _t('mp_mag_desc_jail_visit'), free_parking: _t('mp_mag_desc_free_parking'),
      go_to_jail: _t('mp_mag_desc_go_to_jail')
    };
    return {
      idx: idx,
      type: sp.type,
      name: magnifySpaceName(sp),
      color: sp.color || '',
      headBg: sp.color || MAG_HEAD_BG[sp.type] || '#6b5537',
      group: group,
      groupSize: groupSize,
      groupHeld: groupHeld,
      groupLabel: groupLabel,
      price: sp.price || 0,
      taxAmount: sp.amount || 0,
      isBuyable: isBuyable,
      rows: deedPart ? deedPart.rows : [],
      now: deedPart ? deedPart.now : -1,
      buildCost: deedPart ? deedPart.build : 0,
      owner: own ? own.owner : -1,
      houses: own ? (own.houses || 0) : 0,
      mortgaged: own && typeof own.mortgaged === 'boolean' ? own.mortgaged : null,
      desc: isBuyable ? '' : (descMap[sp.type] || '')
    };
  }
  window._monoMagnifyInfo = magnifyInfo;

  function cancelHold() {
    if (mag.holdTimer) { clearTimeout(mag.holdTimer); mag.holdTimer = null; }
  }
  function clearSuppressClick() {
    if (mag.suppressTimer) { clearTimeout(mag.suppressTimer); mag.suppressTimer = null; }
    mag.suppressClick = false;
  }
  function scheduleSuppressClear() {
    if (mag.suppressTimer) clearTimeout(mag.suppressTimer);
    mag.suppressTimer = setTimeout(function () {
      mag.suppressTimer = null;
      mag.suppressClick = false;
    }, 400);
  }

  function closeMagnify() {
    cancelHold();
    if (mag.el) mag.el.remove();
    mag.el = null; mag.idx = -1; mag.mode = ''; mag.html = '';
  }

  function cleanupMagnify() {
    closeMagnify();
    clearSuppressClick();
    mag.pointerId = null;
    if (mag.onWinRelease && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pointerup', mag.onWinRelease);
      window.removeEventListener('pointercancel', mag.onWinRelease);
    }
    if (mag.onKeyDown && typeof window.removeEventListener === 'function') {
      window.removeEventListener('keydown', mag.onKeyDown);
    }
    mag.onWinRelease = null;
    mag.onKeyDown = null;
  }

  function showMagnify(idx, mode) {
    var info = latestState && magnifyInfo(latestState, idx);
    if (!info) { closeMagnify(); return; }
    ensureMagnifyStyles();
    var fresh = !mag.el || mag.idx !== idx || mag.mode !== mode;
    var sp = (latestState.board || [])[idx] || {};
    var headColor = priceTextColor(info.headBg);
    var lightHead = headColor === '#2d2114';
    var cornerIcon = { go: 'go', jail_visit: 'jail', free_parking: 'parking', go_to_jail: 'policecar' }[info.type] || '';
    var ico = typeIcon(sp) || cornerIcon;
    var row = function (k, v, now) {
      return '<div class="monomag-row' + (now ? ' is-now' : '') + '"><span class="monomag-row-k">' + k + '</span><span class="monomag-row-v">' + v + '</span></div>';
    };
    var hasRent = info.rows.length > 0 || info.type === 'utility';
    var rentHtml = '';
    if (hasRent) {
      rentHtml = '<div class="monomag-rent"><div class="monomag-section-title">' + escHtml(_t('mp_mag_rent_title')) + '</div><div class="monomag-rows">' +
        info.rows.map(function (r, i) { return row((r.icon ? gi(r.icon) + ' ' : '') + escHtml(r.k), '$' + r.v, i === info.now); }).join('') +
        (info.type === 'utility' ? '<div class="monomag-row">' + escHtml(_t('mp_deed_utility')) + '</div>' : '') +
        '</div></div>';
    }
    var footLines = [];
    if (info.type === 'tax' && info.taxAmount > 0) footLines.push(row(escHtml(_t('mp_mag_tax_amount')), '$' + info.taxAmount));
    if (info.price > 0) footLines.push(row(escHtml(_t('mp_deed_price')), '$' + info.price));
    if (info.buildCost > 0) footLines.push(row(escHtml(_t('mp_deed_build')), '$' + info.buildCost));
    if (info.isBuyable) {
      footLines.push(row(
        escHtml(_t('mp_deed_owner')),
        info.owner < 0
          ? escHtml(_t('mp_deed_none'))
          : '<span class="monomag-own"><i style="background:' + PLAYER_COLORS[info.owner % PLAYER_COLORS.length] + '"></i><b>' + escHtml(nameOf(info.owner)) + '</b></span>'
      ));
      if (info.type === 'property' && info.owner >= 0) {
        var bldg = info.houses >= 5 ? _t('mp_mag_hotel') : (info.houses > 0 ? _tf('mp_mag_house_n', info.houses) : _t('mp_mag_house_none'));
        footLines.push(row(escHtml(_t('mp_mag_houses')), escHtml(bldg)));
      }
      if (info.mortgaged !== null) {
        footLines.push(row(
          escHtml(_t('mp_mag_mortgage')),
          '<span class="monomag-badge' + (info.mortgaged ? ' is-warn' : '') + '">' + escHtml(_t(info.mortgaged ? 'mp_mag_mortgaged' : 'mp_mag_unmortgaged')) + '</span>'
        ));
      }
    }
    var closeBtn = mode === 'context'
      ? '<button type="button" class="monomag-close" aria-label="' + escHtml(_t('mp_mag_close')) + '">×</button>'
      : '';
    var hintTxt = mode === 'hold' ? _t('mp_mag_release_hint') : _t('mp_mag_tap_hint');
    var html = '<div class="monomag-card" role="dialog" aria-label="' + escHtml(info.name || _t('mp_mag_aria_card')) + '">' +
      '<div class="monomag-head' + (lightHead ? ' is-light' : '') + '" style="background:' + info.headBg + ';color:' + headColor + '">' +
        '<div class="monomag-head-text">' +
          '<div class="monomag-name">' + (ico ? gi(ico) + ' ' : '') + escHtml(info.name) + '</div>' +
          '<div class="monomag-sub">' + escHtml(info.groupLabel) + '</div>' +
        '</div>' + closeBtn +
      '</div>' +
      '<div class="monomag-body' + (hasRent ? ' has-rent' : '') + '">' +
        rentHtml +
        (info.desc ? '<div class="monomag-desc">' + escHtml(info.desc) + '</div>' : '') +
        (footLines.length ? '<div class="monomag-foot">' + footLines.join('') + '</div>' : '') +
        '<div class="monomag-hint">' + escHtml(hintTxt) + '</div>' +
      '</div>' +
    '</div>';
    if (!mag.el) {
      mag.el = document.createElement('div');
      mag.el.className = 'monomag-backdrop';
      mag.el.addEventListener('click', function (e) {
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        var t = e.target;
        var hitClose = t && (t.className && /\bmonomag-close\b/.test(t.className) || (t.closest && t.closest('.monomag-close')));
        if (!t || t === mag.el || hitClose) closeMagnify();
      });
      var host = (document && document.body) ? document.body : stageEl;
      if (host) host.appendChild(mag.el);
    }
    mag.idx = idx;
    mag.mode = mode;
    if (mag.html !== html || fresh) {
      mag.el.innerHTML = html;
      mag.html = html;
    }
    if (fresh && !isReduced()) {
      var cardEl = mag.el.firstElementChild;
      if (cardEl && typeof cardEl.animate === 'function') {
        cardEl.animate(
          [{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'scale(1)' }],
          { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
        );
      }
    }
  }

  function bindMagnify() {
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.ctrlKey) return; // Mac ctrl-click is a right-click
      var pid = e.pointerId !== undefined ? e.pointerId : 'default';
      if (mag.pointerId !== null && mag.pointerId !== pid) {
        cancelHold();
        return;
      }
      clearSuppressClick();
      clearTimeout(deed.hoverTimer);
      var i = cellAt(e);
      if (i < 0) return;
      mag.pointerId = pid;
      mag.startX = e.clientX || 0;
      mag.startY = e.clientY || 0;
      cancelHold();
      mag.holdTimer = setTimeout(function () {
        mag.holdTimer = null;
        mag.suppressClick = true;
        if (deed.byHover) closeDeed();
        showMagnify(i, 'hold');
      }, MAG_HOLD_MS);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!mag.holdTimer) return;
      var pid = e.pointerId !== undefined ? e.pointerId : 'default';
      if (pid !== mag.pointerId) return;
      var dx = (e.clientX || 0) - mag.startX;
      var dy = (e.clientY || 0) - mag.startY;
      if (dx * dx + dy * dy > MAG_MOVE_PX * MAG_MOVE_PX) {
        cancelHold();
      }
    });
    canvas.addEventListener('pointerleave', function (e) {
      if (e && e.pointerType === 'mouse' && mag.holdTimer) cancelHold();
    });
    canvas.addEventListener('contextmenu', function (e) {
      var i = cellAt(e);
      if (i < 0) return;
      if (typeof e.preventDefault === 'function') e.preventDefault();
      // Android fires this for a long press at 400ms, before our timer: still "release to close"
      var pressing = !!mag.holdTimer;
      cancelHold();
      if (mag.el && mag.mode === 'hold') return;
      if (mag.suppressClick) return;
      clearTimeout(deed.hoverTimer);
      if (pressing) {
        mag.suppressClick = true;
        if (deed.byHover) closeDeed();
      }
      showMagnify(i, pressing ? 'hold' : 'context');
    });
    mag.onWinRelease = function (e) {
      var pid = e && e.pointerId !== undefined ? e.pointerId : null;
      var matches = pid === null || mag.pointerId === null || mag.pointerId === 'default' || mag.pointerId === pid;
      if (matches && mag.holdTimer) cancelHold();
      if (mag.el && mag.mode === 'hold') {
        closeMagnify();
        scheduleSuppressClear();
      }
      if (matches) mag.pointerId = null;
    };
    mag.onKeyDown = function (e) {
      if (e && e.key === 'Escape' && mag.el) closeMagnify();
    };
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('pointerup', mag.onWinRelease);
      window.addEventListener('pointercancel', mag.onWinRelease);
      window.addEventListener('keydown', mag.onKeyDown);
    }
  }

  // ---------- 渲染入口 ----------
  function result(state, r) {
    if (state.endReason === 'rounds') return { sub: r.t('mono_rounds_end') };
  }

  window.gameRenderers.set('monopoly', {
    result: result,
    init: function (container) {
      // The board must not move when an offer or buttons appear below it
      if (window.injectStylesOnce) window.injectStylesOnce('mono-layout-styles', '.board-wrap:has(#mono-panel) { align-items: flex-start; }');
      if (window.injectStylesOnce) window.injectStylesOnce('mono-dark-styles', ':root[data-theme="dark"] .mono-cash{color:var(--text) !important}:root[data-theme="dark"] .mono-legend-chip{color:var(--text)}');
      container.innerHTML = '';
      latestState = displayState = prevSnap = null; eventLog = [];
      stopAnim(); anim.queue = []; anim.floats = [];
      clearIdle();
      _cont = container;
      wasConnected = !!(container && container.isConnected);
      var wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;padding:6px;';
      container.appendChild(wrap);
      wrapEl = wrap;
      stageEl = document.createElement('div');
      stageEl.style.cssText = 'position:relative;display:inline-block;line-height:0;flex-shrink:0;';
      wrap.appendChild(stageEl);
      sideEl = document.createElement('div');
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'border-radius:10px;box-shadow:0 4px 20px rgba(90,74,50,.18);display:block;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;';
      if (canvas.setAttribute) {
        var _mnInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('monopoly') : null;
        var _mnLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
        var _mnCat = window.__LANG && window.__LANG[_mnLang] && window.__LANG[_mnLang].catalog && window.__LANG[_mnLang].catalog.monopoly;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (_mnInfo && _mnInfo.name) || (_mnCat && _mnCat.name) || (_mnLang === 'en' ? 'Monopoly' : '大富翁'));
      }
      stageEl.appendChild(canvas);
      cardLayerEl = document.createElement('div');
      cardLayerEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;border-radius:10px;';
      stageEl.appendChild(cardLayerEl);
      wrap.appendChild(sideEl);
      ctx = canvas.getContext('2d');
      var panel = document.createElement('div');
      panel.id = 'mono-panel';
      panel.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px;justify-content:center;';
      sideEl.appendChild(panel);
      var legend = document.createElement('div');
      legend.id = 'mono-legend';
      sideEl.appendChild(legend);
      computeSize();
      closeDeed();
      cleanupMagnify();
      bindDeeds();
      bindMagnify();
      if (window._monoResize) window.removeEventListener('resize', window._monoResize);
      window._monoResize = function () { computeSize(); if (displayState) drawFrame(displayState); };
      window.addEventListener('resize', window._monoResize);
    },

    render: function (st, container, pi, winner) {
      playerIndex = pi;
      winnerIdx = (winner === null || winner === undefined) ? null : winner;
      if (!st || !st.positions) return;
      if (container && container.isConnected) wasConnected = true;

      var firstOrNewGame = !displayState || !prevSnap;
      var isReset = prevSnap && (
        (st.rollCount != null && prevSnap.rollCount != null && st.rollCount < prevSnap.rollCount) ||
        (st.round != null && prevSnap.round != null && st.round < prevSnap.round)
      );
      latestState = st;
      if (deed.el) showDeed(deed.idx, deed.byHover); // owner or houses may have changed
      if (mag.el) showMagnify(mag.idx, mag.mode); // keep enlarged card alive and up to date on broadcasts

      if (firstOrNewGame || isReset) {
        stopAnim();
        anim.queue = [];
        displayState = cloneForDisplay(st);
        prevSnap = snapOf(st);
        if (firstOrNewGame) eventLog = [];
        drawFrame(displayState);
        buildPanel(displayState);
        buildLegend(st);
        updateStatus(st, winner);
        return;
      }

      var evs = buildEvents(st);
      prevSnap = snapOf(st);

      if (evs.length > 0) {
        // 队列过长则快进
        if (anim.queue.length > 8) {
          anim.queue = []; stopAnim();
          displayState = cloneForDisplay(st);
          drawFrame(displayState); buildPanel(displayState);
          scheduleIdleFlush();
        } else {
          // 把当前 displayState 作为动画起点（其 positions 仍是动画前的旧值）
          clearIdleTimer();
          for (var i = 0; i < evs.length; i++) anim.queue.push(evs[i]);
          startAnim();
          buildPanel(displayState); // 动画中禁用按钮（startAnim 之后 anim.running 才为真）
        }
      } else if (isAnimBusy()) {
        // An animation is still running and this broadcast brought no new events (e.g. timer or
        // other non-animated update): keep latestState, never overwrite displayState or the token
        // jumps to its destination while queued dice/walk animations play again.
        buildPanel(displayState);
      } else {
        displayState = cloneForDisplay(st);
        drawFrame(displayState);
        buildPanel(displayState);
      }
      buildLegend(st);
      updateStatus(st, winner);
    },

    whenIdle: function (cb) {
      if (typeof cb !== 'function') return;
      if (!isAnimBusy() && !idleTimer) {
        cb();
        return;
      }
      idleWaiters.push(cb);
    }
  });

  function updateStatus(st, winner) {
    var statusEl = document.getElementById('status');
    if (!statusEl) return;
    if (winner !== null && winner !== undefined) {
      statusEl.textContent = winner === playerIndex ? _t('mp_you_win') : nameOf(winner) + _t('mp_wins');
    } else {
      statusEl.textContent = '';
    }
  }
})();
