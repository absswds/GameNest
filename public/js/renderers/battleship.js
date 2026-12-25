// Battleship renderer — responsive dual/single 10×10 grids, placing + shooting phases
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  function isDark() { return !!document.documentElement && document.documentElement.getAttribute('data-theme') === 'dark'; }
  var ROWS = 10, COLS = 10;
  var SHIP_SIZES = [5, 4, 3, 3, 2];
  var SHIP_ORDER = ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer'];
  var SHIP_LABELS = { carrier: '航母', battleship: '战列', cruiser: '巡洋', submarine: '潜艇', destroyer: '驱逐' };
  var SHIP_LABELS_EN = { carrier: 'Carrier', battleship: 'Battleship', cruiser: 'Cruiser', submarine: 'Submarine', destroyer: 'Destroyer' };
  var SHOT_ANIM_MS = 620;
  var SHOT_REDUCED_MS = 220;
  var SHOT_LANDS = 0.34;   // part of a shot's animation after which its marker is on the board
  // Time between two shots of one skill. games/battleship.js botDelayMs waits for the longest of them.
  var VOLLEY_STEP_MS = { air: 380, bomb: 320, torpedo: 200 };
  var TRAY_TURN_MS = 180;

  var canvas, ctx, W, H;
  var cs;
  var margin = 32;
  var boardGap = 40;

  var placeOrientation = 'h';
  var placePreview = null;
  var viewMode = 'both'; // 'single' (phone) | 'both'
  var prevMyBoard = null;
  var prevShotKey = null, hasRenderedShot = false;
  var prevSkillKey = null, prevSonarKey = null, prevScoutKey = null, hasRenderedSkills = false;
  var lastMyBoardShot = null;
  var seaCache = {};

  var CAPTAINS = ['air', 'torpedo', 'scout', 'shield'];
  var CAPTAIN_ICONS = { air: '✈', torpedo: '🚀', scout: '🔭', shield: '🛡' };
  var SKILL_COSTS = { sonar: 2, bomb: 4, air: 6, torpedo: 6, scout: 6, shield: 6 };
  var MAX_ENERGY = 8;
  var armedSkill = null; // null | 'sonar' | 'bomb' | 'torpedo' | 'shield'
  var skillHoverCell = null;
  var skillPanel = null;
  var lastPanelSig = '';

  var animState = {
    running: false,
    rafId: null,
    type: 'none',
    startTime: 0,
    shotR: -1, shotC: -1,
    shotResult: null,
    shotProgress: 0,
    shotBoard: 'enemy',
    reduced: false,
  };
  // Shots that land one after another, first entry playing: {board, shots: [{r, c, result}], step, landed, say, sayAt}
  var volleys = [];
  var idleWaiters = [];

  function getLang() {
    return (window.__ACTIVE_LANG === 'en') ? 'en' : 'zh';
  }

  function isSeat(pi) {
    return pi === 0 || pi === 1;
  }

  function seatName(idx) {
    if (window.getPlayerName) return window.getPlayerName(idx);
    var p = (window.gamePlayers || []).find(function (x) { return x && x.index === idx; });
    return (p && p.name) || (window._pick('玩家 ', 'Player ') + (idx + 1));
  }

  function shipLabel(type) {
    return SHIP_LABELS[type] ? window._pick(SHIP_LABELS[type], SHIP_LABELS_EN[type]) : type;
  }

  function tKey(k, fallback) {
    if (typeof window._t === 'function') {
      var v = window._t(k);
      if (v !== k) return v;
    }
    return fallback !== undefined ? fallback : k;
  }

  function escHtml(s) {
    if (window.escapeHtml) return window.escapeHtml(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function coordLabel(r, c) {
    return String.fromCharCode(65 + c) + (r + 1);
  }

  function captainName(id) {
    return id ? tKey('bs_captain_' + id, id) : '—';
  }

  function skillName(skill) {
    if (skill === 'sonar') return tKey('bs_skill_sonar', 'Sonar');
    if (skill === 'bomb') return tKey('bs_skill_bomb', 'Bomb');
    if (CAPTAINS.indexOf(skill) >= 0) return captainName(skill);
    return skill;
  }

  var BSS_CSS = [
    '.bss-panel{width:100%;max-width:900px;margin:8px auto 0;padding:10px 12px;box-sizing:border-box;',
    '  background:var(--surface,#fff);border:1px solid var(--border,#e2e4e8);border-radius:14px;',
    '  color:var(--text,#1c1b19);font-size:13px;display:flex;flex-direction:column;gap:8px;}',
    '.bss-panel[hidden]{display:none;}',
    '@media (max-width:420px){.bss-hud .bss-pips{display:none;}}', // the number beside them says the same; both captains fit one line
    '.bss-title{font-weight:700;font-size:13px;color:var(--text,#1c1b19);text-align:center;}',
    '.bss-cap-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}',
    '.bss-cap-card{display:flex;align-items:center;gap:8px;min-height:48px;padding:8px 10px;border-radius:12px;',
    '  border:1.5px solid var(--border,#d8dce0);background:var(--bg,#f6f7f9);color:var(--text,#1c1b19);',
    '  cursor:pointer;text-align:left;min-width:0;-webkit-tap-highlight-color:transparent;}',
    '.bss-cap-card.is-picked{border-color:var(--accent,#c8a45c);background:var(--ge-accent-soft,rgba(200,164,92,0.14));}',
    '.bss-cap-icon{font-size:20px;line-height:1;flex-shrink:0;}',
    '.bss-cap-copy{display:flex;flex-direction:column;gap:2px;min-width:0;}',
    '.bss-cap-name{font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.bss-cap-desc{font-size:11px;color:var(--text-muted,#6a737d);line-height:1.25;}',
    '.bss-hud{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
    '.bss-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;',
    '  background:var(--bg,#f2f4f7);border:1px solid var(--border,#d8dce0);font-size:12px;font-weight:600;min-width:0;}',
    '.bss-badge.is-me{border-color:var(--accent,#c8a45c);}',
    '.bss-pips{display:inline-flex;gap:2px;align-items:center;}',
    '.bss-pip{width:7px;height:10px;border-radius:2px;background:var(--border,#cfd4da);}',
    '.bss-pip.is-on{background:var(--accent,#c8a45c);}',
    '.bss-skills{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;}',
    '.bss-btn{min-height:44px;padding:6px 8px;border-radius:10px;border:1.5px solid var(--border,#d8dce0);',
    '  background:var(--bg,#f6f7f9);color:var(--text,#1c1b19);font-size:12px;font-weight:700;',
    '  cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;',
    '  min-width:0;-webkit-tap-highlight-color:transparent;}',
    '.bss-btn small{font-size:10px;font-weight:600;color:var(--text-muted,#6a737d);}',
    '.bss-btn.is-active{border-color:var(--accent,#c8a45c);background:var(--accent,#c8a45c);color:#fff;}',
    '.bss-btn.is-active small{color:rgba(255,255,255,0.9);}',
    '.bss-btn:disabled{opacity:0.42;cursor:default;}',
    '.bss-hint{font-size:12px;color:var(--text-muted,#5d6770);text-align:center;display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;}',
    '.bss-cancel{min-height:40px;padding:0 12px;border-radius:8px;border:1px solid var(--border,#d8dce0);',
    '  background:transparent;color:var(--text,#1c1b19);font-size:12px;font-weight:600;cursor:pointer;}',
    '.bss-ships{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;}',
    '.bss-ship-btn{min-height:40px;padding:4px 10px;border-radius:8px;border:1px solid var(--border,#d8dce0);',
    '  background:var(--bg,#f6f7f9);color:var(--text,#1c1b19);font-size:12px;font-weight:600;cursor:pointer;}',
    '.bss-ship-btn.is-shielded{border-color:#29b6f6;background:rgba(41,182,246,0.16);}',
    '.bss-ship-btn:disabled{opacity:0.4;cursor:default;}',
    '@media (hover: hover){',
    '  .bss-cap-card:not(:disabled):hover,.bss-btn:not(:disabled):hover,.bss-ship-btn:not(:disabled):hover,.bss-cancel:hover{border-color:var(--accent,#c8a45c);}',
    '}',
    '@media (min-width:680px){.bss-cap-grid{grid-template-columns:repeat(4,minmax(0,1fr));}}',
    '@media (orientation:landscape) and (max-height:540px){',
    '  .bss-panel{padding:6px 8px;gap:4px;margin-top:4px;}',
    '  .bss-cap-card{min-height:40px;padding:4px 8px;}',
    '  .bss-btn{min-height:40px;padding:4px 6px;}',
    '  .bss-cap-card{padding:4px 6px;gap:4px;min-height:44px;}',
    '  .bss-cap-desc{font-size:9.5px;line-height:1.25;}',
    '  .bss-title:not(:only-child){display:none;}', // the cards name themselves; a sideways phone needs the height
    '}',
    ':root[data-theme="dark"] .bss-panel{background:var(--ge-surface,var(--surface,#181a1f));border-color:var(--ge-border,var(--border,rgba(255,255,255,0.12)));color:var(--ge-text,var(--text,#f1f1f3));}',
    ':root[data-theme="dark"] .bss-cap-card,:root[data-theme="dark"] .bss-btn,:root[data-theme="dark"] .bss-badge,:root[data-theme="dark"] .bss-ship-btn{background:rgba(255,255,255,0.06);border-color:var(--ge-border,var(--border,rgba(255,255,255,0.14)));color:var(--ge-text,var(--text,#f1f1f3));}',
    ':root[data-theme="dark"] .bss-btn.is-active{background:var(--accent,#c8a45c);color:#fff;border-color:var(--accent,#c8a45c);}',
    ':root[data-theme="dark"] .bss-cap-card.is-picked{background:rgba(200,164,92,0.22);border-color:var(--accent,#c8a45c);}',
    ':root[data-theme="dark"] .bss-cancel{color:var(--ge-text,var(--text,#f1f1f3));border-color:var(--ge-border,var(--border,rgba(255,255,255,0.18)));}',
    '@media (prefers-reduced-motion: no-preference){',
    '  .bss-btn,.bss-cap-card{transition:border-color 140ms ease,background-color 140ms ease;}',
    '}',
  ].join('\n');

  function ensureSkillStyles() {
    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce('bss-styles', BSS_CSS);
      return;
    }
    if (typeof document === 'undefined' || !document.head || !document.getElementById) return;
    if (document.getElementById('bss-styles')) return;
    var st = document.createElement('style');
    st.id = 'bss-styles';
    st.textContent = BSS_CSS;
    document.head.appendChild(st);
  }

  function ensureSkillPanel(container) {
    if (skillPanel) return skillPanel;
    if (typeof document === 'undefined' || !document.createElement || !container || !container.appendChild) return null;
    ensureSkillStyles();
    var el = document.createElement('div');
    if (!el) return null;
    el.className = 'bss-panel';
    el.hidden = true;
    el.addEventListener('click', function (e) {
      var target = e && e.target;
      while (target && target !== el && !(target.getAttribute && target.getAttribute('data-bss-act'))) {
        target = target.parentNode;
      }
      if (!target || !target.getAttribute) return;
      var act = target.getAttribute('data-bss-act');
      var val = target.getAttribute('data-bss-val');
      if (!act) return;
      var state = window._bsState;
      var pi = window._bsPI;
      if (!state || !isSeat(pi)) return;

      if (act === 'captain') {
        if (state.phase === 'placing' && CAPTAINS.indexOf(val) >= 0) {
          window.makeGameMove({ type: 'captain', captain: val });
        }
      } else if (act === 'skill') {
        if (state.phase !== 'shooting' || state.currentPlayer !== pi) return;
        if (val === 'shot' || val === 'cancel') {
          armedSkill = null;
          skillHoverCell = null;
          lastPanelSig = '';
          renderSkillPanel(state, container, pi);
          drawFrame(null);
          return;
        }
        var myEnergy = (state.energy && state.energy[pi]) || 0;
        var myCap = state.myCaptain || (state.captains && state.captains[pi]) || null;
        if (val === 'ult') val = myCap;
        if (!SKILL_COSTS[val] || myEnergy < SKILL_COSTS[val]) return;
        // Immediate cast ultimates (no target needed)
        if (val === 'air' || val === 'scout') {
          armedSkill = null;
          skillHoverCell = null;
          window.makeGameMove({ type: 'skill', skill: val });
          lastPanelSig = '';
          renderSkillPanel(state, container, pi);
          drawFrame(null);
          return;
        }
        armedSkill = (armedSkill === val) ? null : val;
        skillHoverCell = null;
        lastPanelSig = '';
        renderSkillPanel(state, container, pi);
        drawFrame(null);
      } else if (act === 'shieldShip') {
        if (state.phase !== 'shooting' || state.currentPlayer !== pi) return;
        var sid = parseInt(val, 10);
        if (isNaN(sid)) return;
        armedSkill = null;
        skillHoverCell = null;
        window.makeGameMove({ type: 'skill', skill: 'shield', shipId: sid });
        lastPanelSig = '';
        renderSkillPanel(state, container, pi);
        drawFrame(null);
      }
    });
    container.appendChild(el);
    skillPanel = el;
    return el;
  }

  function renderPips(n) {
    var html = '<span class="bss-pips" aria-hidden="true">';
    for (var i = 0; i < MAX_ENERGY; i++) {
      html += '<span class="bss-pip' + (i < n ? ' is-on' : '') + '"></span>';
    }
    return html + '</span>';
  }

  function renderSkillPanel(state, container, pi) {
    if (!state || !state.bsSkills) {
      if (skillPanel) { skillPanel.hidden = true; lastPanelSig = ''; }
      return;
    }
    var panel = ensureSkillPanel(container);
    if (!panel || typeof panel.innerHTML === 'undefined' && !('innerHTML' in panel)) return;
    if (state.phase === 'over') {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;

    var seated = isSeat(pi);
    var myCap = seated ? (state.myCaptain || (state.captains && state.captains[pi]) || null) : null;
    var oppCap = seated ? ((state.captains && state.captains[1 - pi]) || null) : null;
    var myEnergy = seated && state.energy ? (state.energy[pi] || 0) : 0;
    var oppEnergy = seated && state.energy ? (state.energy[1 - pi] || 0) : 0;
    var isMyTurn = seated && state.phase === 'shooting' && state.currentPlayer === pi;
    var myShips = (state.myShips || []);
    var myShield = state.myShield == null ? null : state.myShield;
    var sig = JSON.stringify([
      state.phase, state.currentPlayer, pi, myCap, oppCap, myEnergy, oppEnergy, armedSkill, myShield,
      state.captains, state.energy,
      myShips.map(function (sh) { return sh.type + ':' + sh.cells.filter(function (c) { return c.hit; }).length + '/' + sh.cells.length; }),
    ]);
    if (sig === lastPanelSig) return;
    lastPanelSig = sig;

    if (state.phase === 'placing') {
      if (!seated) {
        panel.innerHTML = '<div class="bss-title">' + escHtml(tKey('bs_opt_skills', 'Captain skills')) + '</div>';
        return;
      }
      var capHtml = '<div class="bss-title">' + escHtml(tKey('bs_pick_captain', 'Pick your captain')) + '</div><div class="bss-cap-grid">';
      for (var i = 0; i < CAPTAINS.length; i++) {
        var cid = CAPTAINS[i];
        var picked = myCap === cid;
        capHtml += '<button type="button" class="bss-cap-card' + (picked ? ' is-picked' : '') + '" data-bss-act="captain" data-bss-val="' + cid + '">' +
          '<span class="bss-cap-icon" aria-hidden="true">' + CAPTAIN_ICONS[cid] + '</span>' +
          '<span class="bss-cap-copy">' +
            '<span class="bss-cap-name">' + escHtml(captainName(cid)) + (picked ? ' ✓' : '') + '</span>' +
            '<span class="bss-cap-desc">' + escHtml(tKey('bs_captain_' + cid + '_desc', '')) + '</span>' +
          '</span></button>';
      }
      capHtml += '</div>';
      panel.innerHTML = capHtml;
      return;
    }

    // Shooting phase HUD
    var hud = '<div class="bss-hud">';
    if (seated) {
      hud += '<span class="bss-badge is-me">' +
        (myCap ? (CAPTAIN_ICONS[myCap] + ' ' + escHtml(captainName(myCap))) : '—') +
        ' ' + renderPips(myEnergy) + ' <span>⚡' + myEnergy + '/' + MAX_ENERGY + '</span></span>';
      hud += '<span class="bss-badge">' +
        (oppCap ? (CAPTAIN_ICONS[oppCap] + ' ' + escHtml(captainName(oppCap))) : '—') +
        ' <span>⚡' + oppEnergy + '/' + MAX_ENERGY + '</span></span>';
    } else {
      var c0 = state.captains && state.captains[0];
      var c1 = state.captains && state.captains[1];
      hud += '<span class="bss-badge">' + escHtml(seatName(0)) + ': ' + (c0 ? escHtml(captainName(c0)) : '—') + ' ⚡' + ((state.energy && state.energy[0]) || 0) + '</span>';
      hud += '<span class="bss-badge">' + escHtml(seatName(1)) + ': ' + (c1 ? escHtml(captainName(c1)) : '—') + ' ⚡' + ((state.energy && state.energy[1]) || 0) + '</span>';
    }
    hud += '</div>';

    if (!seated) {
      panel.innerHTML = hud;
      return;
    }

    var ultCost = 6;
    var ultLabel = myCap ? (CAPTAIN_ICONS[myCap] + ' ' + escHtml(captainName(myCap))) : escHtml(tKey('bs_skill_ult', 'Ult'));
    var btns = '<div class="bss-skills">' +
      '<button type="button" class="bss-btn' + (armedSkill === null ? ' is-active' : '') + '" data-bss-act="skill" data-bss-val="shot"' + (isMyTurn ? '' : ' disabled') + '>' +
        '<span>' + escHtml(tKey('bs_skill_shot', 'Shot')) + '</span><small>0⚡</small></button>' +
      '<button type="button" class="bss-btn' + (armedSkill === 'sonar' ? ' is-active' : '') + '" data-bss-act="skill" data-bss-val="sonar"' + (isMyTurn && myEnergy >= 2 ? '' : ' disabled') + '>' +
        '<span>' + escHtml(tKey('bs_skill_sonar', 'Sonar')) + '</span><small>2⚡</small></button>' +
      '<button type="button" class="bss-btn' + (armedSkill === 'bomb' ? ' is-active' : '') + '" data-bss-act="skill" data-bss-val="bomb"' + (isMyTurn && myEnergy >= 4 ? '' : ' disabled') + '>' +
        '<span>' + escHtml(tKey('bs_skill_bomb', 'Bomb')) + '</span><small>4⚡</small></button>' +
      '<button type="button" class="bss-btn' + (myCap && armedSkill === myCap ? ' is-active' : '') + '" data-bss-act="skill" data-bss-val="ult"' + (isMyTurn && myCap && myEnergy >= ultCost ? '' : ' disabled') + '>' +
        '<span>' + ultLabel + '</span><small>6⚡</small></button>' +
    '</div>';

    var extra = '';
    if (isMyTurn && armedSkill) {
      var hintKey = 'bs_hint_' + armedSkill;
      extra += '<div class="bss-hint"><span>' + escHtml(tKey(hintKey, '')) + '</span>' +
        '<button type="button" class="bss-cancel" data-bss-act="skill" data-bss-val="cancel">' + escHtml(tKey('bs_skill_cancel', 'Cancel')) + '</button></div>';
      if (armedSkill === 'shield') {
        extra += '<div class="bss-ships">';
        for (var si = 0; si < myShips.length; si++) {
          var sh = myShips[si];
          var sunk = sh.cells && sh.cells.length > 0 && sh.cells.every(function (cl) { return cl.hit; });
          var isSh = myShield === si;
          extra += '<button type="button" class="bss-ship-btn' + (isSh ? ' is-shielded' : '') + '" data-bss-act="shieldShip" data-bss-val="' + si + '"' + (sunk || isSh ? ' disabled' : '') + '>' +
            escHtml(tKey('bs_ship_' + sh.type, shipLabel(sh.type))) + ' (' + sh.cells.length + ')' + (isSh ? ' 🛡' : '') + '</button>';
        }
        extra += '</div>';
      }
    }

    panel.innerHTML = hud + btns + extra;
  }

  // ---- Drawing helpers ----

  function rrectOn(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r);
    c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h);
    c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r);
    c.arcTo(x, y, x + r, y, r);
    c.closePath();
  }

  function rrect(x, y, w, h, r) {
    rrectOn(ctx, x, y, w, h, r);
  }

  function inferShipType(type, shipId, length) {
    if (type && SHIP_LABELS[type]) return type;
    if (shipId != null && SHIP_ORDER[shipId] && SHIP_SIZES[shipId] === length) return SHIP_ORDER[shipId];
    if (length === 5) return 'carrier';
    if (length === 4) return 'battleship';
    if (length === 2) return 'destroyer';
    return 'cruiser';
  }

  function getPlacingShipType(state, pi) {
    var idx = isSeat(pi) && state && state.placedCount ? state.placedCount[pi] : 0;
    return SHIP_ORDER[idx] || 'cruiser';
  }

  // Paint static sea background (gradient, gentle waves, optional enemy radar, fine grid) onto target 2d context
  function paintSeaBackground(c, ox, oy, cellSize, isEnemy) {
    var bw = cellSize * COLS, bh = cellSize * ROWS, pad = 4;
    c.save();
    rrectOn(c, ox - pad, oy - pad, bw + pad * 2, bh + pad * 2, 10);
    c.clip();

    var sea = c.createLinearGradient(ox, oy, ox + bw, oy + bh);
    if (isEnemy) {
      sea.addColorStop(0, '#102942');
      sea.addColorStop(0.55, '#0b1e33');
      sea.addColorStop(1, '#071424');
    } else {
      sea.addColorStop(0, '#1e6678');
      sea.addColorStop(0.55, '#154b5c');
      sea.addColorStop(1, '#0f3847');
    }
    c.fillStyle = sea;
    c.fillRect(ox - pad, oy - pad, bw + pad * 2, bh + pad * 2);

    // Subtle horizontal wave rows (low alpha so grid & markers remain crisp)
    c.strokeStyle = isEnemy ? 'rgba(130, 198, 248, 0.055)' : 'rgba(205, 248, 255, 0.08)';
    c.lineWidth = Math.max(1, cellSize * 0.042);
    var waveYs = [1.4, 3.4, 5.4, 7.4, 9.2];
    for (var wi = 0; wi < waveYs.length; wi++) {
      var wy = oy + waveYs[wi] * cellSize;
      var seg = bw / 5;
      var shift = (wi % 2) * (seg * 0.35);
      c.beginPath();
      c.moveTo(ox - pad, wy);
      for (var wx = -shift; wx < bw + seg; wx += seg) {
        var amp = cellSize * 0.12;
        c.quadraticCurveTo(ox + wx + seg * 0.25, wy - amp, ox + wx + seg * 0.5, wy);
        c.quadraticCurveTo(ox + wx + seg * 0.75, wy + amp, ox + wx + seg, wy);
      }
      c.stroke();
    }

    // Enemy waters: faint radar concentric arcs & crosshairs
    if (isEnemy) {
      var rcx = ox + bw / 2, rcy = oy + bh / 2;
      var radGlow = c.createRadialGradient(rcx, rcy, 0, rcx, rcy, bw * 0.52);
      radGlow.addColorStop(0, 'rgba(64, 210, 255, 0.055)');
      radGlow.addColorStop(1, 'rgba(64, 210, 255, 0)');
      c.fillStyle = radGlow;
      c.fillRect(ox, oy, bw, bh);

      c.strokeStyle = 'rgba(84, 214, 255, 0.075)';
      c.lineWidth = 1;
      var rings = [0.18, 0.34, 0.48];
      for (var ri = 0; ri < rings.length; ri++) {
        c.beginPath();
        c.arc(rcx, rcy, bw * rings[ri], 0, Math.PI * 2);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(ox, rcy); c.lineTo(ox + bw, rcy);
      c.moveTo(rcx, oy); c.lineTo(rcx, oy + bh);
      c.stroke();
    }

    // Fine grid lines
    c.strokeStyle = isEnemy ? 'rgba(165, 218, 255, 0.22)' : 'rgba(220, 248, 255, 0.24)';
    c.lineWidth = 0.75;
    for (var r = 1; r < ROWS; r++) {
      c.beginPath(); c.moveTo(ox, oy + r * cellSize); c.lineTo(ox + bw, oy + r * cellSize); c.stroke();
    }
    for (var col = 1; col < COLS; col++) {
      c.beginPath(); c.moveTo(ox + col * cellSize, oy); c.lineTo(ox + col * cellSize, oy + bh); c.stroke();
    }
    c.restore();

    // Subtle bezel stroke around sea border
    c.save();
    rrectOn(c, ox - pad + 0.5, oy - pad + 0.5, bw + pad * 2 - 1, bh + pad * 2 - 1, 10);
    c.strokeStyle = isEnemy ? 'rgba(92, 178, 232, 0.24)' : 'rgba(168, 238, 248, 0.24)';
    c.lineWidth = 1;
    c.stroke();
    c.restore();
  }

  function getSeaLayer(cellSize, isEnemy, dpr) {
    if (typeof ctx.drawImage !== 'function' || !document || typeof document.createElement !== 'function') return null;
    var key = (isEnemy ? 'e' : 'm') + ':' + cellSize + ':' + dpr;
    if (seaCache[key]) return seaCache[key];

    var keys = Object.keys(seaCache);
    if (keys.length >= 8) seaCache = {};

    var pad = 4;
    var lw = cellSize * COLS + pad * 2;
    var lh = cellSize * ROWS + pad * 2;
    var off = document.createElement('canvas');
    if (!off || typeof off.getContext !== 'function') return null;
    off.width = Math.round(lw * dpr);
    off.height = Math.round(lh * dpr);
    var oc = off.getContext('2d');
    if (!oc) return null;
    oc.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintSeaBackground(oc, pad, pad, cellSize, isEnemy);
    seaCache[key] = off;
    return off;
  }

  // Trace hull outline in local horizontal coords [0, L] × [0, s] (bow at left, stern at right)
  function traceShipHull(c, type, L, s) {
    var mX = s * 0.07, mY = s * 0.13;
    var x0 = mX, x1 = L - mX, w = x1 - x0;
    var cy = s / 2;
    var halfW = (s - mY * 2) / 2;
    c.beginPath();
    if (type === 'carrier') {
      // Flat bow & angled flight deck widening on port (bottom) side
      c.moveTo(x0 + w * 0.02, cy - halfW * 0.72);
      c.lineTo(x0 + w * 0.14, cy - halfW * 0.80);
      c.lineTo(x1 - w * 0.02, cy - halfW * 0.80);
      c.lineTo(x1, cy - halfW * 0.62);
      c.lineTo(x1, cy + halfW * 0.68);
      c.lineTo(x0 + w * 0.84, cy + halfW * 1.02);
      c.lineTo(x0 + w * 0.24, cy + halfW * 1.02);
      c.lineTo(x0 + w * 0.02, cy + halfW * 0.70);
      c.closePath();
    } else if (type === 'battleship') {
      c.moveTo(x0, cy);
      c.quadraticCurveTo(x0 + w * 0.14, cy - halfW * 0.76, x0 + w * 0.30, cy - halfW * 0.86);
      c.lineTo(x0 + w * 0.78, cy - halfW * 0.86);
      c.quadraticCurveTo(x1 - w * 0.05, cy - halfW * 0.72, x1, cy - halfW * 0.38);
      c.lineTo(x1, cy + halfW * 0.38);
      c.quadraticCurveTo(x1 - w * 0.05, cy + halfW * 0.72, x0 + w * 0.78, cy + halfW * 0.86);
      c.lineTo(x0 + w * 0.30, cy + halfW * 0.86);
      c.quadraticCurveTo(x0 + w * 0.14, cy + halfW * 0.76, x0, cy);
      c.closePath();
    } else if (type === 'cruiser') {
      var ch = halfW * 0.76;
      c.moveTo(x0, cy);
      c.quadraticCurveTo(x0 + w * 0.18, cy - ch * 0.85, x0 + w * 0.36, cy - ch);
      c.lineTo(x0 + w * 0.76, cy - ch * 0.94);
      c.quadraticCurveTo(x1 - w * 0.04, cy - ch * 0.65, x1, cy - ch * 0.32);
      c.lineTo(x1, cy + ch * 0.32);
      c.quadraticCurveTo(x1 - w * 0.04, cy + ch * 0.65, x0 + w * 0.76, cy + ch * 0.94);
      c.lineTo(x0 + w * 0.36, cy + ch);
      c.quadraticCurveTo(x0 + w * 0.18, cy + ch * 0.85, x0, cy);
      c.closePath();
    } else if (type === 'submarine') {
      var sh = halfW * 0.72;
      c.moveTo(x0, cy);
      c.bezierCurveTo(x0 + w * 0.02, cy - sh * 0.95, x0 + w * 0.22, cy - sh, x0 + w * 0.40, cy - sh);
      c.bezierCurveTo(x0 + w * 0.68, cy - sh * 0.95, x0 + w * 0.92, cy - sh * 0.45, x1, cy - sh * 0.18);
      c.lineTo(x1, cy + sh * 0.18);
      c.bezierCurveTo(x0 + w * 0.92, cy + sh * 0.45, x0 + w * 0.68, cy + sh * 0.95, x0 + w * 0.40, cy + sh);
      c.bezierCurveTo(x0 + w * 0.22, cy + sh, x0 + w * 0.02, cy + sh * 0.95, x0, cy);
      c.closePath();
    } else {
      // Destroyer: compact sharp V-bow & transom stern
      var dh = halfW * 0.74;
      c.moveTo(x0, cy);
      c.quadraticCurveTo(x0 + w * 0.20, cy - dh * 0.88, x0 + w * 0.42, cy - dh);
      c.lineTo(x0 + w * 0.88, cy - dh * 0.88);
      c.lineTo(x1, cy - dh * 0.56);
      c.lineTo(x1, cy + dh * 0.56);
      c.lineTo(x0 + w * 0.88, cy + dh * 0.88);
      c.lineTo(x0 + w * 0.42, cy + dh);
      c.quadraticCurveTo(x0 + w * 0.20, cy + dh * 0.88, x0, cy);
      c.closePath();
    }
  }

  function drawTurret(c, tx, ty, r, dir, twin, s, sunk) {
    c.fillStyle = sunk ? '#4b3b38' : '#a4b5c5';
    c.strokeStyle = sunk ? '#211817' : '#354554';
    c.lineWidth = Math.max(0.8, s * 0.035);
    c.beginPath();
    c.arc(tx, ty, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    var bl = s * 0.22 * dir;
    c.strokeStyle = sunk ? '#5c4642' : '#cfdbe6';
    c.lineWidth = Math.max(1, s * (twin ? 0.05 : 0.065));
    c.lineCap = 'round';
    if (twin) {
      var sep = s * 0.045;
      c.beginPath();
      c.moveTo(tx + dir * r * 0.4, ty - sep); c.lineTo(tx + bl, ty - sep);
      c.moveTo(tx + dir * r * 0.4, ty + sep); c.lineTo(tx + bl, ty + sep);
      c.stroke();
    } else {
      c.beginPath();
      c.moveTo(tx + dir * r * 0.4, ty); c.lineTo(tx + bl, ty);
      c.stroke();
    }
  }

  // Top-down ship renderer used by board, tray, drag ghost, placing preview, and sunk wrecks
  function drawShip(type, x, y, length, orientation, opts) {
    opts = opts || {};
    var s = opts.cellSize || cs;
    var L = length * s;
    var h = orientation !== 'v';
    var sunk = !!opts.sunk;
    var resolved = inferShipType(type, opts.shipId, length);

    window._bsDrawShipCount = (window._bsDrawShipCount || 0) + 1;
    if (opts.board === 'enemy') {
      window._bsEnemyDrawShipCount = (window._bsEnemyDrawShipCount || 0) + 1;
    }

    ctx.save();
    if (opts.clipRect) {
      var cr = opts.clipRect;
      ctx.beginPath();
      ctx.rect(cr.x, cr.y, cr.w, cr.h);
      ctx.clip();
    }

    var alpha = opts.alpha != null ? opts.alpha : (sunk ? 0.88 : 1);
    ctx.globalAlpha = ctx.globalAlpha * alpha;

    var cx = x + (h ? L : s) / 2;
    var cy = y + (h ? s : L) / 2;
    ctx.translate(cx, cy);
    if (!h) ctx.rotate(Math.PI / 2);
    if (sunk) ctx.rotate(0.075);
    ctx.translate(-L / 2, -s / 2);

    var mX = s * 0.07, mY = s * 0.13;
    var x0 = mX, x1 = L - mX, w = x1 - x0;
    var midY = s / 2;
    var halfW = (s - mY * 2) / 2;

    // Gentle wake / waterline halo on board
    if (!opts.isTray && !opts.isPreview && !sunk) {
      ctx.save();
      ctx.strokeStyle = 'rgba(170, 236, 255, 0.18)';
      ctx.lineWidth = Math.max(1.2, s * 0.07);
      traceShipHull(ctx, resolved, L, s);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(205, 245, 255, 0.22)';
      ctx.lineWidth = Math.max(1, s * 0.045);
      ctx.beginPath();
      ctx.moveTo(x1 - w * 0.06, midY - halfW * 0.35);
      ctx.lineTo(L + s * 0.06, midY - halfW * 0.72);
      ctx.moveTo(x1 - w * 0.06, midY + halfW * 0.35);
      ctx.lineTo(L + s * 0.06, midY + halfW * 0.72);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle drop shadow
    if (!opts.isPreview) {
      ctx.save();
      ctx.translate(s * 0.045, s * 0.075);
      traceShipHull(ctx, resolved, L, s);
      ctx.fillStyle = 'rgba(3, 12, 22, 0.38)';
      ctx.fill();
      ctx.restore();
    }

    // Main hull fill & edge stroke
    var hullColors = {
      carrier:    sunk ? ['#2c2524', '#8d4c3b'] : ['#4e5d6c', '#8899a8'],
      battleship: sunk ? ['#362c2a', '#96513e'] : ['#6f8091', '#a6b8c9'],
      cruiser:    sunk ? ['#382f2d', '#96513e'] : ['#7a8d9e', '#b2c4d4'],
      submarine:  sunk ? ['#1f1b1c', '#7a4235'] : ['#293644', '#566b80'],
      destroyer:  sunk ? ['#3b312f', '#96513e'] : ['#8698a8', '#b9cad8'],
    };
    var pal = hullColors[resolved] || hullColors.cruiser;
    traceShipHull(ctx, resolved, L, s);
    ctx.fillStyle = pal[0];
    ctx.fill();
    ctx.strokeStyle = (opts.isPreview && opts.valid === false) ? '#ef5350' : pal[1];
    ctx.lineWidth = Math.max(1, s * (sunk ? 0.055 : 0.04));
    ctx.stroke();

    // Superstructure & type-specific top-down details
    if (resolved === 'carrier') {
      // Angled dashed landing strip + edge markings + starboard island
      ctx.save();
      if (ctx.setLineDash) ctx.setLineDash([s * 0.16, s * 0.11]);
      ctx.strokeStyle = sunk ? 'rgba(220, 190, 160, 0.35)' : 'rgba(246, 241, 220, 0.85)';
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(x1 - w * 0.08, midY + halfW * 0.34);
      ctx.lineTo(x0 + w * 0.16, midY - halfW * 0.44);
      ctx.stroke();
      if (ctx.setLineDash) ctx.setLineDash([]);

      // Bow catapult stripe
      ctx.strokeStyle = sunk ? 'rgba(200, 150, 100, 0.35)' : 'rgba(255, 209, 102, 0.75)';
      ctx.lineWidth = Math.max(0.8, s * 0.035);
      ctx.beginPath();
      ctx.moveTo(x0 + w * 0.06, midY + halfW * 0.18);
      ctx.lineTo(x0 + w * 0.32, midY + halfW * 0.18);
      ctx.stroke();

      // Starboard island superstructure
      var ix = x0 + w * 0.50, iy = midY - halfW * 0.70, iw = w * 0.18, ih = halfW * 0.44;
      rrectOn(ctx, ix, iy, iw, ih, s * 0.04);
      ctx.fillStyle = sunk ? '#463835' : '#8fa0b0';
      ctx.fill();
      ctx.strokeStyle = sunk ? '#231a18' : '#303f4d';
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      ctx.stroke();
      ctx.fillStyle = sunk ? '#6e524a' : '#d0dde8';
      ctx.beginPath();
      ctx.arc(ix + iw * 0.5, iy + ih * 0.45, Math.max(1, s * 0.05), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (resolved === 'battleship') {
      // Inner armored deck + midships bridge + 3 twin turrets
      rrectOn(ctx, x0 + w * 0.18, midY - halfW * 0.52, w * 0.68, halfW * 1.04, s * 0.08);
      ctx.fillStyle = sunk ? '#2b2321' : '#536474';
      ctx.fill();

      // Bridge superstructure
      rrectOn(ctx, x0 + w * 0.45, midY - halfW * 0.46, w * 0.21, halfW * 0.92, s * 0.05);
      ctx.fillStyle = sunk ? '#4a3b38' : '#8ea0b2';
      ctx.fill();
      rrectOn(ctx, x0 + w * 0.50, midY - halfW * 0.28, w * 0.11, halfW * 0.56, s * 0.04);
      ctx.fillStyle = sunk ? '#5c4a45' : '#bccad6';
      ctx.fill();

      drawTurret(ctx, x0 + w * 0.21, midY, s * 0.135, -1, true, s, sunk);
      drawTurret(ctx, x0 + w * 0.35, midY, s * 0.135, -1, true, s, sunk);
      drawTurret(ctx, x0 + w * 0.78, midY, s * 0.135, 1, true, s, sunk);
    } else if (resolved === 'cruiser') {
      // Inner deck + compact bridge + smokestack + 2 turrets
      rrectOn(ctx, x0 + w * 0.20, midY - halfW * 0.42, w * 0.62, halfW * 0.84, s * 0.06);
      ctx.fillStyle = sunk ? '#2d2422' : '#5d6f80';
      ctx.fill();

      // Bridge
      rrectOn(ctx, x0 + w * 0.37, midY - halfW * 0.36, w * 0.12, halfW * 0.72, s * 0.04);
      ctx.fillStyle = sunk ? '#4a3c39' : '#9eb0c0';
      ctx.fill();

      // Smokestack / funnel
      rrectOn(ctx, x0 + w * 0.53, midY - halfW * 0.24, w * 0.11, halfW * 0.48, s * 0.06);
      ctx.fillStyle = sunk ? '#1c1514' : '#2a3540';
      ctx.fill();
      ctx.strokeStyle = sunk ? '#6d4c45' : '#b2c2d0';
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      ctx.stroke();

      drawTurret(ctx, x0 + w * 0.23, midY, s * 0.11, -1, false, s, sunk);
      drawTurret(ctx, x0 + w * 0.77, midY, s * 0.11, 1, false, s, sunk);
    } else if (resolved === 'submarine') {
      // Dorsal spine highlight + conning tower + stern tail fins
      ctx.strokeStyle = sunk ? 'rgba(140, 100, 90, 0.28)' : 'rgba(145, 185, 220, 0.36)';
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(x0 + w * 0.10, midY);
      ctx.lineTo(x0 + w * 0.86, midY);
      ctx.stroke();

      // Stern hydroplanes / tail fins
      ctx.fillStyle = sunk ? '#332826' : '#405366';
      ctx.strokeStyle = sunk ? '#6e4238' : '#6f879e';
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      var fx = x0 + w * 0.85, fw = w * 0.09;
      ctx.fillRect(fx, midY - halfW * 0.82, fw, halfW * 1.64);
      ctx.strokeRect(fx, midY - halfW * 0.82, fw, halfW * 1.64);

      // Conning tower (sail)
      rrectOn(ctx, x0 + w * 0.33, midY - halfW * 0.30, w * 0.20, halfW * 0.60, s * 0.08);
      ctx.fillStyle = sunk ? '#3a2d2b' : '#3d5164';
      ctx.fill();
      ctx.strokeStyle = sunk ? '#75483d' : '#7b94ab';
      ctx.stroke();
      ctx.fillStyle = sunk ? '#6e5048' : '#b5cfe3';
      ctx.beginPath();
      ctx.arc(x0 + w * 0.40, midY, Math.max(1, s * 0.045), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Destroyer: 1 forward turret + compact bridge/funnel + stern marking
      rrectOn(ctx, x0 + w * 0.48, midY - halfW * 0.38, w * 0.24, halfW * 0.76, s * 0.05);
      ctx.fillStyle = sunk ? '#4a3c39' : '#a1b2c2';
      ctx.fill();

      ctx.fillStyle = sunk ? '#1f1817' : '#313f4d';
      ctx.beginPath();
      ctx.arc(x0 + w * 0.64, midY, Math.max(1.2, s * 0.065), 0, Math.PI * 2);
      ctx.fill();

      drawTurret(ctx, x0 + w * 0.29, midY, s * 0.115, -1, false, s, sunk);
    }

    // Invalid preview tint
    if (opts.isPreview && opts.valid === false) {
      traceShipHull(ctx, resolved, L, s);
      ctx.fillStyle = 'rgba(229, 57, 53, 0.32)';
      ctx.fill();
    }

    // Sunk wreck smoke & fire along the deck
    if (sunk) {
      var burnCount = Math.max(2, Math.min(4, length));
      for (var bi = 0; bi < burnCount; bi++) {
        var bx = x0 + w * ((bi + 0.65) / (burnCount + 0.3));
        var by = midY + ((bi % 2 === 0) ? -s * 0.04 : s * 0.05);
        // Smoke puff
        ctx.fillStyle = 'rgba(30, 32, 38, 0.62)';
        ctx.beginPath();
        ctx.arc(bx + s * 0.04, by - s * 0.07, s * 0.14, 0, Math.PI * 2);
        ctx.fill();
        // Flame tongue
        ctx.fillStyle = '#ff5722';
        ctx.beginPath();
        ctx.moveTo(bx - s * 0.08, by + s * 0.05);
        ctx.quadraticCurveTo(bx - s * 0.02, by - s * 0.16, bx + s * 0.02, by - s * 0.18);
        ctx.quadraticCurveTo(bx + s * 0.07, by - s * 0.06, bx + s * 0.08, by + s * 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffca28';
        ctx.beginPath();
        ctx.arc(bx, by, s * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawGrid(ox, oy, label, boardData, isEnemy, state, pi) {
    var bw = cs * COLS, bh = cs * ROWS;
    var dpr = window.devicePixelRatio || 1;
    var layer = getSeaLayer(cs, isEnemy, dpr);
    if (layer) {
      ctx.drawImage(layer, ox - 4, oy - 4, bw + 8, bh + 8);
    } else {
      paintSeaBackground(ctx, ox, oy, cs, isEnemy);
    }

    ctx.fillStyle = '#8a99a6';
    ctx.font = '600 11px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var c2 = 0; c2 < COLS; c2++) ctx.fillText(String.fromCharCode(65 + c2), ox + c2 * cs + cs / 2, oy - 14);
    for (var r2 = 0; r2 < ROWS; r2++) ctx.fillText(String(r2 + 1), ox - 14, oy + r2 * cs + cs / 2);

    ctx.fillStyle = isDark() ? '#f1f1f3' : '#1c1b19';
    ctx.font = '800 14px "Nunito", "LXGW WenKai", sans-serif';
    ctx.fillText(label, ox + bw / 2, oy - 30);

    if (!boardData) return;
    var volley = volleyOn(isEnemy ? 'enemy' : 'my');
    if (volley) boardData = boardDuringVolley(boardData, isEnemy ? 'enemy' : 'my');

    function shipAt(rr, cc) {
      var cl = boardData[rr] && boardData[rr][cc];
      return !!(cl && (cl.hasShip || cl.shot === 'sunk'));
    }

    // Pass 1: collect visible ships (own ships on myBoard, or sunk ships revealed by playerView)
    var shipsById = {};
    var shipList = [];
    var visited = [];
    for (var vr = 0; vr < ROWS; vr++) visited[vr] = [];

    for (var r3 = 0; r3 < ROWS; r3++) {
      for (var c3 = 0; c3 < COLS; c3++) {
        var cell = boardData[r3] && boardData[r3][c3];
        if (!cell || !shipAt(r3, c3)) continue;
        // Safety guard: on enemy board only draw sunk ships already revealed by playerView
        if (isEnemy && cell.shot !== 'sunk') continue;

        if (cell.shipId != null) {
          var key = String(cell.shipId);
          var entry = shipsById[key];
          if (!entry) {
            entry = { r0: r3, c0: c3, r1: r3, c1: c3, shipId: cell.shipId, type: cell.shipType || null, sunk: cell.shot === 'sunk' };
            shipsById[key] = entry;
            shipList.push(entry);
          } else {
            entry.r0 = Math.min(entry.r0, r3);
            entry.c0 = Math.min(entry.c0, c3);
            entry.r1 = Math.max(entry.r1, r3);
            entry.c1 = Math.max(entry.c1, c3);
            if (!entry.type && cell.shipType) entry.type = cell.shipType;
            if (cell.shot !== 'sunk') entry.sunk = false;
          }
        } else if (!visited[r3][c3]) {
          // Synthetic board fallback without shipId
          var rr = r3, cc = c3;
          while (cc + 1 < COLS && shipAt(r3, cc + 1) && (!isEnemy || boardData[r3][cc + 1].shot === 'sunk') && boardData[r3][cc + 1].shipId == null) cc++;
          if (cc === c3) {
            while (rr + 1 < ROWS && shipAt(rr + 1, c3) && (!isEnemy || boardData[rr + 1][c3].shot === 'sunk') && boardData[rr + 1][c3].shipId == null) rr++;
          }
          var allSunk = true;
          var foundType = cell.shipType || null;
          for (var yr = r3; yr <= rr; yr++) {
            for (var xc = c3; xc <= cc; xc++) {
              visited[yr][xc] = true;
              var sc = boardData[yr][xc];
              if (sc.shot !== 'sunk') allSunk = false;
              if (!foundType && sc.shipType) foundType = sc.shipType;
            }
          }
          shipList.push({ r0: r3, c0: c3, r1: rr, c1: cc, shipId: null, type: foundType, sunk: allSunk });
        }
      }
    }

    for (var si = 0; si < shipList.length; si++) {
      var sh = shipList[si];
      var orient = sh.r1 > sh.r0 ? 'v' : 'h';
      var len = orient === 'v' ? (sh.r1 - sh.r0 + 1) : (sh.c1 - sh.c0 + 1);
      drawShip(sh.type, ox + sh.c0 * cs, oy + sh.r0 * cs, len, orient, {
        cellSize: cs,
        sunk: sh.sunk,
        shipId: sh.shipId,
        board: isEnemy ? 'enemy' : 'my',
      });
      // Shield glow on my protected ship (private)
      if (!isEnemy && state && state.bsSkills && state.myShield != null && sh.shipId === state.myShield && !sh.sunk) {
        var sx = ox + sh.c0 * cs, sy = oy + sh.r0 * cs;
        var sw = (orient === 'h' ? len : 1) * cs, shh = (orient === 'v' ? len : 1) * cs;
        ctx.save();
        ctx.strokeStyle = 'rgba(79, 195, 247, 0.95)';
        ctx.fillStyle = 'rgba(41, 182, 246, 0.16)';
        ctx.lineWidth = Math.max(2, cs * 0.08);
        rrect(sx + 1, sy + 1, sw - 2, shh - 2, Math.max(5, cs * 0.22));
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Pass 2: shot markers on top
    var animTargetBoard = isEnemy ? 'enemy' : 'my';
    var hidingAnimMarker = animState.running && animState.type === 'shot' &&
      animState.shotBoard === animTargetBoard && (animState.reduced || animState.shotProgress < SHOT_LANDS);
    for (var r4 = 0; r4 < ROWS; r4++) {
      for (var c4 = 0; c4 < COLS; c4++) {
        var cl = boardData[r4] && boardData[r4][c4];
        if (!cl) continue;
        if (hidingAnimMarker && r4 === animState.shotR && c4 === animState.shotC) continue;
        var x = ox + c4 * cs, y = oy + r4 * cs;
        if (cl.shot === 'hit' || cl.shot === 'sunk') drawHit(x, y, cl.shot === 'sunk');
        else if (cl.shot === 'miss') drawMiss(x, y);
      }
    }

    // Pass 2b: private skill markers on enemy board (sonar results & scout reveals)
    if (isEnemy && state && state.bsSkills && isSeat(pi)) {
      var sonars = state.mySonarResults || [];
      for (var sri = 0; sri < sonars.length; sri++) {
        var sn = sonars[sri];
        if (sn.r < 0 || sn.r >= ROWS || sn.c < 0 || sn.c >= COLS) continue;
        var r0 = Math.max(0, sn.r - 1), c0 = Math.max(0, sn.c - 1);
        var r1 = Math.min(ROWS - 1, sn.r + 1), c1 = Math.min(COLS - 1, sn.c + 1);
        ctx.save();
        if (ctx.setLineDash) ctx.setLineDash([4, 3]);
        ctx.strokeStyle = sn.found ? 'rgba(0, 229, 255, 0.85)' : 'rgba(180, 200, 215, 0.45)';
        ctx.lineWidth = Math.max(1.2, cs * 0.045);
        rrect(ox + c0 * cs + 2, oy + r0 * cs + 2, (c1 - c0 + 1) * cs - 4, (r1 - r0 + 1) * cs - 4, 4);
        ctx.stroke();
        if (ctx.setLineDash) ctx.setLineDash([]);
        ctx.fillStyle = sn.found ? 'rgba(0, 229, 255, 0.92)' : 'rgba(180, 200, 215, 0.72)';
        ctx.font = 'bold ' + Math.max(9, Math.round(cs * 0.28)) + 'px "Nunito", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sn.found ? '◎' : '∅', ox + sn.c * cs + cs / 2, oy + sn.r * cs + cs / 2);
        ctx.restore();
      }
      var reveals = state.myScoutReveals || [];
      for (var rvi = 0; rvi < reveals.length; rvi++) {
        var rv = reveals[rvi];
        if (rv.r < 0 || rv.r >= ROWS || rv.c < 0 || rv.c >= COLS) continue;
        var rcell = boardData[rv.r] && boardData[rv.r][rv.c];
        if (rcell && (rcell.shot === 'hit' || rcell.shot === 'sunk')) continue;
        var rx = ox + rv.c * cs + cs / 2, ry = oy + rv.r * cs + cs / 2;
        ctx.save();
        ctx.strokeStyle = '#ffd54f';
        ctx.fillStyle = 'rgba(255, 213, 79, 0.24)';
        ctx.lineWidth = Math.max(1.5, cs * 0.06);
        ctx.beginPath();
        ctx.moveTo(rx, ry - cs * 0.34);
        ctx.lineTo(rx + cs * 0.34, ry);
        ctx.lineTo(rx, ry + cs * 0.34);
        ctx.lineTo(rx - cs * 0.34, ry);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffd54f';
        ctx.beginPath();
        ctx.arc(rx, ry, Math.max(2, cs * 0.09), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Pass 2c: targeting preview when a skill is armed
    if (isEnemy && armedSkill && skillHoverCell && state && state.phase === 'shooting' && state.currentPlayer === pi) {
      var hr = skillHoverCell.r, hc = skillHoverCell.c;
      ctx.save();
      if (armedSkill === 'sonar') {
        var sr0 = Math.max(0, hr - 1), sc0 = Math.max(0, hc - 1);
        var sr1 = Math.min(ROWS - 1, hr + 1), sc1 = Math.min(COLS - 1, hc + 1);
        ctx.fillStyle = 'rgba(0, 229, 255, 0.20)';
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.9)';
        ctx.lineWidth = 2;
        ctx.fillRect(ox + sc0 * cs + 1, oy + sr0 * cs + 1, (sc1 - sc0 + 1) * cs - 2, (sr1 - sr0 + 1) * cs - 2);
        ctx.strokeRect(ox + sc0 * cs + 1, oy + sr0 * cs + 1, (sc1 - sc0 + 1) * cs - 2, (sr1 - sr0 + 1) * cs - 2);
      } else if (armedSkill === 'bomb') {
        var boff = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
        ctx.fillStyle = 'rgba(255, 112, 67, 0.28)';
        ctx.strokeStyle = 'rgba(255, 112, 67, 0.95)';
        ctx.lineWidth = 2;
        for (var boi = 0; boi < boff.length; boi++) {
          var br = hr + boff[boi][0], bc = hc + boff[boi][1];
          if (br < 0 || br >= ROWS || bc < 0 || bc >= COLS) continue;
          ctx.fillRect(ox + bc * cs + 1, oy + br * cs + 1, cs - 2, cs - 2);
          ctx.strokeRect(ox + bc * cs + 1, oy + br * cs + 1, cs - 2, cs - 2);
        }
      } else if (armedSkill === 'torpedo') {
        ctx.fillStyle = 'rgba(255, 193, 7, 0.22)';
        ctx.strokeStyle = 'rgba(255, 193, 7, 0.92)';
        ctx.lineWidth = 2;
        ctx.fillRect(ox + 1, oy + hr * cs + 1, COLS * cs - 2, cs - 2);
        ctx.strokeRect(ox + 1, oy + hr * cs + 1, COLS * cs - 2, cs - 2);
      }
      ctx.restore();
    }

    // Pass 3: thin gold frame around the last shot on this board (if state carries it)
    var lastCell = volley ? volley.shots[volley.landed - 1] : getLastShotForBoard(state, pi, isEnemy);
    if (lastCell) {
      drawLastShotMarker(ox, oy, lastCell.r, lastCell.c);
    }
  }

  function volleyOn(which) {
    return volleys.find(function (v) { return v.board === which; }) || null;
  }

  // The state already holds every shot of the skill: take back the ones that have not landed yet,
  // and show a ship as merely hit until the shot that sinks it is down.
  function boardDuringVolley(boardData, which) {
    var out = boardData.map(function (row) { return row.slice(); });
    function put(r, c, shot) { out[r][c] = Object.assign({}, boardData[r][c], { shot: shot }); }
    for (var i = volleys.length - 1; i >= 0; i--) {
      if (volleys[i].board !== which) continue;
      var pending = volleys[i].shots.slice(volleys[i].landed);
      pending.forEach(function (sh) {
        var id = sh.result === 'sunk' ? boardData[sh.r][sh.c].shipId : null;
        if (id == null) return;
        boardData.forEach(function (row, r) {
          row.forEach(function (cl, c) { if (cl.shipId === id && cl.shot === 'sunk') put(r, c, 'hit'); });
        });
      });
      pending.forEach(function (sh) { put(sh.r, sh.c, null); });
    }
    return out;
  }

  function getLastShotForBoard(state, pi, isEnemy) {
    if (!state) return null;
    var lsr = state.lastShotResult;
    var seated = isSeat(pi);
    if (isEnemy) {
      if (lsr && lsr.r >= 0 && lsr.c >= 0 && (seated ? lsr.player === pi : lsr.player === 0)) {
        return { r: lsr.r, c: lsr.c };
      }
      if (seated && state.myShots && state.myShots.length > 0) {
        var mine = state.myShots[state.myShots.length - 1];
        if (mine && mine.r >= 0 && mine.c >= 0) return { r: mine.r, c: mine.c };
      }
      return null;
    }
    if (lsr && lsr.r >= 0 && lsr.c >= 0 && (seated ? lsr.player === 1 - pi : lsr.player === 1)) {
      return { r: lsr.r, c: lsr.c };
    }
    if (seated && lastMyBoardShot && lastMyBoardShot.r >= 0 && lastMyBoardShot.c >= 0) {
      return lastMyBoardShot;
    }
    return null;
  }

  function drawLastShotMarker(ox, oy, r, c) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
    var x = ox + c * cs, y = oy + r * cs;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 213, 79, 0.92)';
    ctx.lineWidth = Math.max(1.4, cs * 0.055);
    rrect(x + 1.5, y + 1.5, cs - 3, cs - 3, Math.max(2, cs * 0.1));
    ctx.stroke();
    ctx.restore();
  }

  function drawHit(x, y, sunk) {
    var cx = x + cs / 2, cy = y + cs / 2;
    ctx.save();
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cs * 0.45);
    g.addColorStop(0, sunk ? 'rgba(255, 95, 35, 0.45)' : 'rgba(255, 110, 40, 0.62)');
    g.addColorStop(1, 'rgba(200, 45, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, cs, cs);

    // Jagged scorched crater (distinct non-circular silhouette at small sizes)
    var pts = 8;
    ctx.beginPath();
    for (var i = 0; i < pts * 2; i++) {
      var ang = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
      var rad = cs * ((i % 2 === 0) ? (sunk ? 0.25 : 0.29) : (sunk ? 0.16 : 0.19));
      var px = cx + Math.cos(ang) * rad;
      var py = cy + cs * 0.04 + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#1b110f';
    ctx.fill();
    ctx.strokeStyle = '#633120';
    ctx.lineWidth = Math.max(0.8, cs * 0.035);
    ctx.stroke();

    // Static orange-red flame path (no emoji)
    var sc = sunk ? 0.78 : 1.0;
    ctx.beginPath();
    ctx.moveTo(cx - cs * 0.16 * sc, cy + cs * 0.12 * sc);
    ctx.quadraticCurveTo(cx - cs * 0.20 * sc, cy - cs * 0.06 * sc, cx - cs * 0.08 * sc, cy - cs * 0.16 * sc);
    ctx.quadraticCurveTo(cx - cs * 0.04 * sc, cy - cs * 0.04 * sc, cx, cy - cs * 0.30 * sc);
    ctx.quadraticCurveTo(cx + cs * 0.07 * sc, cy - cs * 0.10 * sc, cx + cs * 0.11 * sc, cy - cs * 0.16 * sc);
    ctx.quadraticCurveTo(cx + cs * 0.21 * sc, cy - cs * 0.02 * sc, cx + cs * 0.15 * sc, cy + cs * 0.12 * sc);
    ctx.quadraticCurveTo(cx, cy + cs * 0.19 * sc, cx - cs * 0.16 * sc, cy + cs * 0.12 * sc);
    ctx.closePath();
    ctx.fillStyle = sunk ? '#d84315' : '#ff4d1c';
    ctx.fill();

    // Bright yellow-amber inner flame core
    ctx.beginPath();
    ctx.moveTo(cx - cs * 0.08 * sc, cy + cs * 0.08 * sc);
    ctx.quadraticCurveTo(cx - cs * 0.07 * sc, cy - cs * 0.05 * sc, cx, cy - cs * 0.16 * sc);
    ctx.quadraticCurveTo(cx + cs * 0.08 * sc, cy - cs * 0.04 * sc, cx + cs * 0.08 * sc, cy + cs * 0.08 * sc);
    ctx.closePath();
    ctx.fillStyle = sunk ? '#ff9800' : '#ffcf33';
    ctx.fill();
    ctx.restore();
  }

  function drawMiss(x, y) {
    var cx = x + cs / 2, cy = y + cs / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = Math.max(1, cs * 0.048);
    ctx.beginPath(); ctx.arc(cx, cy, cs * 0.30, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(1, cs * 0.052);
    ctx.beginPath(); ctx.arc(cx, cy, cs * 0.17, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, cs * 0.065), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawPlacingPreview(ox, oy, r, c, orientation, size, valid, shipType) {
    if (r == null || c == null) return;
    for (var i = 0; i < size; i++) {
      var cr = orientation === 'v' ? r + i : r;
      var cc = orientation === 'h' ? c + i : c;
      if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) continue;
      var x = ox + cc * cs;
      var y = oy + cr * cs;
      ctx.fillStyle = valid ? 'rgba(76,175,80,0.35)' : 'rgba(244,67,54,0.35)';
      ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
      ctx.strokeStyle = valid ? '#2e7d32' : '#c62828';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
    }
    drawShip(shipType, ox + c * cs, oy + r * cs, size, orientation, {
      cellSize: cs,
      alpha: valid ? 0.85 : 0.55,
      isPreview: true,
      valid: valid,
      clipRect: { x: ox, y: oy, w: cs * COLS, h: cs * ROWS },
    });
  }

  // ---- Layout ----
  // One place computes every rect, so drawing and hit-testing always agree.
  var lay = null;
  var drag = null;          // {x, y, moved} while dragging the next ship from the tray
  var suppressClickUntil = 0;

  // Phone held sideways: both seas side by side, sized by the height that is left
  function heldSideways() {
    return window.innerHeight < 540 && window.innerWidth > window.innerHeight;
  }

  function computeLayout(state, pi) {
    var side = heldSideways();
    var single = !side && viewMode !== 'both';
    var c = single ? Math.floor((W - margin * 2) / COLS) : Math.floor((W - margin * 2 - boardGap) / COLS / 2);
    var oy = side ? 68 : margin + 44;
    var panelH = skillPanel && !skillPanel.hidden ? skillPanel.offsetHeight + 4 : 0; // captain skills sit under the seas
    if (side) c = Math.min(c, Math.floor((window.innerHeight - canvas.getBoundingClientRect().top - (window.scrollY || 0) - oy - 26 - panelH) / ROWS));
    // A wide window also gives up sea for the panel, but not below a comfortable square
    else if (panelH && !single) c = Math.min(c, Math.max(22, Math.floor((window.innerHeight - canvas.getBoundingClientRect().top - (window.scrollY || 0) - oy - (state.phase === 'placing' ? 112 : 10) - panelH - 60) / ROWS))); // 112: the ship tray; 60: the card padding
    c = Math.max(side ? 16 : 18, Math.min(c, 38));
    cs = c;
    var boardW = c * COLS, boardH = c * ROWS;
    var placing = state.phase === 'placing';
    var L = { single: single, cs: c, oy: oy, boardW: boardW, boardH: boardH, compact: single && !placing };
    L.myOx = single ? (W - boardW) / 2 : Math.max(margin, Math.round((W - boardW * 2 - boardGap) / 2)); // centred when the height limit shrinks the seas
    L.enemyOx = single ? L.myOx : L.myOx + boardW + boardGap;
    var y = oy + boardH + 8;
    var size = isSeat(pi) ? SHIP_SIZES[state.placedCount[pi]] : 0;
    if (placing && size && side) {
      // The tray takes the place of the enemy sea, which is still empty while placing
      L.hideEnemy = true;
      var ex = L.enemyOx + boardW / 2, dockS = Math.min(c * 5 + 12, boardH - 64);
      var ty = oy + Math.round((boardH - dockS - 28) / 2);
      L.tray = { x: ex - dockS / 2, y: ty, w: dockS, h: dockS, size: size };
      L.hint = { x: ex, y: ty - 10, oneLine: true };
      L.btn = { x: ex - 48, y: ty + dockS + 10, w: 96, h: 36 };
    } else if (placing && size) {
      // Turn button and hint on the left, a square dock on the right: the ship can turn without moving the page
      var dock = c + 64, gx = L.myOx + boardW / 2 - (dock + 156) / 2;
      L.btn = { x: gx + 22, y: y + dock / 2 - 38, w: 96, h: 36 };
      L.hint = { x: gx + 70, y: y + dock / 2 + 14 };
      L.tray = { x: gx + 156, y: y, w: dock, h: dock, size: size };
      y += dock + 10;
    } else if (L.compact) {
      // Phone, shooting: enemy board on top, a mini copy of my fleet below
      L.miniCs = Math.max(12, Math.floor(c * (state.bsSkills ? 0.42 : 0.55))); // the captain panel needs the room
      L.miniOx = Math.round((W - L.miniCs * COLS) / 2);
      L.miniOy = y + 38;
      y = L.miniOy + L.miniCs * ROWS + 14;
    }
    L.totalH = y + 8;
    return L;
  }

  function inRect(p, r) { return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }

  function drawControlButton() {
    if (!lay.btn) return;
    var label = '⟳ ' + (placeOrientation === 'h' ? window._pick('横放', 'Horiz') : window._pick('竖放', 'Vert'));
    var b = lay.btn;
    ctx.fillStyle = '#c8a45c';
    rrect(b.x, b.y, b.w, b.h, 14);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
  }

  function drawTray(state, pi) {
    var t = lay.tray;
    if (!t) return;
    var sea = ctx.createLinearGradient(t.x, t.y, t.x + t.w, t.y + t.h);
    sea.addColorStop(0, '#1e6678');
    sea.addColorStop(1, '#124050');
    ctx.fillStyle = sea;
    rrect(t.x, t.y, t.w, t.h, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(168, 238, 248, 0.24)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (!drag || !drag.moved) {
      var s = Math.min(cs, (t.w - 12) / t.size);
      var turned = placeOrientation === 'v' ? 1 : 0;
      var left = Math.pow(1 - Math.min(1, Math.max(0, (performance.now() - trayTurnAt) / TRAY_TURN_MS)), 3);
      ctx.save();
      ctx.translate(t.x + t.w / 2, t.y + t.h / 2);
      ctx.rotate((turned + (turned ? -left : left)) * Math.PI / 2);
      drawShip(getPlacingShipType(state, pi), -t.size * s / 2, -s / 2, t.size, 'h', { cellSize: s, isTray: true });
      ctx.restore();
    }
    var hint = window._pick('拖到棋盘上 · 轻点旋转', 'Drag onto your board · tap to rotate');
    ctx.fillStyle = isDark() ? '#a3afb9' : '#6b7a86';
    ctx.font = '600 11px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    (lay.hint.oneLine ? [hint] : hint.split(' · ')).forEach(function (line, i) {
      ctx.fillText(line, lay.hint.x, lay.hint.y + i * 16);
    });
  }

  var trayTurnAt = -TRAY_TURN_MS; // when the ship in the dock last began to turn
  function turnTray() {
    trayTurnAt = window.Motion && window.Motion.reduced() ? -TRAY_TURN_MS : performance.now();
    (function step() {
      drawFrame(null);
      if (performance.now() - trayTurnAt < TRAY_TURN_MS) requestAnimationFrame(step);
    })();
  }

  // Board cell the dragged ship would start at (pointer holds the ship's middle)
  function anchorFor(p) {
    var size = lay.tray ? lay.tray.size : 0;
    var col = Math.floor((p.x - lay.myOx) / cs), row = Math.floor((p.y - lay.oy) / cs);
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return null;
    var half = Math.floor((size - 1) / 2);
    return placeOrientation === 'h' ? { r: row, c: col - half } : { r: row - half, c: col };
  }

  function ensureHeight(need) {
    need = Math.ceil(need);
    if (Math.abs(need - H) < 2) return;
    var dpr = window.devicePixelRatio || 1;
    H = need;
    canvas.height = H * dpr;
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---- Animation ----
  function startAnimLoop() {
    if (animState.running) return;
    animState.running = true;
    animState.startTime = performance.now();
    animTick();
  }

  function stopAnimLoop() {
    animState.running = false;
    animState.type = 'none';
    if (animState.rafId) {
      cancelAnimationFrame(animState.rafId);
      animState.rafId = null;
    }
    var cut = volleys;
    volleys = [];
    cut.forEach(function (v) { v.landed = v.shots.length; sayLanded(v); });
    runIdle();
  }

  function runIdle() {
    var fns = idleWaiters;
    idleWaiters = [];
    fns.forEach(function (fn) { fn(); });
  }

  // Forget what is playing: another game is starting on this table
  function resetAnim() {
    volleys = [];
    idleWaiters = [];
    stopAnimLoop();
  }

  // say: announcement that belongs to shot number sayAt
  function playVolley(board, shots, step, say, sayAt) {
    var v = { board: board, shots: shots, step: step, landed: 0, say: say, sayAt: sayAt };
    if (document.hidden) { // nobody is watching, and frames stand still
      stopAnimLoop();
      v.landed = shots.length;
      sayLanded(v);
      drawFrame(null);
      return;
    }
    if (animState.type !== 'volley') stopAnimLoop();
    volleys.push(v);
    if (animState.running) return; // its turn comes when the one before is over
    animState.type = 'volley';
    animState.reduced = !!(window.Motion && window.Motion.reduced());
    startAnimLoop();
  }

  function sayLanded(v) {
    if (!v.say || v.landed <= v.sayAt) return;
    var say = v.say;
    v.say = null;
    say();
  }

  function volleyProgress(i, elapsed) {
    var dur = animState.reduced ? SHOT_REDUCED_MS : SHOT_ANIM_MS;
    return Math.min(1, Math.max(0, (elapsed - i * volleys[0].step) / dur));
  }

  function tickVolley(now) {
    var v = volleys[0], elapsed = now - animState.startTime;
    var lands = animState.reduced ? 1 : SHOT_LANDS;
    v.progress = v.shots.map(function (_, i) { return volleyProgress(i, elapsed); });
    v.landed = v.progress.filter(function (p) { return p >= lands; }).length;
    sayLanded(v);
    if (v.progress[v.progress.length - 1] < 1) return;
    volleys.shift();
    animState.startTime = now;
    if (volleys.length) tickVolley(now);
    else {
      animState.type = 'none';
      animState.running = false;
    }
  }

  function animTick(now) {
    if (!animState.running) return;
    now = now || performance.now();
    var elapsed = now - animState.startTime;

    if (animState.type === 'shot') {
      var dur = animState.reduced ? SHOT_REDUCED_MS : SHOT_ANIM_MS;
      var t = Math.min(elapsed / dur, 1.0);
      // The shell hangs in the air until the server has said hit or miss (3 s at most, then give up)
      if (!animState.shotResult && t > 0.3) {
        t = elapsed > 3000 ? 1 : 0.3;
        if (t < 1) animState.waited = elapsed;
      } else if (animState.waited) {
        animState.startTime = now - 0.3 * dur;
        animState.waited = 0;
        t = 0.3;
      }
      animState.shotProgress = t;
      if (t >= 1.0) {
        animState.shotProgress = 1.0;
        animState.type = 'none';
        animState.running = false;
      }
    } else if (animState.type === 'volley') {
      tickVolley(now);
    }

    drawFrame(now);

    if (animState.running) {
      animState.rafId = requestAnimationFrame(animTick);
    } else {
      animState.rafId = null;
      runIdle();
    }
  }

  // Everything that is in the air over one of the two boards
  function drawShotAnimation(which, ox, oy) {
    if (animState.type === 'shot' && animState.shotBoard === which) {
      drawShot(ox, oy, animState.shotR, animState.shotC, animState.shotResult, Math.min(1, Math.max(0, animState.shotProgress)));
    } else if (animState.type === 'volley' && volleys[0].board === which) {
      var v = volleys[0];
      v.shots.forEach(function (sh, i) {
        var p = v.progress ? v.progress[i] : 0;
        if (p > 0 && p < 1) drawShot(ox, oy, sh.r, sh.c, sh.result, p);
      });
    }
  }

  function drawShot(ox, oy, r, c, result, progress) {
    if (r < 0 || c < 0) return;
    var x = ox + c * cs + cs / 2;
    var y = oy + r * cs + cs / 2;
    var isHit = result === 'hit' || result === 'sunk';

    if (animState.reduced) {
      if (!result) return;
      ctx.save();
      ctx.globalAlpha = progress;
      if (isHit) {
        drawHit(ox + c * cs, oy + r * cs, result === 'sunk');
      } else {
        drawMiss(ox + c * cs, oy + r * cs);
      }
      ctx.restore();
      return;
    }

    ctx.save();
    if (progress < 0.32) {
      // Phase 1: incoming shell falling onto target cell
      var t1 = progress / 0.32;
      var ease = t1 * t1;
      var startY = y - cs * 1.45;
      var sy = startY + (y - startY) * ease;

      // Target shadow shrinking on water
      ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.34 * t1) + ')';
      ctx.beginPath();
      ctx.arc(x, y, cs * (0.30 - 0.18 * ease), 0, Math.PI * 2);
      ctx.fill();

      // Shell tracer streak
      ctx.strokeStyle = 'rgba(255, 215, 130, 0.72)';
      ctx.lineWidth = Math.max(1.5, cs * 0.08);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, sy - cs * 0.36);
      ctx.lineTo(x, sy);
      ctx.stroke();

      // Shell body
      ctx.fillStyle = '#eceff1';
      ctx.beginPath();
      ctx.arc(x, sy, Math.max(2, cs * 0.11), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    var u = (progress - 0.32) / 0.68;
    if (result === 'blocked') {
      ctx.strokeStyle = 'rgba(79, 195, 247, ' + (0.9 * (1 - u)) + ')';
      ctx.lineWidth = Math.max(2, cs * 0.09);
      ctx.beginPath();
      ctx.arc(x, y, cs * (0.18 + 0.48 * u), 0, Math.PI * 2);
      ctx.stroke();
    } else if (!isHit) {
      // Miss: rising water column + expanding ripple rings
      var plumeH = cs * 0.95 * Math.sin(Math.min(1, u * 1.15) * Math.PI);
      var plumeAlpha = (1 - u) * 0.85;
      if (plumeH > 1) {
        ctx.fillStyle = 'rgba(225, 248, 255, ' + plumeAlpha + ')';
        ctx.beginPath();
        ctx.moveTo(x - cs * 0.13, y);
        ctx.quadraticCurveTo(x - cs * 0.06, y - plumeH * 0.6, x, y - plumeH);
        ctx.quadraticCurveTo(x + cs * 0.06, y - plumeH * 0.6, x + cs * 0.13, y);
        ctx.closePath();
        ctx.fill();

        // Droplets arcing out
        for (var di = 0; di < 4; di++) {
          var side = (di < 2 ? -1 : 1) * (di % 2 === 0 ? 0.28 : 0.45);
          var dx = x + cs * side * u;
          var dy = y - cs * (0.55 - 0.12 * (di % 2)) * Math.sin(u * Math.PI);
          ctx.fillStyle = 'rgba(240, 252, 255, ' + (0.85 * (1 - u)) + ')';
          ctx.beginPath();
          ctx.arc(dx, dy, Math.max(1.2, cs * 0.055 * (1 - u * 0.5)), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Expanding ripple circles
      ctx.strokeStyle = 'rgba(235, 250, 255, ' + (0.82 * (1 - u)) + ')';
      ctx.lineWidth = Math.max(1.2, cs * 0.055);
      ctx.beginPath();
      ctx.arc(x, y, cs * (0.10 + 0.56 * u), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(170, 230, 255, ' + (0.65 * (1 - u)) + ')';
      ctx.lineWidth = Math.max(1, cs * 0.04);
      ctx.beginPath();
      ctx.arc(x, y, cs * (0.04 + 0.36 * u), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Hit / Sunk: bright flash + flying debris shards
      var scale = result === 'sunk' ? 1.18 : 1.0;
      var flashR = cs * (u < 0.25 ? (0.22 + 0.52 * (u / 0.25)) : (0.74 - 0.22 * ((u - 0.25) / 0.75))) * scale;
      var flashAlpha = Math.max(0, 1 - u * 1.15);
      if (flashAlpha > 0) {
        var fg = ctx.createRadialGradient(x, y, 0, x, y, flashR);
        fg.addColorStop(0, 'rgba(255, 250, 225, ' + flashAlpha + ')');
        fg.addColorStop(0.45, 'rgba(255, 130, 35, ' + (flashAlpha * 0.85) + ')');
        fg.addColorStop(1, 'rgba(210, 45, 20, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(x, y, flashR, 0, Math.PI * 2);
        ctx.fill();
      }

      for (var i = 0; i < 7; i++) {
        var angle = (i / 7) * Math.PI * 2 + 0.4;
        var dist = cs * (0.48 + (i % 3) * 0.14) * scale * u;
        var sx = x + Math.cos(angle) * dist;
        var sy2 = y + Math.sin(angle) * dist - cs * 0.34 * Math.sin(u * Math.PI);
        var shardAlpha = Math.max(0, 0.92 * (1 - u));
        ctx.fillStyle = (i % 2 === 0)
          ? 'rgba(255, 167, 38, ' + shardAlpha + ')'
          : 'rgba(55, 40, 36, ' + shardAlpha + ')';
        ctx.save();
        ctx.translate(sx, sy2);
        ctx.rotate(angle + u * 4);
        var sw = Math.max(2, cs * 0.11 * (1 - u * 0.5));
        ctx.fillRect(-sw / 2, -sw * 0.35, sw, sw * 0.7);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // ---- Main draw ----
  function drawFrame(now) {
    var state = window._bsState;
    var pi = window._bsPI;
    if (!state || pi === undefined) return;

    lay = computeLayout(state, pi);
    ensureHeight(lay.totalH);
    // Placing needs raw pointer events; otherwise let the page scroll through the canvas
    canvas.style.touchAction = stillPlacing(state, pi) ? 'none' : 'pan-y';
    var dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    var oy = lay.oy;
    var seated = isSeat(pi);
    var myLabel = seated ? window._pick('我的舰队', 'My Fleet') : seatName(0);
    var enemyLabel = seated ? window._pick('敌方海域', 'Enemy Waters') : seatName(1);

    if (lay.compact) {
      drawGrid(lay.enemyOx, oy, enemyLabel, state.enemyBoard, true, state, pi);
      drawShotAnimation('enemy', lay.enemyOx, oy);
      var full = cs;
      cs = lay.miniCs;
      drawGrid(lay.miniOx, lay.miniOy, myLabel, state.myBoard, false, state, pi);
      drawShotAnimation('my', lay.miniOx, lay.miniOy);
      cs = full;
    } else {
      drawGrid(lay.myOx, oy, myLabel, state.myBoard, false, state, pi);
      if (!lay.single && !lay.hideEnemy) drawGrid(lay.enemyOx, oy, enemyLabel, state.enemyBoard, true, state, pi);
      drawShotAnimation('my', lay.myOx, oy);
      drawShotAnimation('enemy', lay.enemyOx, oy);
    }

    // Placing: preview on the board, tray with the next ship, drag ghost off-board
    if (stillPlacing(state, pi)) {
      var size = isSeat(pi) ? SHIP_SIZES[state.placedCount[pi]] : 0;
      var nextShipType = getPlacingShipType(state, pi);
      if (placePreview) {
        drawPlacingPreview(lay.myOx, oy, placePreview.r, placePreview.c, placeOrientation, size,
          canPlacePreview(state, placePreview.r, placePreview.c, placeOrientation), nextShipType);
      } else if (drag && drag.moved) {
        var half = Math.floor((size - 1) / 2) * cs + cs / 2;
        drawShip(nextShipType, drag.x - (placeOrientation === 'h' ? half : cs / 2), drag.y - (placeOrientation === 'v' ? half : cs / 2), size, placeOrientation, {
          cellSize: cs,
          alpha: 0.85,
          isPreview: true,
        });
      }
      drawTray(state, pi);
    }

    drawControlButton();

    // Phase indicator
    ctx.fillStyle = isDark() ? '#b9c3cc' : '#37474f';
    ctx.font = 'bold 13px "Nunito", sans-serif';
    ctx.textAlign = 'center';

    if (state.phase === 'placing') {
      var txt;
      if (!seated) {
        txt = window._pick('双方正在布阵...', 'Players are placing ships...');
      } else {
        var isMyTurn = stillPlacing(state, pi);
        var needCap = !!(state.bsSkills && !state.myCaptain && !(state.captains && state.captains[pi]));
        var placing = window._pick('放置 ', 'Place your ');
        var shipType = shipLabel(getPlacingShipType(state, pi));
        var sizeStr = ' (' + String(SHIP_SIZES[state.placedCount[pi]] || '') + ')';
        if (isMyTurn) {
          txt = placing + shipType + sizeStr + window._pick('：拖到棋盘或点格子', ' — drag it or tap a cell');
        } else if (needCap) {
          txt = tKey('bs_pick_captain', 'Pick your captain');
        } else {
          txt = window._pick('等待对手放置...', 'Waiting for opponent to place...');
        }
      }
      ctx.fillText(txt, W / 2, 16);
    } else if (state.phase === 'shooting') {
      var txt2;
      if (!seated) {
        var shooter = seatName(state.currentPlayer);
        txt2 = window._pick('轮到 %s 开火', '%s is firing...').replace('%s', shooter);
      } else {
        var isMyTurn2 = state.currentPlayer === pi;
        txt2 = isMyTurn2
          ? window._pick('轮到你 — 点击敌方海域开火！', 'Your turn — click enemy grid to fire!')
          : window._pick('等待对手开火...', 'Waiting for opponent to fire...');
      }
      ctx.fillText(txt2, W / 2, 16);
    } else if (state.phase === 'over') {
      var txt3, won;
      if (!seated) {
        won = true;
        var winnerName = seatName(state.winner);
        txt3 = window._pick('%s 获胜！', '%s wins!').replace('%s', winnerName);
      } else {
        won = state.winner === pi;
        txt3 = won
          ? window._pick('胜利！', 'Victory!')
          : window._pick('败北', 'Defeat');
      }
      ctx.fillStyle = won ? '#2e7d32' : '#c62828';
      ctx.font = 'bold 16px "Nunito", sans-serif';
      ctx.fillText(txt3, W / 2, 16);
    }
  }

  // Both players place their fleets at the same time, so it is "my turn" until my fleet is done
  function stillPlacing(state, pi) {
    return isSeat(pi) && state.phase === 'placing' && state.placedCount[pi] < SHIP_SIZES.length;
  }

  function canPlacePreview(state, r, c, orientation) {
    var size = SHIP_SIZES[state.placedCount[window._bsPI]];
    if (!size) return false;
    var myBoard = state.myBoard;
    for (var i = 0; i < size; i++) {
      var cr = orientation === 'v' ? r + i : r;
      var cc = orientation === 'h' ? c + i : c;
      if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) return false;
      if (myBoard[cr] && myBoard[cr][cc] && myBoard[cr][cc].hasShip) return false;
    }
    return true;
  }

  function getCellFromEvent(e, ox, oy) {
    var rect = canvas.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var mx = (e.clientX - rect.left);
    var my = (e.clientY - rect.top);
    var c = Math.floor((mx - ox) / cs);
    var r = Math.floor((my - oy) / cs);
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS) return { r: r, c: c };
    return null;
  }

  // ---- Renderer registration ----
  window.gameRenderers.set('battleship', {
    init: function (container) {
      canvas = document.createElement('canvas');
      canvas.style.touchAction = 'none';
      if (canvas.setAttribute) {
        var _bsInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('battleship') : null;
        var _bsLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
        var _bsCat = window.__LANG && window.__LANG[_bsLang] && window.__LANG[_bsLang].catalog && window.__LANG[_bsLang].catalog.battleship;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (_bsInfo && _bsInfo.name) || (_bsCat && _bsCat.name) || (_bsLang === 'en' ? 'Battleship' : '战舰'));
      }
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');
      prevMyBoard = null;
      prevShotKey = null;
      hasRenderedShot = false;
      prevSkillKey = null;
      prevSonarKey = null;
      prevScoutKey = null;
      hasRenderedSkills = false;
      armedSkill = null;
      skillHoverCell = null;
      skillPanel = null;
      lastPanelSig = '';
      lastMyBoardShot = null;
      seaCache = {};
      resetAnim();

      function resize() {
        var dpr = window.devicePixelRatio || 1;
        // Size from the board slot, not the window (the panel has padding on phones)
        var slot = document.querySelector ? document.querySelector('.board-wrap') : null;
        W = Math.min((slot && slot.clientWidth) || window.innerWidth, 900);
        H = H || 560;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        viewMode = W < 560 ? 'single' : 'both';
        drawFrame(null);
      }
      resize();
      if (window._bsResize) window.removeEventListener('resize', window._bsResize);
      window._bsResize = resize;
      window.addEventListener('resize', resize);

      function pt(e) {
        var rect = canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
      }
      function myPlacing() {
        var st = window._bsState;
        return !!st && stillPlacing(st, window._bsPI);
      }
      function rotate() {
        placeOrientation = placeOrientation === 'h' ? 'v' : 'h';
        placePreview = null;
        turnTray();
      }
      function place(cell) {
        var st = window._bsState;
        if (!cell || !canPlacePreview(st, cell.r, cell.c, placeOrientation)) return;
        window.makeGameMove({ r: cell.r, c: cell.c, orientation: placeOrientation, size: SHIP_SIZES[st.placedCount[window._bsPI]] });
        placePreview = null;
      }

      canvas.addEventListener('pointerdown', function (e) {
        if (!lay || !myPlacing()) return;
        var p = pt(e);
        if (inRect(p, lay.tray)) {
          drag = { x: p.x, y: p.y, sx: p.x, sy: p.y, moved: false };
          try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
          e.preventDefault();
        }
      });

      canvas.addEventListener('pointermove', function (e) {
        if (!lay) return;
        var p = pt(e);
        if (myPlacing()) {
          if (drag) {
            drag.x = p.x; drag.y = p.y;
            if (Math.abs(p.x - drag.sx) + Math.abs(p.y - drag.sy) > 6) drag.moved = true;
            placePreview = drag.moved ? anchorFor(p) : null;
            drawFrame(null);
            return;
          }
          if (e.pointerType !== 'mouse') return;
          // Desktop hover preview
          var cell = getCellFromEvent(e, lay.myOx, lay.oy);
          placePreview = cell ? { r: cell.r, c: cell.c } : null;
          drawFrame(null);
          return;
        }
        if (armedSkill && armedSkill !== 'shield' && e.pointerType === 'mouse') {
          var stH = window._bsState;
          if (stH && stH.phase === 'shooting' && stH.currentPlayer === window._bsPI) {
            var hc = getCellFromEvent(e, lay.enemyOx, lay.oy);
            var changed = (!hc !== !skillHoverCell) || (hc && skillHoverCell && (hc.r !== skillHoverCell.r || hc.c !== skillHoverCell.c));
            if (changed) {
              skillHoverCell = hc;
              drawFrame(null);
            }
          }
        }
      });

      canvas.addEventListener('pointerup', function () {
        if (!drag) return;
        var d = drag;
        drag = null;
        suppressClickUntil = Date.now() + 400;
        if (!d.moved) rotate();
        else place(placePreview);
        placePreview = null;
        drawFrame(null);
      });
      canvas.addEventListener('pointercancel', function () { drag = null; placePreview = null; drawFrame(null); });
      canvas.addEventListener('pointerleave', function (e) {
        if (!drag && e.pointerType === 'mouse' && placePreview) { placePreview = null; drawFrame(null); }
        if (e.pointerType === 'mouse' && skillHoverCell) { skillHoverCell = null; drawFrame(null); }
      });

      canvas.addEventListener('click', function (e) {
        var state = window._bsState;
        var pi = window._bsPI;
        if (!state || !isSeat(pi) || !lay) return;
        if (Date.now() < suppressClickUntil) return;
        var p = pt(e);

        if (myPlacing()) {
          if (inRect(p, lay.btn)) { rotate(); return; }
          place(getCellFromEvent(e, lay.myOx, lay.oy));
          drawFrame(null);
        } else if (state.phase === 'shooting' && state.currentPlayer === pi) {
          if (armedSkill === 'shield' && state.myBoard) {
            var myCell = null;
            if (lay.compact) {
              var fullCs = cs;
              cs = lay.miniCs;
              myCell = getCellFromEvent(e, lay.miniOx, lay.miniOy);
              cs = fullCs;
            } else {
              myCell = getCellFromEvent(e, lay.myOx, lay.oy);
            }
            if (myCell && state.myBoard[myCell.r] && state.myBoard[myCell.r][myCell.c] &&
                state.myBoard[myCell.r][myCell.c].shipId != null) {
              var sid = state.myBoard[myCell.r][myCell.c].shipId;
              armedSkill = null;
              skillHoverCell = null;
              lastPanelSig = '';
              window.makeGameMove({ type: 'skill', skill: 'shield', shipId: sid });
              return;
            }
          }

          var cell2 = getCellFromEvent(e, lay.enemyOx, lay.oy);
          if (!cell2) return;

          if (armedSkill === 'sonar' || armedSkill === 'bomb') {
            var sk = armedSkill;
            armedSkill = null;
            skillHoverCell = null;
            lastPanelSig = '';
            window.makeGameMove({ type: 'skill', skill: sk, r: cell2.r, c: cell2.c });
            return;
          }
          if (armedSkill === 'torpedo') {
            armedSkill = null;
            skillHoverCell = null;
            lastPanelSig = '';
            window.makeGameMove({ type: 'skill', skill: 'torpedo', row: cell2.r });
            return;
          }

          if (state.enemyBoard[cell2.r] && state.enemyBoard[cell2.r][cell2.c] &&
              state.enemyBoard[cell2.r][cell2.c].shot) {
            if (window.showToast) window.showToast(_t('toast_already_shot'));
            return;
          }

          stopAnimLoop();
          animState.type = 'shot';
          animState.shotR = cell2.r;
          animState.shotC = cell2.c;
          animState.shotResult = null; // filled in by render() when the answer arrives
          animState.shotProgress = 0;
          animState.shotBoard = 'enemy';
          animState.reduced = !!(window.Motion && window.Motion.reduced());
          startAnimLoop();
          window.makeGameMove({ r: cell2.r, c: cell2.c });
        } else if (state.phase === 'shooting') {
          if (window.showToast) window.showToast(_t('uno_opponent_turn'));
        }
      });

      canvas.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        if (myPlacing()) rotate();
      });
    },

    render: function (state, container, playerIndex, winner) {
      window._bsState = state;
      window._bsPI = playerIndex;

      if (!canvas || !state) return;

      var volley = null; // shots of a skill that was used just now
      var say = null, sayAt = 0;
      var lsr = state.lastShotResult;
      var sKey = lsr ? (lsr.player + ':' + lsr.r + ':' + lsr.c + ':' + lsr.result + ':' + (state.turnNumber || 0)) : '';
      if (state.phase === 'placing') {
        hasRenderedShot = true;
        prevShotKey = '';
        lastMyBoardShot = null;
        armedSkill = null;
        skillHoverCell = null;
        if (animState.running) resetAnim();
      } else if (!hasRenderedShot) {
        hasRenderedShot = true;
        prevShotKey = sKey;
      } else if (state.lastSkill && !state.lastSkill.shots) {
        prevShotKey = sKey; // sonar, scout or shield: nothing was fired, lastShotResult is an older shot
      } else if (sKey && sKey !== prevShotKey) {
        prevShotKey = sKey;
        // A bomb or air strike fires several shots: its sunk ship or shield block need not be the last one
        volley = state.lastSkill && state.lastSkill.shots;
        var results = (volley || [lsr]).map(function (x) { return x.result; });
        if (state.currentPlayer !== playerIndex) {
          armedSkill = null;
          skillHoverCell = null;
        }
        if (isSeat(playerIndex) && window.Motion && window.Motion.announce) {
          sayAt = results.indexOf('sunk') >= 0 ? results.indexOf('sunk') : results.indexOf('blocked');
          var mine = lsr.player === playerIndex;
          if (results[sayAt] === 'sunk') {
            var oppIdx = 1 - playerIndex;
            var oppObj = (window.gamePlayers || [])[oppIdx];
            var oppName = oppObj ? oppObj.name : (window.getPlayerName ? window.getPlayerName(oppIdx) : window._t('ch_waiting'));
            say = function () {
              window.Motion.announce(mine ? window._tf('bs_ann_sank', oppName) : window._t('bs_ann_sunk_yours'), { icon: '💥', tone: mine ? 'gain' : 'loss' });
            };
          } else if (results[sayAt] === 'blocked') {
            say = function () {
              window.Motion.announce(mine ? tKey('bs_ann_blocked', 'Blocked') : tKey('bs_ann_shield_broke', 'Shield blocked a hit'), { icon: '🛡', tone: mine ? 'loss' : 'gain' });
            };
          }
          if (say && !volley) say();
        }
      }

      // Skill announcements (only when snapshot changes, never on first render)
      if (state.bsSkills) {
        var skObj = state.lastSkill;
        var skKey = skObj ? (skObj.player + ':' + skObj.skill + ':' + skObj.turn) : '';
        var sonars = state.mySonarResults || [];
        var lastSonar = sonars.length ? sonars[sonars.length - 1] : null;
        var sonarKey = lastSonar ? (sonars.length + ':' + lastSonar.r + ':' + lastSonar.c + ':' + lastSonar.found + ':' + (lastSonar.turn || 0)) : '';
        var reveals = state.myScoutReveals || [];
        var lastRev = reveals.length ? reveals[reveals.length - 1] : null;
        var scoutKey = lastRev ? (reveals.length + ':' + lastRev.r + ':' + lastRev.c) : '';

        if (state.phase === 'placing' || !hasRenderedSkills) {
          hasRenderedSkills = true;
          prevSkillKey = skKey;
          prevSonarKey = sonarKey;
          prevScoutKey = scoutKey;
        } else {
          if (state.currentPlayer !== playerIndex) {
            armedSkill = null;
            skillHoverCell = null;
          }
          if (isSeat(playerIndex) && window.Motion && window.Motion.announce) {
            if (sonarKey && sonarKey !== prevSonarKey && lastSonar) {
              window.Motion.announce(tKey(lastSonar.found ? 'bs_ann_sonar_yes' : 'bs_ann_sonar_no', ''), { icon: '📡', tone: lastSonar.found ? 'gain' : 'info' });
            } else if (scoutKey && scoutKey !== prevScoutKey && lastRev) {
              var sMsg = tKey('bs_ann_scout', '%s').replace('%s', coordLabel(lastRev.r, lastRev.c));
              window.Motion.announce(sMsg, { icon: '🔭', tone: 'gain' });
            } else if (skKey && skKey !== prevSkillKey && skObj && skObj.player !== playerIndex) {
              var usedMsg = tKey('bs_ann_used_skill', '%s used %s')
                .replace('%s', seatName(skObj.player))
                .replace('%s', skillName(skObj.skill));
              window.Motion.announce(usedMsg, { icon: '⚡', tone: 'info' });
            }
          }
          prevSkillKey = skKey;
          prevSonarKey = sonarKey;
          prevScoutKey = scoutKey;
        }
      }

      renderSkillPanel(state, container, playerIndex);

      if (lsr && isSeat(playerIndex) && lsr.player === 1 - playerIndex && lsr.r >= 0 && lsr.c >= 0) {
        lastMyBoardShot = { r: lsr.r, c: lsr.c };
      }

      // Sync optimistic outgoing shot result once server state returns
      if (animState.running && animState.type === 'shot' && animState.shotBoard === 'enemy' && state.enemyBoard) {
        var targetCell = state.enemyBoard[animState.shotR] && state.enemyBoard[animState.shotR][animState.shotC];
        if (targetCell && targetCell.shot) {
          animState.shotResult = targetCell.shot;
        } else if (lsr && lsr.player === playerIndex && lsr.r === animState.shotR && lsr.c === animState.shotC && lsr.result === 'blocked') {
          animState.shotResult = 'blocked';
        }
      }

      // Opponent just fired at my fleet -> play the splash/explosion on my board too
      var incoming = null;
      if (prevMyBoard && state.myBoard) {
        for (var r = 0; r < ROWS && !incoming; r++) {
          for (var c = 0; c < COLS; c++) {
            var now = state.myBoard[r][c].shot;
            if (now && !prevMyBoard[r][c]) { incoming = { r: r, c: c, shot: now }; break; }
          }
        }
      }
      prevMyBoard = state.myBoard ? state.myBoard.map(function (row) { return row.map(function (cl) { return cl.shot; }); }) : null;
      if (volley && volley.length) {
        playVolley(lsr.player === (isSeat(playerIndex) ? playerIndex : 0) ? 'enemy' : 'my',
          volley, VOLLEY_STEP_MS[state.lastSkill.skill] || 300, say, sayAt);
        return;
      }
      if (incoming && volleys.length) { // my own skill is still landing: this shot waits for it
        playVolley('my', [{ r: incoming.r, c: incoming.c, result: incoming.shot }], 0, null, 0);
        return;
      }
      if (incoming) {
        if (isSeat(playerIndex)) lastMyBoardShot = { r: incoming.r, c: incoming.c };
        stopAnimLoop();
        animState.type = 'shot';
        animState.shotR = incoming.r;
        animState.shotC = incoming.c;
        animState.shotResult = incoming.shot;
        animState.shotProgress = 0;
        animState.shotBoard = 'my';
        animState.reduced = !!(window.Motion && window.Motion.reduced());
        startAnimLoop();
        return;
      }
      if (animState.running) return;
      drawFrame(null);
    },

    // The result page waits until the last shell is down
    whenIdle: function (fn) {
      if (animState.running) idleWaiters.push(fn);
      else fn();
    },
  });
})();
