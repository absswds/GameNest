// public/js/ui/hint.js
// "Show me a move" (server message `hint`): a bulb button for the player whose turn it is, rings on the
// board or on the cards of the suggested move, and one line that says what to do.
// Card games need nothing: cards are found by data-id. A canvas game gives its renderer
//   hintSpots(move) -> { canvas, width, at: [{ x, y, w, h }] }
// with centres and sizes in the units it draws in (`width` = the canvas width in those units),
// or { boxes: [{ left, top, width, height }] } on the page.
(function() {
  window.GNUI = window.GNUI || {};

  var BULB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.8.7 1.3 1.5 1.3 2.4h5c0-.9.5-1.7 1.3-2.4A6 6 0 0 0 12 3z"/></svg>';

  function installStyles() {
    window.injectStylesOnce('gn-hint-styles',
      '.gn-hint-btn{display:inline-flex;align-items:center;justify-content:center;min-width:36px;min-height:32px;padding:0 8px;border:0;' +
        'border-radius:20px;background:var(--bg);color:var(--text);cursor:pointer;-webkit-tap-highlight-color:transparent;' +
        'transition:opacity 150ms ease,transform 120ms ease;}' +
      '.gn-hint-btn[hidden]{display:none;}' +
      '.gn-hint-btn[disabled]{opacity:.35;cursor:default;}' +
      '.gn-hint-btn:not([disabled]):active{transform:scale(.93);}' +
      '.gn-hint-btn:focus-visible{outline:2px solid var(--accent,#c8a45c);outline-offset:2px;}' +
      '.gn-hint-btn svg{width:18px;height:18px;pointer-events:none;}' +
      '@media (max-width:560px){.gn-hint-btn{min-width:40px;min-height:40px;}}' +
      /* fullscreen: the third round button in the top left corner, after back and emotes */
      'body.gn-fs .gn-hint-btn{position:fixed;z-index:45;top:calc(env(safe-area-inset-top,0px) + 10px);left:calc(env(safe-area-inset-left,0px) + 116px);' +
        'width:44px;height:44px;padding:0;border-radius:50%;border:1px solid rgba(255,255,255,.22);background:rgba(18,20,24,.62);color:#ffe08a;}' +
      'body.gn-fs .gn-hint-btn[disabled]{display:none;}' +
      'body.gn-fs .gn-hint-btn svg{width:21px;height:21px;}' +
      '.gn-hint-ring{position:fixed;z-index:44;pointer-events:none;box-sizing:border-box;border:3px solid #ffd23f;border-radius:50%;' +
        'box-shadow:0 0 0 2px rgba(30,20,0,.55),0 0 14px 3px rgba(255,210,63,.75);}' +
      '.gn-hint-ring.is-box{border-radius:8px;}' +
      '.gn-hint-ring i{position:absolute;left:50%;top:-11px;transform:translateX(-50%);min-width:20px;height:20px;padding:0 4px;box-sizing:border-box;' +
        'border-radius:10px;background:#ffd23f;color:#2b1d00;font:700 13px/20px system-ui,sans-serif;text-align:center;}' +
      '.gn-hint-card::after{content:"";position:absolute;inset:0;border:3px solid #f0b400;border-radius:inherit;box-sizing:border-box;' +
        'background:rgba(255,210,63,.32);pointer-events:none;}' +
      '.gn-hint-say{position:fixed;z-index:46;left:50%;top:calc(env(safe-area-inset-top,0px) + 62px);transform:translateX(-50%);width:max-content;' +
        'max-width:min(420px,calc(100vw - 32px));box-sizing:border-box;padding:9px 16px;border-radius:20px;background:rgba(30,24,12,.94);color:#ffe9b0;' +
        'font-size:15px;line-height:1.4;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.35);pointer-events:none;}' +
      '.gn-hint-say small{opacity:.75;font-size:12px;margin-left:8px;white-space:nowrap;}' +
      '@media (prefers-reduced-motion:no-preference){' +
        '.gn-hint-ring{animation:gn-hint-pulse 1100ms ease-in-out infinite;}' +
        '.gn-hint-say{animation:gn-hint-in 200ms cubic-bezier(.2,0,0,1);}' +
        '@keyframes gn-hint-pulse{50%{opacity:.55;}}' +
        '@keyframes gn-hint-in{from{opacity:0;}}}');
  }

  function t(key, value) {
    var s = window._t(key);
    return value === undefined ? s : s.replace('%s', value);
  }

  // Ids of the cards or tiles a move names
  function cardIds(move) {
    var list = move.cards || move.cardIds || move.tiles || move.tileIds || [];
    [move.card, move.cardId, move.tileId].forEach(function(id) { if (typeof id === 'string') list = list.concat(id); });
    return list.filter(function(id) { return typeof id === 'string'; });
  }

  // One line for a move; null when there is nothing sensible to say
  function describe(move) {
    var kinds = { pung: 'mj_pung', kong: 'mj_kong', addkong: 'mj_kong', selfkong: 'mj_kong', chow: 'mj_chow', win: 'mj_win', pop: 'c4_mode_pop', bomb: 'c4_mode_bomb' };
    if (move.type === 'void') return t('hint_void', t('hint_suit_' + move.suit));
    if (kinds[move.type]) return t('hint_do', t(kinds[move.type]));
    if (move.type === 'wall') return t('hint_wall');
    if (move.challengeResponse) return t(move.challengeResponse === 'challenge' ? 'hint_challenge' : 'hint_accept');
    if (move.rouletteColor) return t('hint_roulette', t('uno_' + move.rouletteColor));
    if (move.uno) return t('hint_uno');
    if (cardIds(move).length) return move.chosenColor ? t('hint_color', t('uno_' + move.chosenColor)) : t('hint_cards');
    if (move.skill) return t('hint_sk_' + move.skill, t('gk_sk_' + move.skill)); // the ring marks the target, so say what the skill does to it
    if (move.from !== undefined && move.to !== undefined) return t('hint_from_to');
    if (move.to !== undefined || move.row !== undefined || move.col !== undefined) return t('hint_here');
    if (move.type === 'draw' || !Object.keys(move).length) return t('hint_draw');
    return t('hint_pass');
  }

  // opts: { ask(), renderer(), game(), offered() } -> { show(msg), sync(myTurn), clear() }
  window.GNUI.hint = function(opts) {
    installStyles();
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'gnHintBtn';
    btn.className = 'gn-hint-btn';
    btn.innerHTML = BULB;
    btn.hidden = true;
    btn.addEventListener('click', function() { if (move) clear(); else opts.ask(); });

    var move = null, marks = [], raf = 0, sayTimer = 0;

    function boxes() {
      var renderer = opts.renderer(), spots = renderer && renderer.hintSpots && renderer.hintSpots(move);
      if (spots && spots.boxes) return spots.boxes;
      if (spots) {
        var c = spots.canvas.getBoundingClientRect(), k = c.width / spots.width;
        return spots.at.map(function(s) {
          return { left: c.left + (s.x - s.w / 2) * k, top: c.top + (s.y - s.h / 2) * k, width: s.w * k, height: s.h * k, round: s.w === s.h };
        });
      }
      return [];
    }

    // Cards of a hand overlap, so the card itself gets the gold edge: a ring on top would cross its neighbours
    function litCards(on) {
      document.querySelectorAll('.gn-hint-card').forEach(function(n) { n.classList.remove('gn-hint-card'); });
      if (on) cardIds(move).forEach(function(id) {
        document.getElementById('boardArea').querySelectorAll('[data-id="' + CSS.escape(id) + '"]').forEach(function(n) { n.classList.add('gn-hint-card'); });
      });
      if (on && move.skill) document.querySelectorAll('#boardArea [data-skill="' + CSS.escape(move.skill) + '"]').forEach(function(n) { n.classList.add('gn-hint-card'); });
    }

    // The table moves under the rings (scrolling, resizing, a hand that is dealt again), so follow it
    function place() {
      if (!move) return;
      var list = boxes();
      if (move.skill && !document.querySelector('.gn-hint-card[data-skill]')) litCards(true);
      if (cardIds(move).some(function(id) { return !document.querySelector('.gn-hint-card[data-id="' + CSS.escape(id) + '"]'); })) litCards(true);
      while (marks.length > list.length) marks.pop().remove();
      list.forEach(function(b, i) {
        var m = marks[i];
        if (!m) {
          m = marks[i] = document.createElement('div');
          document.body.appendChild(m);
        }
        m.className = 'gn-hint-ring' + (b.round ? '' : ' is-box');
        var label = move.from !== undefined && move.to !== undefined ? '<i>' + (i + 1) + '</i>' : '';
        if (m.innerHTML !== label) m.innerHTML = label;
        ['left', 'top', 'width', 'height'].forEach(function(p) { m.style[p] = b[p] + 'px'; });
      });
      raf = requestAnimationFrame(place);
    }

    var say = document.createElement('div');
    say.className = 'gn-hint-say';
    say.setAttribute('role', 'status');

    function clear() {
      cancelAnimationFrame(raf);
      move = null;
      litCards(false);
      marks.forEach(function(m) { m.remove(); });
      marks = [];
      clearTimeout(sayTimer);
      say.remove();
    }

    function sync(myTurn) {
      var gate = document.getElementById('gameStage');
      btn.hidden = !opts.offered() || !!(gate && gate.classList.contains('fs-gated'));
      btn.disabled = !myTurn;
      btn.title = t('hint_btn');
      btn.setAttribute('aria-label', btn.title);
      var fs = document.body.classList.contains('gn-fs');
      var bar = document.querySelector('.game-topbar .topbar-right');
      var home = fs || !bar ? document.body : bar;
      if (btn.parentNode !== home) home.insertBefore(btn, fs ? null : home.firstChild);
    }

    return {
      sync: sync,
      clear: clear,
      show: function(msg) {
        clear();
        move = msg.move;
        say.textContent = describe(move);
        if (msg.left >= 0) {
          var small = document.createElement('small');
          small.textContent = t('hint_left', msg.left);
          say.appendChild(small);
        }
        if (window.Motion && Motion.clearTurnBanner) Motion.clearTurnBanner(); // it sits where the line goes
        document.body.appendChild(say);
        place();
        // Once read it only covers the table; without marks the line is the whole hint, so it stays
        clearTimeout(sayTimer);
        if (marks.length || document.querySelector('.gn-hint-card')) sayTimer = setTimeout(function() { say.remove(); }, 4500);
      }
    };
  };
  window.GNUI.hint.describe = describe;
})();
