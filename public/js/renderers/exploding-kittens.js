// public/js/renderers/exploding-kittens.js
// 爆炸猫 — Exploding Kittens renderer
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  function gIcon(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  var STYLES = [
    '.ek-log { font-size: 13px; font-weight: 700; min-height: 18px; color: rgba(255,255,255,.88); }',
    '.ek-log.is-bad { color: #ffb3a6; } .ek-log.is-ok { color: #a6e3bd; }',
    '.ek-piles { display: flex; gap: 18px; justify-content: center; align-items: center; }',
    '.ek-pile { width: 92px; height: 128px; border-radius: 14px; display: flex; flex-direction: column; align-items: center; justify-content: center; font-weight: 800; color: #fff; position: relative; box-sizing: border-box; }',
    '.ek-pile-back { background: linear-gradient(150deg, #2b2926, #161514); box-shadow: 0 4px 14px rgba(0,0,0,.38), inset 0 0 0 1.5px rgba(255,255,255,.18); }',
    '.ek-pile-back::before { content: ""; position: absolute; inset: 5px; border: 1px solid rgba(255,255,255,.16); border-radius: 9px; pointer-events: none; }',
    '.ek-pile-num { font-size: 28px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }',
    '.ek-pile-lbl { font-size: 12px; font-weight: 700; opacity: .86; margin-top: 4px; }',
    '.ek-discard { background: rgba(0,0,0,.22); border: 1.5px dashed rgba(255,255,255,.28); color: rgba(255,255,255,.8); }',
    '.ek-discard.has-top { border: 0; background: #fffdf8; color: var(--ek); box-shadow: 0 4px 14px rgba(0,0,0,.35); overflow: hidden; justify-content: flex-start; align-items: stretch; }',
    '.ek-discard.has-top::after { content: ""; position: absolute; inset: 3px; border: 1px solid color-mix(in srgb, var(--ek) 30%, transparent); border-radius: 10px; pointer-events: none; }',
    '.ek-disc-count { font-size: 11px; font-weight: 800; color: #3a3733; padding-bottom: 5px; text-align: center; }',
    '.ek-card, .ek-fcard { position: relative; display: flex; flex-direction: column; background: #fffdf8 !important; color: var(--ek); border: 1px solid rgba(28,27,25,.14); box-shadow: 0 2px 6px rgba(0,0,0,.22); overflow: hidden; padding: 0; justify-content: flex-start; align-items: stretch; }',
    '.ek-card { --w: 64px; width: var(--w); height: calc(var(--w) * 1.4); border-radius: 10px; cursor: pointer; flex-shrink: 0; }',
    '.ek-card::after, .ek-fcard::after { content: ""; position: absolute; inset: 3px; border: 1px solid color-mix(in srgb, var(--ek) 30%, transparent); border-radius: 7px; pointer-events: none; }',
    '.ek-card.is-dim { cursor: default; }',
    '.ek-card.ek-t-explode { background: #1f1d1b !important; color: #ff7a5c; }',
    '.ek-band { background: var(--ek); color: #fff; font-size: 11px; font-weight: 800; text-align: left; padding: 4px 5px 3px; letter-spacing: .2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.15; }',
    '.ek-ico { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; }',
    '.ek-ico svg { width: 46%; height: auto; }',
    '.ek-sub { font-size: 9.5px; font-weight: 700; color: #2b2926; line-height: 1.15; padding: 0 3px 4px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
    '.ek-t-explode .ek-sub { color: #ffb3a6; }',
    '.ek-future { display: flex; flex-direction: column; align-items: center; gap: 6px; max-width: 100%; }',
    '.ek-future-title { font-size: 12.5px; font-weight: 800; color: #f6d27e; }',
    '.ek-future-cards { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }',
    '.ek-fslot { display: flex; flex-direction: column; align-items: center; gap: 3px; }',
    '.ek-fnum { font-size: 11px; font-weight: 800; color: rgba(255,255,255,.85); }',
    '.ek-fcard { width: 62px; height: 86px; border-radius: 9px; }',
    '.ek-fcard .ek-band { font-size: 10px; text-align: center; padding: 3px 2px; }',
    '.ek-picker { display: flex; flex-direction: column; align-items: center; gap: 8px; max-width: 420px; width: 100%; }',
    '.ek-picker-title { font-size: 14px; font-weight: 800; color: #f6d27e; }',
    '.ek-picker-sub { font-size: 12px; color: rgba(255,255,255,.8); }',
    '.ek-picker-btns { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; width: 100%; }',
    '.ek-picker-btn { min-height: 40px; min-width: 72px; padding: 6px 14px; border: 0; border-radius: 12px; font-size: 13.5px; font-weight: 800; cursor: pointer; background: rgba(255,255,255,.16); color: #fff; box-shadow: inset 0 0 0 1px rgba(255,255,255,.22); }',
    '.ek-picker-btn.is-primary { background: linear-gradient(180deg, #f6d27e, #e2ab45); color: #3a2a08; box-shadow: 0 2px 6px rgba(0,0,0,.3); }',
    '.ek-picker-btn:active { transform: scale(.96); }',
    '.ek-steal { font-size: 12.5px; font-weight: 700; min-height: 16px; }',
    '.ek-steal-ico svg { width: 1.2em; height: 1.2em; vertical-align: -.25em; }',
    '.ek-steal.is-ok { color: #a6e3bd; } .ek-steal.is-bad { color: #ffb3a6; }',
    '.ek-flash { position: fixed; inset: 0; z-index: 300; pointer-events: none; background: radial-gradient(circle at 50% 50%, rgba(255,120,70,.55), rgba(192,57,43,.25) 35%, transparent 70%); animation: ekFlash .9s var(--ease, ease) forwards; }',
    '.ek-ring { position: fixed; left: 50%; top: 50%; width: 80px; height: 80px; margin: -40px 0 0 -40px; border-radius: 50%; border: 6px solid #ff6b4a; z-index: 301; pointer-events: none; animation: ekRing .8s cubic-bezier(.2,.8,.2,1) forwards; }',
    '.ek-explosion { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; z-index: 300; pointer-events: none; }',
    '@keyframes ekFlash { 0% { opacity: 0; } 15% { opacity: 1; } 100% { opacity: 0; } }',
    '@keyframes ekRing { 0% { transform: scale(.2); opacity: 1; } 100% { transform: scale(6); opacity: 0; border-width: 1px; } }',
    '@keyframes ekShake { 0%,100% { transform: translateX(0); } 20% { transform: translateX(-8px); } 40% { transform: translateX(8px); } 60% { transform: translateX(-6px); } 80% { transform: translateX(6px); } }',
    '.ek-shake { animation: ekShake .5s ease; }',
    '@media (prefers-reduced-motion: reduce) { .ek-ring { display: none; } .ek-shake { animation: none; } }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .ek-pile { width: 68px; height: 92px; border-radius: 10px; }',
    '  .ek-pile-num { font-size: 22px; } .ek-pile-lbl { font-size: 11px; }',
    '  .ek-fcard { width: 52px; height: 72px; }',
    '  .ek-band { font-size: 10px; padding: 3px 4px 2px; }',
    '  .ek-sub { font-size: 8.5px; }',
    '  .ek-picker { padding: 6px 10px; gap: 5px; }',
    '  .ct .ct-center:has(.ek-future) { flex-flow: row wrap; align-items: center; gap: 4px 18px; }',
    '  .ct .ct-center:has(.ek-future) > :not(.ek-piles):not(.ek-future) { flex: 1 0 100%; }',
    '  .ek-future { padding: 6px 10px; gap: 3px; } .ek-future-title { font-size: 11px; }',
    '}'
  ].join('\n');

  var SVG_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var CARD_SVG = {
    explode: '<circle cx="10.5" cy="14" r="6.5"/><path d="M15 9.5l2-2M17 7.5l1.2-1.2"/><path d="M19.5 3.5v1.6M21.5 5.5h-1.6M20.9 3.1l-1 1"/><path d="M7.6 12.2a3 3 0 0 1 2.4-1.6"/>',
    defuse: '<path d="M7 17 17 7"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M9 9l-3-3M15 15l3 3"/>',
    attack: '<path d="M13 2 5 13.5h6L10 22l9-12h-6z"/>',
    skip: '<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/><path d="M20 6v12"/>',
    future: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
    shuffle: '<path d="M3 7h4c4 0 6 10 10 10h4M3 17h4c1.6 0 2.8-1.6 3.8-3.5M13.2 9.5C14.2 8 15.4 7 17 7h4"/><path d="M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5"/>',
    favor: '<rect x="4" y="3.5" width="9" height="13" rx="1.5"/><path d="M13 12h7M17 9l3 3-3 3"/>',
    steal: '<rect x="4" y="3.5" width="9" height="13" rx="1.5"/><path d="M13 12h7M17 9l3 3-3 3"/>',
    nope: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>'
  };
  var CARD_NAME_KEYS = {
    explode: 'ek_card_explode', defuse: 'ek_card_defuse', attack: 'ek_card_attack',
    skip: 'ek_card_skip', future: 'ek_card_future', shuffle: 'ek_card_shuffle',
    favor: 'ek_card_steal', steal: 'ek_card_steal', nope: 'ek_card_nope'
  };
  var CARD_COLORS = {
    explode: '#c0392b', defuse: '#2c8a57', attack: '#b8552b',
    skip: '#2d6fb5', future: '#7a4fb0', shuffle: '#1f8a86',
    favor: '#b8862b', steal: '#3d4a5c', nope: '#8a2c4f'
  };
  var CARD_TIPS_ZH = {
    explode: '抽到即爆炸，需用拆除保命', defuse: '拆弹并将炸弹插回牌堆任意位置',
    attack: '跳过抽牌并让下家连摸2张', skip: '跳过本回合不抽牌',
    future: '偷看牌堆顶3张牌', shuffle: '随机洗混牌堆',
    favor: '向一名玩家索要1张牌', steal: '从一名玩家手牌中随机偷1张',
    nope: '否定打出的功能牌'
  };
  var CARD_TIPS_EN = {
    explode: 'Explodes when drawn unless defused', defuse: 'Defuse and re-insert Exploding Kitten',
    attack: 'End turn without drawing; next draws 2', skip: 'End turn without drawing',
    future: 'Peek at the top 3 cards', shuffle: 'Shuffle the draw pile',
    favor: 'Force a player to give you 1 card', steal: 'Steal 1 random card from a player',
    nope: 'Cancel an action card'
  };
  var CARD_SHORT_ZH = {
    explode: '抽到即爆', defuse: '保命拆弹', attack: '下家摸2',
    skip: '免抽1次', future: '看顶3张', shuffle: '洗混牌堆',
    favor: '索要1张', steal: '偷1张牌', nope: '否决'
  };
  var CARD_SHORT_EN = {
    explode: 'Boom!', defuse: 'Save', attack: 'Next ×2',
    skip: 'No draw', future: 'Top 3', shuffle: 'Mix deck',
    favor: 'Ask 1', steal: 'Steal 1', nope: 'Cancel'
  };
  var PLACE_OPTS = [
    [0, 'ek_place_top'], [1, 'ek_place_2nd'], [2, 'ek_place_3rd'],
    ['bottom', 'ek_place_bottom'], ['random', 'ek_place_random']
  ];

  var table = null;
  var _state = null;
  var _selfIdx = -1;
  var _pendingTargetCard = null;
  var _lastHandLen = null;
  var _lastAnimSeq = null;
  var _attackSeen;
  var _lastDiscard = null; // discard size on the previous render, null before the first
  var drawTracker = window.Motion ? window.Motion.handTracker() : null;

  function isReduced() {
    if (window.Motion && typeof window.Motion.reduced === 'function' && window.Motion.reduced()) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function cardIcon(type) {
    return SVG_OPEN + (CARD_SVG[type] || '<circle cx="12" cy="12" r="6"/>') + '</svg>';
  }

  function rawName(i) {
    if (window.getPlayerName) return window.getPlayerName(i);
    if (window._players && window._players[i] && window._players[i].name) return window._players[i].name;
    return _t('ek_player_fallback') + (i + 1);
  }

  function cardHtml(c, cls, extraAttrs) {
    var esc = window.CardTable.esc;
    var color = CARD_COLORS[c.type] || '#555';
    var name = _t(CARD_NAME_KEYS[c.type]) || c.type;
    var isEn = window.__ACTIVE_LANG === 'en';
    var tip = (isEn ? CARD_TIPS_EN[c.type] : CARD_TIPS_ZH[c.type]) || '';
    var shortSub = (isEn ? CARD_SHORT_EN[c.type] : CARD_SHORT_ZH[c.type]) || '';
    var titleAttr = tip ? ' title="' + esc(tip) + '"' : '';
    return '<div class="' + cls + ' ek-t-' + esc(c.type) + '" style="--ek:' + color + '"' + titleAttr + (extraAttrs || '') + '>' +
      '<div class="ek-band">' + esc(name) + '</div>' +
      '<div class="ek-ico">' + cardIcon(c.type) + '</div>' +
      (shortSub && cls.indexOf('ek-card') >= 0 ? '<div class="ek-sub">' + esc(shortSub) + '</div>' : '') +
    '</div>';
  }

  function owed(state, i) {
    if (!(i >= 0) || state.winner !== null || i !== state.currentPlayer || !state.alive[i]) return 0;
    return ((state.extraTurns && state.extraTurns[i]) || 0) + 1;
  }

  function maybeExplode(state) {
    var la = state.lastAction;
    if (_lastAnimSeq === null) {
      _lastAnimSeq = (la && la.seq != null) ? la.seq : (state.actionSeq != null ? state.actionSeq : 0);
      return;
    }
    if (!la || la.type !== 'explode') { _lastAnimSeq = state.actionSeq != null ? state.actionSeq : _lastAnimSeq; return; }
    if (la.seq === _lastAnimSeq) return;
    _lastAnimSeq = la.seq;
    if (isReduced()) return;
    var ov = document.createElement('div');
    ov.className = 'ek-explosion';
    ov.innerHTML = '<div class="ek-flash"></div><div class="ek-ring"></div>';
    document.body.appendChild(ov);
    var board = table && table.root;
    if (board) {
      board.classList.add('ek-shake');
      setTimeout(function() { board.classList.remove('ek-shake'); }, 600);
    }
    setTimeout(function() { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 1400);
  }

  function announceAttack(state, selfIdx) {
    var la = state.lastAction;
    var key = la && la.type === 'attack' ? la.seq : null;
    var prev = _attackSeen;
    _attackSeen = key;
    if (prev === undefined || key === null || key === prev || !window.Motion) return;
    var name = function(i) { return i === selfIdx ? _t('ek_you') : rawName(i); };
    var n = owed(state, la.target);
    window.Motion.announce(_tf('ek_ann_attack', name(la.player), name(la.target)), {
      icon: '⚡',
      tone: la.target === selfIdx ? 'warn' : 'info',
      sub: n > 1 ? _tf(la.target === selfIdx ? 'ek_owe_you_n' : 'ek_owe_n', n) : ''
    });
  }

  function announceDrawn(state, selfIdx) {
    if (!drawTracker || !(selfIdx >= 0)) return;
    var hand = state.hands[selfIdx] || [];
    var fresh = drawTracker.diff(hand.map(function(c) { return c.id; }));
    var cards = hand.filter(function(c) { return fresh.indexOf(c.id) >= 0 && c.type !== 'explode'; });
    if (cards.length) {
      var la = state.lastAction;
      var drew = la && la.type === 'draw' && la.player === selfIdx;
      window.Motion.showDrawn(
        _t(drew ? 'drew_cards' : 'got_cards'),
        cards.map(function(c) { return cardHtml(c, 'ek-card', ''); }).join(''),
        cards.map(function(c) { return 'ek:' + c.id; })
      );
    }
    window.Motion.refreshGlow(table.handEl);
  }

  function actionLogHtml(state, selfIdx) {
    var la = state.lastAction;
    if (!la) return '';
    var esc = window.CardTable.esc;
    var who = la.player === selfIdx ? _t('ek_you') : rawName(la.player);
    var msg = '';
    var cls = 'ek-log';
    switch (la.type) {
      case 'explode': msg = _tf('ek_msg_explode', who); cls += ' is-bad'; break;
      case 'defuse': msg = _tf('ek_msg_defuse', who); cls += ' is-ok'; break;
      case 'skip': msg = _tf('ek_msg_skip', who); break;
      case 'attack':
        var tgt = (la.target != null && la.target !== la.player) ? rawName(la.target) : _t('ek_next_player');
        msg = _tf('ek_msg_attack', who, tgt); cls += ' is-bad'; break;
      case 'future': msg = _tf('ek_msg_future', who); break;
      case 'shuffle': msg = _tf('ek_msg_shuffle', who); break;
      case 'favor':
      case 'steal': msg = _tf('ek_msg_steal', who); break;
      case 'draw': msg = _tf('ek_msg_draw', who); break;
      default: msg = '';
    }
    return msg ? '<div class="' + cls + '">' + esc(msg) + '</div>' : '';
  }

  function renderSeats(state, selfIdx) {
    window.CardTable.me(table, selfIdx, selfIdx >= 0 && !state.alive[selfIdx]);
    var order = window.CardTable.order(state.hands.length, selfIdx);
    window.CardTable.seats(table, order.map(function(i) {
      var alive = !!state.alive[i];
      var owe = owed(state, i);
      var tag = '';
      var tagKind = '';
      if (!alive) {
        tag = (_t('ek_dead_indicator') || '💀').trim();
        tagKind = 'red';
      } else if (owe > 1) {
        tag = _tf('ek_owe_n', owe);
        tagKind = 'gold';
      }
      return {
        index: i,
        count: state.hands[i] ? state.hands[i].length : 0,
        active: i === state.currentPlayer && state.winner === null && alive,
        out: !alive,
        tag: tag,
        tagKind: tagKind
      };
    }));
  }

  function renderCenter(state, selfIdx) {
    var esc = window.CardTable.esc;
    var parts = [];
    var logHtml = actionLogHtml(state, selfIdx);
    if (logHtml) parts.push(logHtml);

    var isPlace = selfIdx >= 0 && state.phase === 'place' && state.currentPlayer === selfIdx && state.winner === null;
    var isTargetPick = selfIdx >= 0 && _pendingTargetCard && state.phase === 'play' && state.currentPlayer === selfIdx && state.winner === null;

    if (isPlace) {
      var len = state.deck ? state.deck.length : 0;
      var pBtns = '';
      PLACE_OPTS.forEach(function(o) {
        if (typeof o[0] === 'number' && o[0] >= len) return;
        pBtns += '<button class="ek-picker-btn' + (o[0] === 'random' ? ' is-primary' : '') + '" data-pos="' + o[0] + '">' + esc(_t(o[1])) + '</button>';
      });
      parts.push('<div class="ct-panel ek-picker" id="ekPlacePicker">' +
        '<div class="ek-picker-title">' + esc(_t('ek_place_title')) + '</div>' +
        '<div class="ek-picker-sub">' + esc(_tf('ek_place_sub', len)) + '</div>' +
        '<div class="ek-picker-btns">' + pBtns + '</div></div>');
    } else if (isTargetPick) {
      var alive = [];
      state.alive.forEach(function(a, i) { if (a && i !== selfIdx) alive.push(i); });
      var verb = _pendingTargetCard.type === 'attack' ? _t('ek_target_attack_verb') : _t('ek_target_steal_verb');
      var tBtns = alive.map(function(i) {
        return '<button class="ek-picker-btn is-primary" data-target="' + i + '">' + esc(rawName(i)) + '</button>';
      }).join('');
      tBtns += '<button class="ek-picker-btn" id="ekTargetCancel">' + esc(_t('ek_cancel')) + '</button>';
      parts.push('<div class="ct-panel ek-picker" id="ekTargetPicker">' +
        '<div class="ek-picker-title">' + esc(verb + _t('ek_target_prompt')) + '</div>' +
        '<div class="ek-picker-btns">' + tBtns + '</div></div>');
    } else {
      var deckLen = state.deck ? state.deck.length : 0;
      var disc = state.discard || [];
      var discHtml;
      if (disc.length > 0) {
        var top = disc[disc.length - 1];
        var topColor = CARD_COLORS[top.type] || '#555';
        var topName = _t(CARD_NAME_KEYS[top.type]) || top.type;
        discHtml = '<div class="ek-pile ek-discard has-top" style="--ek:' + topColor + '">' +
          '<div class="ek-band" style="text-align:center;">' + esc(topName) + '</div>' +
          '<div class="ek-ico">' + cardIcon(top.type) + '</div>' +
          '<div class="ek-disc-count">' + disc.length + ' ' + esc(_t('ek_discard')) + '</div>' +
        '</div>';
      } else {
        discHtml = '<div class="ek-pile ek-discard"><span class="ek-pile-num">0</span><span class="ek-pile-lbl">' + esc(_t('ek_discard')) + '</span></div>';
      }
      parts.push('<div class="ek-piles">' +
        '<div class="ek-pile ek-pile-back" id="ekDrawPile"><span class="ek-pile-num" id="ekDrawCount">' + deckLen + '</span><span class="ek-pile-lbl">' + esc(_t('ek_draw_pile')) + '</span></div>' +
        discHtml +
      '</div>');
    }

    if (selfIdx >= 0 && state.peekedCards && state.currentPlayer === selfIdx && state.phase === 'play') {
      var fCards = '';
      for (var i = 0; i < state.peekedCards.length; i++) {
        fCards += '<div class="ek-fslot"><span class="ek-fnum">' + (i + 1) + '</span>' + cardHtml(state.peekedCards[i], 'ek-fcard', '') + '</div>';
      }
      parts.push('<div class="ct-panel ek-future" id="ekFuture">' +
        '<div class="ek-future-title">' + esc(_tf('ek_future_title', state.peekedCards.length)) + '</div>' +
        '<div class="ek-future-cards">' + fCards + '</div>' +
      '</div>');
    }

    if (selfIdx >= 0 && state.lastSteal) {
      var ls = state.lastSteal;
      var cName = _t(CARD_NAME_KEYS[ls.cardType]) || ls.cardType;
      var cIco = '<i class="ek-steal-ico">' + cardIcon(ls.cardType) + '</i> ';
      if (ls.stealer === selfIdx) {
        parts.push('<div class="ek-steal is-ok">' + esc(_tf('ek_msg_stolen_you', '\u0001' + cName)).replace('\u0001', cIco) + '</div>');
      } else if (ls.victim === selfIdx) {
        parts.push('<div class="ek-steal is-bad">' + esc(_tf('ek_msg_stolen_victim', '\u0001' + cName)).replace('\u0001', cIco) + '</div>');
      }
    }

    window.CardTable.setHtml(table.center, window.CardTable.art(parts.join('')));
    var discSize = (state.discard || []).length;
    var act = state.lastAction;
    if (_lastDiscard !== null && discSize > _lastDiscard && act && act.player >= 0 && act.type !== 'explode') {
      window.CardTable.flyIn(table, table.center.querySelector('.ek-discard.has-top'), discSize, act.player, { cards: [state.discard[discSize - 1]] });
    } else {
      window.CardTable.keepFlying(table, table.center.querySelector('.ek-discard.has-top'), discSize);
    }
    _lastDiscard = discSize;
    table.center.querySelectorAll('[data-pos]').forEach(function(el) {
      if (el._ekBound) return;
      el._ekBound = true;
      el.addEventListener('click', function() { window._ekPlace(el.getAttribute('data-pos')); });
    });
    table.center.querySelectorAll('[data-target]').forEach(function(el) {
      if (el._ekBound) return;
      el._ekBound = true;
      el.addEventListener('click', function() {
        window._ekPickTarget(parseInt(el.getAttribute('data-target'), 10));
      });
    });
    var cancelBtn = table.center.querySelector('#ekTargetCancel');
    if (cancelBtn && !cancelBtn._ekBound) {
      cancelBtn._ekBound = true;
      cancelBtn.addEventListener('click', function() { window._ekCancelTarget(); });
    }
  }

  function renderStatus(state, selfIdx) {
    var esc = window.CardTable.esc;
    var html = '';
    var mine = false;
    var n = owed(state, selfIdx);

    if (state.winner !== null) {
      if (selfIdx >= 0 && state.winner === selfIdx) html = '<span class="ok">' + esc(_t('ek_you_win')) + '</span>';
      else html = gIcon('trophy') + ' ' + esc(rawName(state.winner) + _t('ek_player_wins'));
    } else if (selfIdx >= 0 && !state.alive[selfIdx]) {
      html = '<span class="bad">' + esc(_t('ek_you_eliminated')) + '</span>';
    } else if (state.phase === 'place') {
      mine = selfIdx >= 0 && state.currentPlayer === selfIdx;
      html = mine ? esc(_t('ek_place_title')) : esc(_tf('ek_placing', rawName(state.currentPlayer)));
    } else if (selfIdx >= 0 && state.currentPlayer === selfIdx) {
      mine = true;
      html = esc(state.phase === 'play' ? _t('ek_play_or_skip') : _t('ek_please_draw'));
      if (n > 1) html += ' · <strong>' + esc(_tf('ek_owe_you_n', n)) + '</strong>';
    } else {
      html = window.CardTable.turnText(state, selfIdx);
    }

    window.CardTable.status(table, html, mine);
  }

  function renderHand(state, selfIdx) {
    if (!(selfIdx >= 0)) {
      _lastHandLen = null;
      window.CardTable.hand(table, []);
      return;
    }
    var hand = state.hands[selfIdx] || [];
    var isMyTurn = state.currentPlayer === selfIdx && state.alive[selfIdx] && state.winner === null;
    var inPlay = state.phase === 'play' && isMyTurn;
    var deal = _lastHandLen !== null && hand.length > _lastHandLen + 2 && !isReduced();
    _lastHandLen = hand.length;

    window.CardTable.hand(table, hand, {
      deal: deal,
      render: function(c, idx) {
        var escId = window.CardTable.esc(c.id);
        var cls = 'pc-card ek-card' + (inPlay ? ' pc-selectable' : ' is-dim');
        return cardHtml(c, cls, ' data-id="' + escId + '" data-mo-key="ek:' + escId + '" style="--i:' + idx + '"');
      }
    });
    table.handEl.querySelectorAll('.ek-card').forEach(function(el) {
      if (el._ekBound) return;
      el._ekBound = true;
      el.addEventListener('click', function() {
        window._ekPlayCard(el.getAttribute('data-id'));
      });
    });
  }

  function renderActions(state, selfIdx) {
    if (!(selfIdx >= 0) || state.winner !== null) {
      window.CardTable.setHtml(table.actions, '');
      return;
    }
    var isMyTurn = state.currentPlayer === selfIdx && state.alive[selfIdx];
    if (isMyTurn && (state.phase === 'draw' || state.phase === 'play')) {
      window.CardTable.setHtml(table.actions,
        '<button class="btn ct-primary" id="ekDrawBtn">' + window.CardTable.esc(_t('ek_draw')) + '</button>');
      var drawBtn = table.actions.querySelector('#ekDrawBtn');
      if (drawBtn && !drawBtn._ekBound) {
        drawBtn._ekBound = true;
        drawBtn.addEventListener('click', function() { window._ekDraw(); });
      }
    } else {
      window.CardTable.setHtml(table.actions, '');
    }
  }

  window._ekPlayCard = function(cardId) {
    if (!_state || !(_selfIdx >= 0)) return;
    var isMyTurn = _state.currentPlayer === _selfIdx && _state.alive[_selfIdx] && _state.winner === null;
    var inPlay = _state.phase === 'play' && isMyTurn;
    if (!inPlay) { showToast(_t('ek_toast_not_turn')); return; }
    var hand = _state.hands[_selfIdx] || [];
    var card = null;
    for (var i = 0; i < hand.length; i++) {
      if (hand[i].id === cardId) { card = hand[i]; break; }
    }
    if (!card) return;
    if (card.type === 'steal' || card.type === 'favor' || card.type === 'attack') {
      var alive = [];
      _state.alive.forEach(function(a, i) { if (a && i !== _selfIdx) alive.push(i); });
      var noTargetMsg = card.type === 'attack' ? _t('ek_toast_no_attack_target') : _t('ek_toast_no_steal_target');
      if (alive.length === 0) {
        showToast(noTargetMsg);
      } else if (alive.length === 1) {
        _pendingTargetCard = null;
        window.makeGameMove({ cardId: card.id, targetPlayer: alive[0] });
      } else {
        _pendingTargetCard = card;
        renderCenter(_state, _selfIdx);
      }
      return;
    }
    _pendingTargetCard = null;
    window.makeGameMove({ cardId: card.id });
  };

  window._ekPickTarget = function(targetIdx) {
    if (!_pendingTargetCard) return;
    var cardId = _pendingTargetCard.id;
    _pendingTargetCard = null;
    window.makeGameMove({ cardId: cardId, targetPlayer: targetIdx });
  };

  window._ekCancelTarget = function() {
    _pendingTargetCard = null;
    if (_state && table) renderCenter(_state, _selfIdx);
  };

  window._ekPlace = function(v) {
    window.makeGameMove({ position: /^\d+$/.test(String(v)) ? parseInt(v, 10) : v });
  };

  window._ekDraw = function() {
    _pendingTargetCard = null;
    window.makeGameMove({ draw: true });
  };

  function showToast(msg) {
    if (window.showToast) { window.showToast(msg); return; }
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function() { t.classList.remove('show'); }, 1800);
  }

  window.gameRenderers.set('exploding-kittens', {
    init: function(container) {
      window.injectStylesOnce('ekStyles', STYLES);
      if (drawTracker) drawTracker.reset();
      _attackSeen = undefined;
      _lastDiscard = null;
      _state = null;
      _selfIdx = -1;
      _pendingTargetCard = null;
      _lastHandLen = null;
      _lastAnimSeq = null;
      table = window.CardTable.mount(container, { theme: 'navy', id: 'ekWrap', keepActions: true });
    },

    render: function(state, container, playerIndex, winner) {
      if (!state || !state.hands || state.hands.length === 0) return;
      if (!table) this.init(container);
      var selfIdx = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
      _state = state;
      _selfIdx = selfIdx;
      if (state.phase !== 'play' || state.currentPlayer !== selfIdx || state.winner !== null) {
        _pendingTargetCard = null;
      }

      renderSeats(state, selfIdx);
      renderCenter(state, selfIdx);
      renderStatus(state, selfIdx);
      renderHand(state, selfIdx);
      renderActions(state, selfIdx);
      announceDrawn(state, selfIdx);
      announceAttack(state, selfIdx);
      maybeExplode(state);
    }
  });
})();
