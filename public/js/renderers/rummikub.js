// public/js/renderers/rummikub.js
// 拉密 / 魔力桥 (Rummikub) renderer — with table manipulation, break-aware, clickable targets
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var selectedTiles = {};
  var _targetSet = null;       // clicked table set index for adding 1 tile
  // ---- manipulate (box-based) state ----
  var _boxes = [];             // array of groups (each an array of tiles), seeded from the table
  var _handBox = [];           // tiles kept in hand during manipulate
  var _sel = {};               // selected tile ids (across all boxes + hand)
  var _manipInit = false;      // whether boxes have been seeded for this manipulate session
  var _manipHistory = [];      // local step-by-step undo stack while rearranging in manipulate
  var _sortByNum = false;      // hand sort mode: false = colour then number (server order), true = number first
  var _prevBroken = null;

  // Client-side set validity (mirrors games/rummikub.js) for live colour feedback
  function clientValidSet(tiles) {
    if (!tiles || tiles.length < 3) return false;
    var nonWild = tiles.filter(function(t){ return !t.wild; });
    if (nonWild.length === 0) return false;
    var nums = nonWild.map(function(t){ return t.num; });
    var colors = nonWild.map(function(t){ return t.color; });
    var uniqNums = {}, uniqColors = {};
    nums.forEach(function(n){ uniqNums[n] = 1; });
    colors.forEach(function(c){ uniqColors[c] = 1; });
    var wilds = tiles.length - nonWild.length;
    // group: same number, distinct colours, 3-4 tiles
    if (Object.keys(uniqNums).length === 1) {
      if (Object.keys(uniqColors).length !== nonWild.length) return false;
      return tiles.length >= 3 && tiles.length <= 4;
    }
    // run: same colour, consecutive (wilds fill gaps)
    if (Object.keys(uniqColors).length === 1) {
      var sorted = nums.slice().sort(function(a,b){ return a-b; });
      for (var i = 1; i < sorted.length; i++) { if (sorted[i] === sorted[i-1]) return false; }
      var gaps = 0;
      for (var k = 1; k < sorted.length; k++) gaps += sorted[k] - sorted[k-1] - 1;
      if (gaps > wilds) return false;
      return tiles.length <= 13;
    }
    return false;
  }

  // Points of a set for the first meld, as the server counts them (setLayout in games/rummikub.js):
  // a joker is worth the tile it stands for, so tiles must be in the order they will be sent.
  // null when they do not form a set.
  function clientMeldPoints(tiles) {
    if (!clientValidSet(tiles)) return null;
    var n = tiles.length;
    var nums = tiles.filter(function(t){ return !t.wild; }).map(function(t){ return t.num; });
    var low = Math.min.apply(null, nums);
    if (nums.length >= 2 && Math.max.apply(null, nums) === low) return low * n;
    var first = 0;
    while (tiles[first].wild) first++;
    var start = tiles[first].num - first;
    var inOrder = start >= 1 && start + n - 1 <= 13 &&
      tiles.every(function(t, i){ return t.wild || t.num === start + i; });
    if (!inOrder) start = Math.min(low, 14 - n); // jokers fill the gaps, then go up to 13, then below
    return n * start + n * (n - 1) / 2;
  }

  // Look: green felt table that fills the stage, ivory tiles (coloured number + dot), wooden rack for the hand.
  var STYLES = '' +
    '#boardArea:has(.rk-game){width:100%;}' + // or the table grows with every set laid on it
    '.rk-game{--tw:36px;--th:50px;--tf:20px;--hw:42px;--hh:58px;--hf:24px;width:100%;max-width:1000px;margin:0 auto;display:flex;flex-direction:column;gap:8px;min-height:420px;}' +
    '.rk-opponents{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;}' +
    '.rk-opp{background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:4px 12px 4px 6px;display:flex;align-items:center;gap:8px;transition:border-color .2s,box-shadow .2s;}' +
    '.rk-opp.active{border-color:var(--ge-gold,#b9954f);box-shadow:0 0 0 3px rgba(185,149,79,.18);}' +
    '.rk-opp .rk-opp-name{font-size:13px;font-weight:600;}' +
    '.rk-opp .rk-opp-count{display:flex;align-items:center;justify-content:center;min-width:24px;height:30px;padding:0 4px;border-radius:5px;font-size:14px;font-weight:800;color:#5b4a2c;background:linear-gradient(180deg,#f6efde,#e4d7b8);box-shadow:0 2px 0 #c9b98f;order:-1;}' +
    '.rk-opp .rk-opp-badge{font-size:11px;color:var(--ge-gold,#b9954f);font-weight:600;}' +
    '.rk-info{display:flex;align-items:center;gap:8px;padding:0 2px;}' +
    '.rk-info .rk-break{font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;}' +
    '.rk-info .rk-break.done{background:var(--accent-dim);color:var(--accent);}' +
    '.rk-info .rk-break.need{background:rgba(231,76,60,.12);color:#d9473a;}' +
    '.rk-pool-info{font-size:13px;color:var(--text-muted);margin-left:auto;display:flex;align-items:center;gap:6px;}' +
    '.rk-pool-info::before{content:"";width:12px;height:16px;border-radius:3px;background:linear-gradient(180deg,#f6efde,#e4d7b8);box-shadow:0 2px 0 #c9b98f;}' +
    '.rk-table-area{flex:1 1 auto;min-height:160px;overflow:auto;border-radius:16px;padding:16px 12px 12px;display:flex;flex-wrap:wrap;gap:16px 12px;align-items:flex-start;align-content:flex-start;' +
      'background:radial-gradient(ellipse at 50% 40%,#2f5a40 0%,#234731 60%,#1a3626 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.06),inset 0 6px 24px rgba(0,0,0,.35);}' +
    '.rk-table-area:has(>.rk-empty){align-content:center;justify-content:center;}.rk-empty{margin:auto;color:rgba(233,217,168,.55);font-size:14px;letter-spacing:.08em;text-align:center;}' +
    '.rk-table-set{display:flex;gap:3px;padding:5px;background:rgba(0,0,0,.18);max-width:100%;box-sizing:border-box;flex-wrap:wrap;border-radius:10px;border:1.5px solid rgba(255,255,255,.08);position:relative;transition:border-color .2s,box-shadow .2s;}' +
    '.rk-table-set[data-set]{cursor:pointer;border-style:dashed;border-color:rgba(233,217,168,.45);}' +
    '.rk-table-set.sel-target{border-style:solid;border-color:#7fd19a;box-shadow:0 0 0 3px rgba(127,209,154,.25);}' +
    '.rk-set-idx{position:absolute;top:-8px;left:-6px;background:#e9d9a8;color:#2a2418;font-size:10px;min-width:16px;height:16px;padding:0 3px;box-sizing:border-box;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:800;}' +
    '.rk-tile{width:var(--tw);height:var(--th);border-radius:7px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-weight:900;background:linear-gradient(180deg,#fffdf6 0%,#f4ecda 100%);border:1px solid rgba(60,45,20,.18);box-shadow:0 3px 0 #cdbf9f,0 4px 8px rgba(0,0,0,.22);flex-shrink:0;cursor:pointer;position:relative;font-family:"Nunito",system-ui,sans-serif;transition:transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .18s;user-select:none;-webkit-user-select:none;}' +
    '.rk-tile::after{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.85;}' +
    '.rk-tile .rk-num{font-size:var(--tf);line-height:1;}' +
    '.rk-tile:active{transform:scale(.95);}' +
    '.rk-tile.selected{transform:translateY(-10px);box-shadow:0 3px 0 #cdbf9f,0 12px 18px rgba(0,0,0,.3),0 0 0 2px var(--ge-gold,#d4b06a);}' +
    '.rk-tile-joker{color:#c0392b;}.rk-tile-joker .rk-num{background:linear-gradient(135deg,#c0392b,#c7741a 50%,#1f5f99);-webkit-background-clip:text;background-clip:text;color:transparent;}' +
    '.rk-tile-black{color:#1c1b19;}.rk-tile-blue{color:#1f63a8;}.rk-tile-red{color:#c63527;}.rk-tile-orange{color:#d27a12;}' +
    '.rk-status{text-align:center;font-size:13px;color:var(--text-muted);min-height:20px;}' +
    '.rk-status.mine{color:var(--text);font-weight:600;}' +
    '.rk-hand-wrap{position:relative;padding:10px 10px 14px;border-radius:14px;background:linear-gradient(180deg,#9a6a40 0%,#7b4f2c 55%,#5f3b20 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 6px 14px rgba(0,0,0,.18);}' +
    '.rk-hand-wrap::after{content:"";position:absolute;left:8px;right:8px;bottom:6px;height:4px;border-radius:2px;background:rgba(0,0,0,.25);}' +
    '.rk-hand{display:flex;flex-wrap:wrap;justify-content:center;gap:5px;min-height:var(--hh);padding-top:8px;}' +
    '.rk-hand .rk-tile{width:var(--hw);height:var(--hh);}.rk-hand .rk-tile .rk-num{font-size:var(--hf);}' +
    '.rk-actions{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;}.rk-actions .btn{flex:1 1 auto;width:auto;min-width:0;max-width:240px;min-height:44px;padding:8px 6px;font-size:15px;border-radius:12px;white-space:nowrap;}' +
    '.rk-ws-label{width:100%;font-size:12px;color:#e9d9a8;font-weight:600;}' +
    '.rk-boxes{display:flex;flex-wrap:wrap;gap:14px 10px;width:100%;}' +
    '.rk-box{display:flex;flex-wrap:wrap;gap:3px;padding:6px;min-width:52px;min-height:calc(var(--th) + 12px);background:rgba(0,0,0,.18);border-radius:10px;border:2px solid rgba(255,255,255,.15);align-items:center;cursor:pointer;position:relative;transition:border-color .15s,box-shadow .15s;box-sizing:border-box;}' +
    '.rk-box.ok{border-color:#7fd19a;box-shadow:0 0 0 2px rgba(127,209,154,.2);}' +
    '.rk-box.bad{border-color:#ff7a6b;box-shadow:0 0 0 2px rgba(255,122,107,.2);}' +
    '.rk-box.empty{border-style:dashed;color:rgba(233,217,168,.6);font-size:12px;justify-content:center;}' +
    '.rk-box-new{border-style:dashed;border-color:rgba(233,217,168,.6);color:#e9d9a8;font-size:13px;font-weight:600;justify-content:center;min-width:96px;}' +
    '.rk-handbox{width:100%;border:none;background:linear-gradient(180deg,#9a6a40,#6b4426);min-height:calc(var(--hh) + 16px);padding:8px;}.rk-handbox .rk-tile{width:var(--hw);height:var(--hh);}.rk-handbox .rk-tile .rk-num{font-size:var(--hf);}' +
    '.rk-box-tag{position:absolute;top:-9px;left:6px;background:#8a8270;color:#fff;font-size:9px;padding:1px 6px;border-radius:8px;font-weight:600;}' +
    '.rk-box.ok .rk-box-tag{background:#3f8a57;}.rk-box.bad .rk-box-tag{background:#d9473a;}' +
    '@media(hover:hover){.rk-table-set[data-set]:hover{border-color:#e9d9a8;}.rk-hand .rk-tile:hover:not(.selected){transform:translateY(-3px);}}' +
    '@media(max-width:600px){.rk-game{--tw:30px;--th:42px;--tf:17px;--hw:36px;--hh:50px;--hf:20px;gap:6px;}.rk-table-area{padding:14px 8px 8px;gap:14px 8px;}.rk-hand-wrap{padding:8px 6px 12px;}.rk-hand{gap:4px;}.rk-actions{flex-wrap:wrap;gap:6px;}.rk-actions .btn{flex:1 1 auto;font-size:13px;padding:6px 8px;min-width:70px;max-width:none;}}' +
    '@media(max-width:380px){.rk-game{--tw:26px;--th:38px;--tf:15px;--hw:31px;--hh:44px;--hf:18px;}.rk-hand{gap:3px;}}' +
    // Phone held sideways: opponents | table | buttons, with the rack across the bottom
    '@media (orientation:landscape) and (max-height:539px){' +
      '.rk-game{--tw:30px;--th:42px;--tf:17px;--hw:min(40px,calc((100vw - 102px) / 14 - 4px));--hh:48px;--hf:21px;display:grid;gap:6px;grid-template-columns:minmax(112px,150px) minmax(0,1fr) minmax(140px,190px);grid-template-rows:auto minmax(0,1fr) auto auto;' +
        'grid-template-areas:"opps table status" "opps table actions" "info table actions" "hand hand hand";min-height:220px;}' +
      '.rk-game:has(#rkHand .rk-tile:nth-child(17)){--hw:31px;--hh:42px;--hf:18px;}' +
      '.rk-opponents{grid-area:opps;flex-direction:column;flex-wrap:nowrap;justify-content:flex-start;gap:4px;min-height:0;overflow-y:auto;}' +
      '.rk-opp{padding:1px 8px 1px 4px;gap:6px;flex:none;min-width:0;}.rk-opp .rk-opp-name{font-size:12px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.rk-opp .rk-opp-count{height:24px;font-size:12px;}' +
      '.rk-info{grid-area:info;flex-wrap:wrap;gap:4px;padding:0;}.rk-info .rk-break{font-size:11px;padding:2px 8px;}.rk-info #rkSortBtn{margin-left:0;flex:1 1 100%;}' +
      '.rk-table-area{grid-area:table;min-height:0;padding:12px 8px 8px;gap:12px 8px;}' +
      '.rk-status{grid-area:status;font-size:12px;min-height:0;}' +
      // one row that scrolls: a second row would push the rack over the buttons (top padding: a picked tile rises 10px)
      '.rk-hand-wrap{grid-area:hand;min-width:0;padding:0 10px 8px;}.rk-hand{gap:4px;padding:11px 2px 4px;flex-wrap:nowrap;justify-content:safe center;overflow-x:auto;scrollbar-width:none;}.rk-hand .rk-tile{flex:none;}' +
      '.rk-actions{grid-area:actions;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:5px;align-content:start;}' +
      '.rk-actions .btn{min-height:36px;min-width:0;max-width:none;padding:2px 4px;font-size:12px;line-height:1.15;white-space:normal;}' +
    '}';

  var COLOR_CSS = {
    black: 'rk-tile-black', blue: 'rk-tile-blue',
    red: 'rk-tile-red', orange: 'rk-tile-orange'
  };

  window.gameRenderers.set('rummikub', {
    init: function(container) {
      injectStylesOnce('rkStyles', STYLES);
      _prevBroken = null;
      _landed = null;
      if (drawTracker) drawTracker.reset();
      selectedTiles = {};
      _targetSet = null;
      _boxes = [];
      _handBox = [];
      _sel = {};
      _manipInit = false;
      _manipHistory = [];
      container.innerHTML =
        '<div class="rk-game">' +
          '<div class="rk-opponents" id="rkOpps"></div>' +
          '<div class="rk-info">' +
            '<span class="rk-break" id="rkBreakBadge" style="display:none"></span>' +
            '<span class="rk-pool-info" id="rkPoolInfo">' + _tf('rk_pool', 0) + '</span>' +
            '<button class="btn btn-outline btn-sm" id="rkSortBtn" style="min-height:40px;padding:2px 12px;font-size:12px;white-space:nowrap;">' + _t('rk_sort') + '</button>' +
          '</div>' +
          '<div class="rk-table-area" id="rkTable"><div class="rk-empty">' + _t('rk_table_placeholder') + '</div></div>' +
          '<div class="rk-status" id="rkStatus"></div>' +
          '<div class="rk-hand-wrap" id="rkHandWrap"><div class="rk-hand" id="rkHand"></div></div>' +
          '<div class="rk-actions" id="rkActions"></div>' +
        '</div>';

      fitHeight(container);
      if (window._rkResize) window.removeEventListener('resize', window._rkResize);
      window._rkResize = function() { fitHeight(container); };
      window.addEventListener('resize', window._rkResize);

      document.getElementById('rkSortBtn').addEventListener('click', function() {
        _sortByNum = !_sortByNum;
        if (window.rkLastState) renderHand(window.rkLastState.s, window.rkLastState.i);
      });

      ensureActionButtons();
    },

    render: function(state, container, playerIndex, winner) {
      if (!state || !state.hands || state.hands.length === 0) return;
      window.rkLastState = { s: state, i: playerIndex };
      var hb = state.hasBroken || [];
      var isNewRk = _prevBroken && (_prevBroken.length !== hb.length || (hb.every(function(b) { return !b; }) && _prevBroken.some(Boolean)));
      if (_prevBroken === null || isNewRk) {
        _prevBroken = hb.slice();
      } else {
        if (state.requireBreak !== false) {
          for (var bi = 0; bi < hb.length; bi++) {
            if (hb[bi] && !_prevBroken[bi] && window.Motion && window.Motion.announce) {
              var brkWho = bi === playerIndex ? _t('mp_you') : (window.getPlayerName ? window.getPlayerName(bi) : (_t('rk_player_prefix') + ' ' + (bi + 1)));
              window.Motion.announce(_tf('rk_ann_break', brkWho), { icon: '🧊', tone: 'gain' });
            }
          }
        }
        _prevBroken = hb.slice();
      }
      renderOpponents(state, playerIndex);
      if (state.phase === 'manipulate' && state.currentPlayer === playerIndex) {
        renderManipulate(state, playerIndex);
      } else {
        _manipInit = false; // leaving manipulate; reseed next time
        _manipHistory = [];
        renderInfo(state, playerIndex);
        renderTable(state, playerIndex);
        renderHand(state, playerIndex);
        renderActions(state, playerIndex);
      }
      renderStatus(state, playerIndex);
      announceDrawn(state, playerIndex);
    }
  });

  // Popup with the tiles that just came from the pool, then a glow on them in the hand.
  // Tiles that move between the hand and the table (taking a failed meld back) are not "drawn":
  // the tracker follows every tile this player can see, so only tiles new to the whole view count.
  var drawTracker = window.Motion ? Motion.handTracker() : null;
  function collectIds(x, out) {
    if (Array.isArray(x)) x.forEach(function(v) { collectIds(v, out); });
    else if (x && typeof x === 'object') {
      if (x.id !== undefined && (x.num !== undefined || x.wild)) out.push(x.id);
      else if (Array.isArray(x.tiles)) collectIds(x.tiles, out);
    }
    return out;
  }
  function announceDrawn(state, selfIdx) {
    if (!drawTracker) return;
    var hand = state.hands[selfIdx] || [];
    var fresh = drawTracker.diff(collectIds([hand, state.table, state.workspace], []));
    var tiles = hand.filter(function(c) { return fresh.indexOf(c.id) >= 0; });
    if (tiles.length) {
      Motion.showDrawn(_t('drew_cards'), tiles.map(function(c) {
        return tileHTML(c, false).replace('class="rk-tile ', 'style="--tw:46px;--th:64px;--tf:28px;cursor:default" class="rk-tile ');
      }).join(''), tiles.map(function(c) { return 'rk:' + c.id; }));
    }
    Motion.refreshGlow(document.getElementById('rkHand'));
  }

  // ---- MANIPULATE MODE (box-based: each set is its own box; move tiles by select→target) ----
  function seedBoxes(state, selfIdx) {
    _boxes = (state.table || []).map(function(set){ return set.slice(); });
    _handBox = (state.hands[selfIdx] || []).slice();
    _sel = {};
    _manipHistory = [];
    _manipInit = true;
  }

  function snapshotManip() {
    return {
      boxes: _boxes.map(function(b) { return b.slice(); }),
      hand: _handBox.slice(),
      sel: Object.assign({}, _sel)
    };
  }

  function moveSelectedTo(target) { // target: 'hand' or a box index
    var moving = [];
    var pull = function(arr) {
      for (var i = arr.length - 1; i >= 0; i--) {
        if (_sel[arr[i].id]) { moving.unshift(arr[i]); arr.splice(i, 1); }
      }
    };
    for (var b = 0; b < _boxes.length; b++) pull(_boxes[b]);
    pull(_handBox);
    if (moving.length === 0) return false;
    if (target === 'hand') { _handBox = _handBox.concat(moving); }
    else { _boxes[target] = _boxes[target].concat(moving); }
    _sel = {};
    return true;
  }

  function renderManipulate(state, selfIdx) {
    if (!_manipInit) seedBoxes(state, selfIdx);
    var poolEl = document.getElementById('rkPoolInfo');
    if (poolEl) poolEl.textContent = _tf('rk_pool', state.pool ? state.pool.length : 0);

    var tableEl = document.getElementById('rkTable');
    if (tableEl) {
      var html = '<div class="rk-ws-label">' + _t('rk_manip_instructions') + '</div>';
      html += '<div class="rk-boxes">';
      for (var i = 0; i < _boxes.length; i++) {
        var box = _boxes[i];
        var cls = box.length === 0 ? 'empty' : (clientValidSet(box) ? 'ok' : 'bad');
        html += '<div class="rk-box ' + cls + '" data-box="' + i + '">';
        html += '<span class="rk-box-tag">' + (box.length === 0 ? _t('rk_empty') : box.length + _t('rk_tiles_suffix')) + '</span>';
        for (var t = 0; t < box.length; t++) html += tileHTML(box[t], _sel[box[t].id]);
        if (box.length === 0) html += _t('rk_drop_here');
        html += '</div>';
      }
      html += '<div class="rk-box rk-box-new" data-newbox="1">' + _t('rk_new_group') + '</div>';
      html += '</div>';
      html += '<div class="rk-ws-label" style="margin-top:10px;">' + _t('rk_manip_hand_label') + '</div>';
      html += '<div class="rk-box rk-handbox" data-hand="1">';
      for (var h = 0; h < _handBox.length; h++) html += tileHTML(_handBox[h], _sel[_handBox[h].id]);
      html += '</div>';
      tableEl.innerHTML = html;

      if (state.currentPlayer === selfIdx) {
        // tile selection
        var tiles = tableEl.querySelectorAll('.rk-tile[data-id]');
        for (var j = 0; j < tiles.length; j++) {
          (function(el, id) {
            el.addEventListener('click', function(e) {
              e.stopPropagation();
              var targetBox = el.closest('.rk-box');
              if (Object.keys(_sel).length > 0 && !_sel[id] && targetBox) {
                var target = targetBox.dataset.hand ? 'hand' : parseInt(targetBox.dataset.box, 10);
                if (target === 'hand' || !isNaN(target)) {
                  var snapTile = snapshotManip();
                  if (moveSelectedTo(target)) {
                    _manipHistory.push(snapTile);
                    renderManipulate(state, selfIdx);
                  }
                  return;
                }
              }
              if (_sel[id]) delete _sel[id]; else _sel[id] = true;
              renderManipulate(state, selfIdx);
            });
          })(tiles[j], tiles[j].dataset.id);
        }
        // box drop targets
        var boxEls = tableEl.querySelectorAll('.rk-box[data-box]');
        for (var k = 0; k < boxEls.length; k++) {
          (function(el, idx) {
            el.addEventListener('click', function() {
              var snapBox = snapshotManip();
              if (moveSelectedTo(idx)) {
                _manipHistory.push(snapBox);
                renderManipulate(state, selfIdx);
              }
            });
          })(boxEls[k], parseInt(boxEls[k].dataset.box));
        }
        var newBox = tableEl.querySelector('.rk-box-new');
        if (newBox) newBox.addEventListener('click', function() {
          var snapNew = snapshotManip();
          _boxes.push([]);
          moveSelectedTo(_boxes.length - 1);
          _manipHistory.push(snapNew);
          renderManipulate(state, selfIdx);
        });
        var handDrop = tableEl.querySelector('.rk-handbox');
        if (handDrop) handDrop.addEventListener('click', function() {
          var snapHand = snapshotManip();
          if (moveSelectedTo('hand')) {
            _manipHistory.push(snapHand);
            renderManipulate(state, selfIdx);
          }
        });
      }
    }

    var handWrap = document.getElementById('rkHandWrap');
    if (handWrap) handWrap.style.display = 'none';
    var handEl = document.getElementById('rkHand');
    if (handEl) handEl.innerHTML = '';

    var actEl = document.getElementById('rkActions');
    if (actEl) {
      var manipUndoLabel = window._pick('撤回一步', 'Undo');
      var canManipUndo = _manipHistory.length > 0;
      actEl.innerHTML =
        '<button class="btn btn-accent btn-sm" id="rkSubmitBtn">' + _t('rk_submit') + '</button>' +
        '<button class="btn btn-outline btn-sm" id="rkManipUndoBtn"' + (canManipUndo ? '' : ' disabled style="opacity:0.45"') + '>' + manipUndoLabel + '</button>' +
        '<button class="btn btn-outline btn-sm" id="rkCancelBtn">' + _t('rk_cancel') + '</button>';
      if (state.currentPlayer === selfIdx) {
        document.getElementById('rkSubmitBtn').addEventListener('click', function() {
          var groups = _boxes.filter(function(b){ return b.length > 0; });
          for (var g = 0; g < groups.length; g++) {
            if (!clientValidSet(groups[g])) { showToast(_t('rk_invalid_groups')); return; }
          }
          if (groups.length === 0) { showToast(_t('rk_min_one_group')); return; }
          // The boxes stay as they are: if the server refuses, the player goes on from here
          window.makeGameMove({ action: 'submit', groups: groups.map(function(b){ return b.slice(); }) });
        });
        document.getElementById('rkManipUndoBtn').addEventListener('click', function() {
          if (_manipHistory.length === 0) return;
          var prev = _manipHistory.pop();
          _boxes = prev.boxes;
          _handBox = prev.hand;
          _sel = prev.sel || {};
          renderManipulate(state, selfIdx);
        });
        document.getElementById('rkCancelBtn').addEventListener('click', function() {
          window.makeGameMove({ action: 'cancel' });
          _manipInit = false;
          _manipHistory = [];
        });
      }
    }
  }

  // ---- OPPONENTS ----
  function renderOpponents(state, selfIdx) {
    var el = document.getElementById('rkOpps');
    if (!el) return;
    var html = '';
    for (var i = 0; i < state.hands.length; i++) {
      if (i === selfIdx) continue;
      var count = state.hands[i] ? state.hands[i].length : 0;
      var active = i === state.currentPlayer ? ' active' : '';
      var brokenHtml = '';
      if (state.requireBreak) {
        brokenHtml = state.hasBroken && state.hasBroken[i]
          ? '<div class="rk-opp-badge">' + _t('rk_broken_badge') + '</div>'
          : '<div style="font-size:11px;color:var(--text-muted)">' + _t('rk_not_broken_badge') + '</div>';
      }
      html += '<div class="rk-opp' + active + '"><div class="rk-opp-name">' +
        (window.getPlayerName ? window.getPlayerName(i) : (_t('rk_player_prefix') + ' ' + (i + 1))) + '</div>' +
        '<div class="rk-opp-count">' + count + '</div>' + brokenHtml + '</div>';
    }
    el.innerHTML = html;
  }

  // ---- INFO BAR ----
  function renderInfo(state, selfIdx) {
    var badge = document.getElementById('rkBreakBadge');
    if (badge) {
      if (!state.requireBreak) {
        badge.style.display = 'none';
      } else {
        badge.style.display = '';
        if (state.hasBroken && state.hasBroken[selfIdx]) {
          badge.className = 'rk-break done'; badge.textContent = _t('rk_broken_done');
        } else {
          var pendingPts = (state.currentPlayer === selfIdx && state.meldPending && typeof state.meldPending.score === 'number')
            ? state.meldPending.score : 0;
          badge.className = 'rk-break need';
          if (pendingPts > 0 || state.currentPlayer === selfIdx) {
            badge.textContent = window._pick('破冰 ', 'Break ') + pendingPts + '/30';
          } else {
            badge.textContent = _t('rk_need_break');
          }
        }
      }
    }
    var pi = document.getElementById('rkPoolInfo');
    if (pi) pi.textContent = _tf('rk_pool', state.pool ? state.pool.length : 0);
  }

  // ---- TABLE RENDER ----
  // Tiles that were not on the table last time drop into place with a small bounce. The table is
  // rebuilt on every broadcast, so each tile keeps the time it landed and picks its drop up there.
  var _landed = null; // tile id -> when it landed (0: already there), null before the first render
  var LAND_MS = 320;
  function landTiles(el, state) {
    var before = _landed, now = Date.now(), n = 0;
    _landed = {};
    collectIds(state.table || [], []).forEach(function(id) {
      _landed[id] = before ? (before[id] === undefined ? now + Math.min(n++, 7) * 40 : before[id]) : 0;
    });
    if (!window.Motion || Motion.reduced()) return;
    var tiles = el.querySelectorAll('.rk-tile[data-id]');
    for (var i = 0; i < tiles.length; i++) {
      var at = _landed[tiles[i].getAttribute('data-id')];
      if (!at || now - at >= LAND_MS || typeof tiles[i].animate !== 'function') continue;
      var anim = tiles[i].animate([
        { opacity: 0, transform: 'translateY(-14px) scale(.8)' },
        { opacity: 1, transform: 'translateY(2px) scale(1.04)', offset: 0.65 },
        { opacity: 1, transform: 'none' }
      ], { duration: LAND_MS, delay: Math.max(0, at - now), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      if (now > at) anim.currentTime = now - at;
    }
  }

  function renderTable(state, selfIdx) {
    var el = document.getElementById('rkTable');
    if (!el) return;
    if (!state.table || state.table.length === 0) {
      _landed = {};
      el.innerHTML = '<div class="rk-empty">' + _t('rk_table_placeholder') + '</div>';
      return;
    }
    var isMyTurn = state.currentPlayer === selfIdx && state.winner === null;
    var selCount = Object.keys(selectedTiles).length;
    var html = '';
    for (var s = 0; s < state.table.length; s++) {
      var set = state.table[s];
      var targetClass = (_targetSet === s) ? ' sel-target' : '';
      var clickable = (isMyTurn && selCount === 1) ? ' data-set="' + s + '"' : '';
      html += '<div class="rk-table-set' + targetClass + '"' + clickable + '><span class="rk-set-idx">' + s + '</span>';
      for (var t = 0; t < set.length; t++) {
        html += tileHTML(set[t], false);
      }
      html += '</div>';
    }
    el.innerHTML = html;
    landTiles(el, state);

    // Attach click handlers for table sets (target selection for 1-tile add)
    if (isMyTurn && selCount === 1) {
      var sets = el.querySelectorAll('.rk-table-set[data-set]');
      for (var i = 0; i < sets.length; i++) {
        (function(el, idx) {
          el.addEventListener('click', function() {
            _targetSet = (_targetSet === idx) ? null : idx;
            renderTable(state, selfIdx);
            renderActions(state, selfIdx);
          });
        })(sets[i], parseInt(sets[i].dataset.set));
      }
    }
  }

  function tileHTML(tile, isSelected) {
    var cls = tile.wild ? 'rk-tile-joker' : (COLOR_CSS[tile.color] || '');
    if (isSelected) cls += ' selected';
    return '<div class="rk-tile ' + cls + '" data-id="' + tile.id + '" data-mo-key="rk:' + tile.id + '">' +
      '<div class="rk-num">' + (tile.wild ? '★' : tile.num) + '</div></div>';
  }

  // ---- HAND ----
  function renderHand(state, selfIdx) {
    var el = document.getElementById('rkHand');
    if (!el) return;
    var hand = (state.hands[selfIdx] || []).slice();
    if (_sortByNum) hand.sort(function(a, b) { return (a.wild ? 99 : a.num) - (b.wild ? 99 : b.num); });
    if (hand.length === 0) { el.innerHTML = ''; return; }
    var isMyTurn = state.currentPlayer === selfIdx && state.winner === null;
    var html = '';
    for (var i = 0; i < hand.length; i++) {
      var c = hand[i];
      var sel = selectedTiles[c.id] ? true : false;
      html += tileHTML(c, sel);
    }
    el.innerHTML = html;

    if (isMyTurn) {
      var tiles = el.children;
      for (var j = 0; j < tiles.length; j++) {
        (function(el, tile) {
          el.addEventListener('click', function() {
            if (selectedTiles[tile.id]) {
              delete selectedTiles[tile.id];
            } else {
              selectedTiles[tile.id] = true;
            }
            if (Object.keys(selectedTiles).length !== 1) _targetSet = null;
            // Re-render to update selection and table target availability
            renderHand(state, selfIdx);
            renderTable(state, selfIdx);
            renderActions(state, selfIdx);
            renderStatus(state, selfIdx);
          });
        })(tiles[j], hand[j]);
      }
    }

  }

  // ---- ACTIONS ----
  function ensureActionButtons() {
    var actions = document.getElementById('rkActions');
    if (!actions || document.getElementById('rkPlayBtn')) return;
    actions.innerHTML =
      '<button class="btn btn-primary btn-sm" id="rkPlayBtn">' + _t('rk_play') + '</button>' +
      '<button class="btn btn-outline btn-sm" id="rkUndoBtn" style="display:none" disabled>' + window._pick('撤回一步', 'Undo') + '</button>' +
      '<button class="btn btn-outline btn-sm" id="rkResetBtn" style="display:none" disabled>' + _t('rk_reset') + '</button>' +
      '<button class="btn btn-accent btn-sm" id="rkManipBtn" style="display:none">' + (window.GameIcons ? window.GameIcons.inHtml(_t('rk_manipulate')) : _t('rk_manipulate')) + '</button>' +
      '<button class="btn btn-outline btn-sm" id="rkEndTurnBtn" style="display:none">' + _t('rk_end_turn') + '</button>' +
      '<button class="btn btn-outline btn-sm" id="rkDrawBtn">' + _t('rk_draw_end') + '</button>';
    document.getElementById('rkPlayBtn').addEventListener('click', function() {
      var ids = Object.keys(selectedTiles);
      if (ids.length === 0) { showToast(_t('rk_select_tiles_first')); return; }
      var data = { tileIds: ids };
      if (ids.length === 1 && _targetSet !== null) data.targetSet = _targetSet;
      selectedTiles = {}; _targetSet = null; window.makeGameMove(data);
    });
    document.getElementById('rkUndoBtn').addEventListener('click', function() {
      selectedTiles = {};
      _targetSet = null;
      window.makeGameMove({ action: 'undo' });
    });
    document.getElementById('rkResetBtn').addEventListener('click', function() {
      selectedTiles = {};
      _targetSet = null;
      if (window.rkLastState) {
        renderTable(window.rkLastState.s, window.rkLastState.i);
        renderHand(window.rkLastState.s, window.rkLastState.i);
        renderActions(window.rkLastState.s, window.rkLastState.i);
        renderStatus(window.rkLastState.s, window.rkLastState.i);
      }
    });
    document.getElementById('rkManipBtn').addEventListener('click', function() { window.makeGameMove({ action: 'start_manipulate' }); });
    document.getElementById('rkEndTurnBtn').addEventListener('click', function() { window.makeGameMove({ endTurn: true }); });
    document.getElementById('rkDrawBtn').addEventListener('click', function() { selectedTiles = {}; _targetSet = null; window.makeGameMove({ pass: true }); });
  }

  function renderActions(state, selfIdx) {
    ensureActionButtons();
    var handWrap = document.getElementById('rkHandWrap');
    if (handWrap) handWrap.style.display = '';
    var playBtn = document.getElementById('rkPlayBtn');
    var undoBtn = document.getElementById('rkUndoBtn');
    var resetBtn = document.getElementById('rkResetBtn');
    var manipBtn = document.getElementById('rkManipBtn');
    var endBtn = document.getElementById('rkEndTurnBtn');
    var drawBtn = document.getElementById('rkDrawBtn');

    var isMyTurn = state.currentPlayer === selfIdx && state.winner === null;
    var hasPlayed = state.playedThisTurn && state.playedThisTurn[selfIdx];
    var hasTable = state.table && state.table.length > 0;
    var selCount = Object.keys(selectedTiles).length;
    var canUndo = isMyTurn && Array.isArray(state.undoStack) && state.undoStack.length > 0;

    if (playBtn) {
      playBtn.style.display = isMyTurn ? '' : 'none';
      playBtn.disabled = !isMyTurn || selCount === 0;
      playBtn.style.opacity = (isMyTurn && selCount > 0) ? '' : '0.45';
    }
    if (undoBtn) {
      undoBtn.style.display = isMyTurn ? '' : 'none';
      undoBtn.disabled = !canUndo;
      undoBtn.style.opacity = canUndo ? '' : '0.45';
      undoBtn.textContent = window._pick('撤回一步', 'Undo');
    }
    if (resetBtn) {
      resetBtn.style.display = isMyTurn ? '' : 'none';
      var hasSel = selCount > 0 || _targetSet !== null;
      resetBtn.disabled = !isMyTurn || !hasSel;
      resetBtn.style.opacity = (isMyTurn && hasSel) ? '' : '0.45';
    }
    var sortBtn = document.getElementById('rkSortBtn');
    if (sortBtn) {
      var en = window.__ACTIVE_LANG === 'en';
      sortBtn.textContent = _t('rk_sort') + ' (' + (_sortByNum ? window._pick('数字', 'Num') : window._pick('颜色', 'Color')) + ')';
    }
    var broken = state.requireBreak === false || !!(state.hasBroken && state.hasBroken[selfIdx]);
    if (manipBtn) manipBtn.style.display = (isMyTurn && hasTable && broken) ? '' : 'none';
    if (endBtn) endBtn.style.display = (isMyTurn && hasPlayed) ? '' : 'none';
    if (drawBtn) drawBtn.style.display = (isMyTurn && !hasPlayed) ? '' : 'none';

    if (drawBtn && isMyTurn) {
      drawBtn.textContent = _t('rk_draw_end');
    }
  }

  // ---- STATUS ----
  function renderStatus(state, selfIdx) {
    var el = document.getElementById('rkStatus');
    if (!el) return;
    el.classList.toggle('mine', state.winner === null && state.currentPlayer === selfIdx);
    if (state.winner !== null) {
      el.textContent = state.winner === selfIdx ? _t('rk_you_win') :
        (window.getPlayerName ? window.getPlayerName(state.winner) : (_t('rk_player_prefix') + ' ' + (state.winner + 1))) + ' ' + _t('rk_rummikub');
    } else if (state.currentPlayer === selfIdx) {
      var selIds = Object.keys(selectedTiles);
      var myHand = (state.hands && state.hands[selfIdx]) || [];
      var selTiles = selIds.map(function(id) { return myHand.find(function(t) { return t.id === id; }); }).filter(Boolean);
      var pts = clientMeldPoints(selTiles);
      if (pts === null) { // not a set yet: a joker has no value of its own
        pts = selTiles.reduce(function(sum, t) { return sum + (t.wild ? 0 : t.num); }, 0);
        if (selTiles.some(function(t) { return t.wild; })) pts += '+★';
      }
      var pendingPts = (state.meldPending && typeof state.meldPending.score === 'number') ? state.meldPending.score : 0;
      var baseTxt;
      if (state.requireBreak && state.hasBroken && !state.hasBroken[selfIdx]) {
        baseTxt = pendingPts > 0
          ? (window._pick('破冰 ', 'Break ') + pendingPts + '/30')
          : _t('rk_break_requirement');
      } else {
        baseTxt = _t('rk_turn_prompt');
      }
      el.textContent = selIds.length > 0 ? (baseTxt + ' · ' + window._pick('已选 %n 张 · %p 分', 'Selected %n (%p pts)').replace('%n', selIds.length).replace('%p', pts)) : baseTxt;
    } else {
      el.textContent = _t('rk_waiting');
    }
  }

  // The game column fills the height left below the stage header, so the felt table grows instead of leaving blank space
  function fitHeight(container) {
    var game = container.querySelector('.rk-game');
    if (!game || !window.boardFit) return;
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var fit = window.boardFit(container);
    game.style.height = Math.max(sideways ? 220 : 420, Math.floor(fit.h)) + 'px';
    game.style.width = sideways ? Math.floor(fit.w) + 'px' : ''; // #boardArea shrinks to its content
  }

  function showToast(msg) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function() { t.classList.remove('show'); }, 2000);
  }
})();
