// public/js/ui/emotes.js
// Shell-level quick emotes and short phrases (button, GNUI.sheet picker, floating bubbles, mute toggle).
(function() {
  window.GNUI = window.GNUI || {};

  var COOLDOWN_MS = 1500;
  var BUBBLE_MS = 2500;
  var FADE_OUT_MS = 260;
  var MAX_VISIBLE = 3;
  var MUTE_STORAGE_KEY = 'gn_emote_muted';

  var EMOJIS = [
    { id: 'e_laugh', emoji: '😂' },
    { id: 'e_clap', emoji: '👏' },
    { id: 'e_thumbsup', emoji: '👍' },
    { id: 'e_sweat', emoji: '😅' },
    { id: 'e_fire', emoji: '🔥' },
    { id: 'e_think', emoji: '🤔' },
    { id: 'e_heart', emoji: '❤️' },
    { id: 'e_cry', emoji: '😭' }
  ];

  var PHRASES = [
    { id: 'p_good_hand', key: 'emote_p_good_hand', fallback: 'Nice hand!' },
    { id: 'p_hurry', key: 'emote_p_hurry', fallback: 'Hurry up!' },
    { id: 'p_wait', key: 'emote_p_wait', fallback: 'Wait for me' },
    { id: 'p_rematch', key: 'emote_p_rematch', fallback: 'Play again!' },
    { id: 'p_nice', key: 'emote_p_nice', fallback: 'Well played!' },
    { id: 'p_haha', key: 'emote_p_haha', fallback: 'Hahaha' },
    { id: 'p_oops', key: 'emote_p_oops', fallback: 'Oops!' },
    { id: 'p_thanks', key: 'emote_p_thanks', fallback: 'Thanks!' }
  ];

  var EMOTE_MAP = {};
  EMOJIS.forEach(function(item) {
    EMOTE_MAP[item.id] = { kind: 'emoji', emoji: item.emoji };
  });
  PHRASES.forEach(function(item) {
    EMOTE_MAP[item.id] = { kind: 'phrase', key: item.key, fallback: item.fallback };
  });

  window.GNUI.EMOTES = {
    EMOJIS: EMOJIS,
    PHRASES: PHRASES,
    ALL_IDS: Object.keys(EMOTE_MAP)
  };

  function tr(key, fallback) {
    if (typeof window._t === 'function') {
      var val = window._t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function isReducedMotion() {
    if (window.Motion && typeof window.Motion.reduced === 'function') {
      return window.Motion.reduced();
    }
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function readMuted() {
    try {
      return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function writeMuted(muted) {
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch (e) {}
  }

  function installStyles() {
    if (typeof window.injectStylesOnce !== 'function') return;
    window.injectStylesOnce('gn-emote-styles',
      '.gn-emote-btn{' +
        'position:fixed;z-index:38;' +
        'left:calc(env(safe-area-inset-left, 0px) + 12px);' +
        'bottom:calc(env(safe-area-inset-bottom, 0px) + 74px);' +
        'width:44px;height:44px;padding:0;border-radius:50%;' +
        'border:1px solid var(--border, rgba(0,0,0,0.12));' +
        'background:var(--surface, rgba(255,255,255,0.92));' +
        'color:var(--text, #1a1a1a);' +
        'box-shadow:0 4px 14px rgba(0,0,0,0.14);' +
        'backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);' +
        'display:inline-flex;align-items:center;justify-content:center;' +
        'cursor:pointer;-webkit-tap-highlight-color:transparent;' +
        'transition:transform 120ms ease,opacity 150ms ease,background 150ms ease;' +
      '}' +
      '.gn-emote-btn[hidden]{display:none !important;}' +
      '.gn-emote-btn:active{transform:scale(0.93);}' +
      '.gn-emote-btn:focus-visible{outline:2px solid var(--accent, #c8a45c);outline-offset:2px;}' +
      '.gn-emote-btn.is-muted{opacity:0.74;}' +
      '.gn-emote-btn svg{width:21px;height:21px;display:block;pointer-events:none;}' +
      '@media(hover:hover){.gn-emote-btn:hover{transform:scale(1.05);}}' +
      '@media(orientation:landscape) and (max-height:540px){' +
        '.gn-emote-btn{bottom:calc(env(safe-area-inset-bottom, 0px) + 12px);}' +
      '}' +
      ':root[data-theme="dark"] .gn-emote-btn{' +
        'background:rgba(34,37,44,0.9);color:#f5f5f7;' +
        'border-color:rgba(255,255,255,0.14);box-shadow:0 4px 16px rgba(0,0,0,0.4);' +
      '}' +
      /* Outside fullscreen the button sits in the top bar next to the menu, so it never covers game controls */
      '.gn-emote-btn.is-in-topbar{position:static;width:auto;height:auto;min-width:36px;min-height:32px;padding:0 8px;' +
        'border:0;border-radius:20px;background:var(--bg);box-shadow:none;display:inline-flex;align-items:center;justify-content:center;}' +
      '.gn-emote-btn.is-in-topbar svg{width:18px;height:18px;}' +
      '@media (max-width: 560px){.gn-emote-btn.is-in-topbar{min-width:40px;min-height:40px;}}' +
      'body.gn-fs .gn-emote-btn{display:none;}' +
      'body.gn-fs .gn-emote-btn.is-fs-top{' +
        'display:inline-flex;z-index:45;' +
        'bottom:auto;top:calc(env(safe-area-inset-top, 0px) + 10px);' +
        'left:calc(env(safe-area-inset-left, 0px) + 64px);' +
        'width:44px;height:44px;' +
        'border:1px solid rgba(255,255,255,0.22);' +
        'background:rgba(18,20,24,0.62);color:#fff;' +
        'box-shadow:0 4px 14px rgba(0,0,0,0.28);' +
      '}' +
      'body.gn-fs .gn-emote-btn.is-fs-top:active{background:rgba(18,20,24,0.8);}' +

      '.gn-emote-sheet-wrap{display:flex;flex-direction:column;gap:12px;padding-bottom:2px;}' +
      '.gn-emote-section-label{font-size:12px;font-weight:700;color:var(--text-muted, #888);margin-bottom:6px;}' +
      '.gn-emote-emoji-grid{display:grid;grid-template-columns:repeat(4, minmax(0, 1fr));gap:8px;}' +
      '.gn-emote-phrase-grid{display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:8px;}' +
      '@media(min-width:480px){.gn-emote-phrase-grid{grid-template-columns:repeat(4, minmax(0, 1fr));}}' +
      '.gn-emote-emoji-btn,.gn-emote-phrase-btn{' +
        'border:1px solid var(--border, #e5e5e5);' +
        'background:var(--bg, #f7f7f7);color:var(--text, #1a1a1a);' +
        'border-radius:14px;cursor:pointer;' +
        'display:inline-flex;align-items:center;justify-content:center;' +
        '-webkit-tap-highlight-color:transparent;' +
        'transition:transform 100ms ease,background 120ms ease,opacity 120ms ease;' +
      '}' +
      '.gn-emote-emoji-btn{min-height:46px;font-size:24px;line-height:1;padding:4px;}' +
      '.gn-emote-phrase-btn{min-height:44px;padding:8px 10px;font-size:13px;font-weight:700;line-height:1.25;text-align:center;word-break:keep-all;overflow-wrap:anywhere;}' +
      '.gn-emote-emoji-btn:active,.gn-emote-phrase-btn:active{transform:scale(0.96);}' +
      '.gn-emote-emoji-btn.is-cooling,.gn-emote-phrase-btn.is-cooling{opacity:0.5;cursor:default;}' +
      '.gn-emote-emoji-btn:focus-visible,.gn-emote-phrase-btn:focus-visible,.gn-emote-mute-row:focus-visible{outline:2px solid var(--accent, #c8a45c);outline-offset:2px;}' +
      '.gn-emote-cooldown{font-size:12px;font-weight:600;color:var(--text-muted, #888);text-align:center;min-height:16px;}' +
      '.gn-emote-cooldown[hidden]{display:none;}' +
      '.gn-emote-mute-row{' +
        'width:100%;min-height:46px;padding:10px 14px;border-radius:14px;' +
        'border:1px solid var(--border, #e5e5e5);' +
        'background:var(--bg, #f7f7f7);color:var(--text, #1a1a1a);' +
        'display:flex;align-items:center;justify-content:space-between;gap:12px;' +
        'font-size:14px;font-weight:700;cursor:pointer;-webkit-tap-highlight-color:transparent;' +
      '}' +
      '.gn-emote-switch{' +
        'position:relative;flex:0 0 auto;width:44px;height:26px;border-radius:999px;' +
        'background:rgba(120,120,128,0.32);transition:background 160ms ease;' +
      '}' +
      '.gn-emote-switch-thumb{' +
        'position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;' +
        'background:#fff;box-shadow:0 1px 4px rgba(0,0,0,0.22);transition:transform 160ms ease;' +
      '}' +
      '.gn-emote-mute-row[aria-checked="true"] .gn-emote-switch{background:var(--accent, #c8a45c);}' +
      '.gn-emote-mute-row[aria-checked="true"] .gn-emote-switch-thumb{transform:translateX(18px);}' +
      ':root[data-theme="dark"] .gn-emote-emoji-btn,' +
      ':root[data-theme="dark"] .gn-emote-phrase-btn,' +
      ':root[data-theme="dark"] .gn-emote-mute-row{' +
        'background:var(--lb-surface-2, #22252c);border-color:rgba(255,255,255,0.1);color:var(--lb-text, #f5f5f7);' +
      '}' +

      '.gn-emote-top-dock{' +
        'position:fixed;left:50%;transform:translateX(-50%);' +
        'top:calc(env(safe-area-inset-top, 0px) + 56px);z-index:65;' +
        'display:flex;flex-direction:column;align-items:center;gap:6px;' +
        'pointer-events:none;max-width:calc(100vw - 32px);' +
      '}' +
      'body.gn-fs .gn-emote-top-dock{' +
        'top:calc(env(safe-area-inset-top, 0px) + 12px);max-width:calc(100vw - 144px);' +
      '}' +
      '.gn-emote-bubble{' +
        'display:inline-flex;align-items:center;gap:6px;' +
        'padding:6px 12px;border-radius:999px;' +
        'background:var(--surface, #fff);color:var(--text, #1a1a1a);' +
        'border:1px solid var(--border, rgba(0,0,0,0.1));' +
        'box-shadow:0 6px 20px rgba(0,0,0,0.16);' +
        'font-size:13px;font-weight:700;line-height:1.25;' +
        'max-width:min(240px, calc(100vw - 24px));' +
        'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' +
        'pointer-events:none;user-select:none;' +
      '}' +
      '.gn-emote-bubble.is-chip{position:fixed;z-index:65;transform:translateX(-50%);}' +
      '.gn-emote-bubble-name{' +
        'font-size:12px;font-weight:600;opacity:0.72;max-width:90px;' +
        'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex-shrink:0;' +
      '}' +
      '.gn-emote-bubble-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '.gn-emote-bubble-text.is-emoji{font-size:20px;line-height:1.1;}' +
      ':root[data-theme="dark"] .gn-emote-bubble,body.gn-fs .gn-emote-bubble{' +
        'background:rgba(24,26,31,0.92);color:#f5f5f7;' +
        'border-color:rgba(255,255,255,0.18);box-shadow:0 8px 24px rgba(0,0,0,0.42);' +
      '}' +
      '@media(prefers-reduced-motion:reduce){' +
        '.gn-emote-btn,.gn-emote-btn:active,.gn-emote-emoji-btn,.gn-emote-phrase-btn,' +
        '.gn-emote-emoji-btn:active,.gn-emote-phrase-btn:active,.gn-emote-switch,.gn-emote-switch-thumb{' +
          'transition:none !important;animation:none !important;transform:none !important;' +
        '}' +
      '}'
    );
  }

  function createEmotes(opts) {
    opts = opts || {};
    installStyles();

    var joined = false;
    var muted = readMuted();
    var cooldownUntil = 0;
    var cooldownTimer = null;
    var activeBubbles = [];
    var sheet = null;
    var topDock = null;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'gnEmoteBtn';
    btn.className = 'gn-emote-btn' + (muted ? ' is-muted' : '');
    btn.hidden = true;
    btn.setAttribute('aria-label', tr('emote_btn_label', 'Emotes and quick phrases'));
    btn.title = tr('emote_btn_label', 'Emotes and quick phrases');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="9"/>' +
        '<path d="M8.5 14.5c1 1.5 2.4 2.2 3.5 2.2s2.5-.7 3.5-2.2"/>' +
        '<circle cx="9.2" cy="9.8" r="0.9" fill="currentColor" stroke="none"/>' +
        '<circle cx="14.8" cy="9.8" r="0.9" fill="currentColor" stroke="none"/>' +
      '</svg>';
    document.body.appendChild(btn);

    function ensureTopDock() {
      if (topDock && topDock.parentNode) return topDock;
      topDock = document.createElement('div');
      topDock.className = 'gn-emote-top-dock';
      topDock.setAttribute('aria-live', 'polite');
      document.body.appendChild(topDock);
      return topDock;
    }

    function hasTopLeftFsSpace(exitRect) {
      var game = typeof opts.getGame === 'function' ? opts.getGame() : '';
      if (game === 'pool' || game === 'bubblegulp') return false;

      var slotLeft = exitRect.right + 8;
      var slotTop = exitRect.top;
      var slotRight = slotLeft + 44;
      var slotBottom = slotTop + 44;
      if (slotRight > (window.innerWidth || 0) - 16) return false;

      var stage = document.getElementById('gameStage');
      if (!stage) return true;
      var vw = window.innerWidth || 1;
      var vh = window.innerHeight || 1;
      var nodes = stage.querySelectorAll('*');
      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        if (node.id === 'gnEmoteBtn') continue;
        var tag = node.tagName;
        if (tag === 'CANVAS' || tag === 'SVG' || tag === 'PATH' || tag === 'CIRCLE' || tag === 'RECT' || tag === 'LINE') continue;
        var st = window.getComputedStyle(node);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
        var forceCheck = node.classList && (node.classList.contains('mj-fs-wild-badge') || node.classList.contains('pool-fs-top'));
        if (st.pointerEvents === 'none' && !forceCheck) continue;
        var r = node.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.width > vw * 0.55 || r.height > vh * 0.55) continue;
        if (node.children.length > 0 && st.backgroundColor === 'rgba(0, 0, 0, 0)' && st.borderTopWidth === '0px') continue;
        if (r.left < slotRight + 4 && r.right > slotLeft - 4 && r.top < slotBottom + 4 && r.bottom > slotTop - 4) {
          return false;
        }
      }
      return true;
    }

    function syncLayout() {
      var label = tr('emote_btn_label', 'Emotes and quick phrases');
      btn.setAttribute('aria-label', label);
      btn.title = label;
      btn.classList.toggle('is-muted', muted);

      var stage = document.getElementById('gameStage');
      var fsGated = !!(stage && stage.classList.contains('fs-gated'));
      if (!joined || fsGated) {
        btn.hidden = true;
        btn.classList.remove('is-fs-top');
        return;
      }

      var inFs = !!(document.body && document.body.classList.contains('gn-fs'));
      if (!inFs) {
        btn.classList.remove('is-fs-top');
        var bar = document.querySelector('.game-topbar .topbar-right');
        if (bar) {
          var menu = document.getElementById('gameMenuBtn');
          if (btn.parentNode !== bar) bar.insertBefore(btn, menu && menu.parentNode === bar ? menu : bar.firstChild);
          btn.classList.add('is-in-topbar');
        }
        btn.hidden = false;
        return;
      }
      if (btn.parentNode !== document.body) document.body.appendChild(btn);
      btn.classList.remove('is-in-topbar');

      var fsExit = document.getElementById('fsExitBtn');
      var exitRect = fsExit ? fsExit.getBoundingClientRect() : null;
      var ok = !!(exitRect && exitRect.width > 0 && hasTopLeftFsSpace(exitRect));
      btn.classList.toggle('is-fs-top', ok);
      btn.hidden = !ok;
    }

    function syncCooldownUI() {
      if (!sheet || !sheet.isOpen()) return;
      var cooling = Date.now() < cooldownUntil;
      var buttons = sheet.bodyEl.querySelectorAll('.gn-emote-emoji-btn, .gn-emote-phrase-btn');
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].classList.toggle('is-cooling', cooling);
      }
      var hintEl = sheet.bodyEl.querySelector('.gn-emote-cooldown');
      if (hintEl && !cooling) hintEl.hidden = true;
    }

    function armCooldown() {
      cooldownUntil = Date.now() + COOLDOWN_MS;
      clearTimeout(cooldownTimer);
      cooldownTimer = setTimeout(function() {
        cooldownTimer = null;
        syncCooldownUI();
      }, COOLDOWN_MS + 20);
      syncCooldownUI();
    }

    function buildSheetContent() {
      var wrap = document.createElement('div');
      wrap.className = 'gn-emote-sheet-wrap';

      var emojiSec = document.createElement('div');
      var emojiLbl = document.createElement('div');
      emojiLbl.className = 'gn-emote-section-label';
      emojiLbl.textContent = tr('emote_section_emoji', 'Emojis');
      var emojiGrid = document.createElement('div');
      emojiGrid.className = 'gn-emote-emoji-grid';
      EMOJIS.forEach(function(item) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'gn-emote-emoji-btn';
        b.setAttribute('data-emote-id', item.id);
        b.textContent = item.emoji;
        emojiGrid.appendChild(b);
      });
      emojiSec.appendChild(emojiLbl);
      emojiSec.appendChild(emojiGrid);
      wrap.appendChild(emojiSec);

      var phraseSec = document.createElement('div');
      var phraseLbl = document.createElement('div');
      phraseLbl.className = 'gn-emote-section-label';
      phraseLbl.textContent = tr('emote_section_phrase', 'Quick Phrases');
      var phraseGrid = document.createElement('div');
      phraseGrid.className = 'gn-emote-phrase-grid';
      PHRASES.forEach(function(item) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'gn-emote-phrase-btn';
        b.setAttribute('data-emote-id', item.id);
        b.textContent = tr(item.key, item.fallback);
        phraseGrid.appendChild(b);
      });
      phraseSec.appendChild(phraseLbl);
      phraseSec.appendChild(phraseGrid);
      wrap.appendChild(phraseSec);

      var coolHint = document.createElement('div');
      coolHint.className = 'gn-emote-cooldown';
      coolHint.hidden = true;
      coolHint.textContent = tr('emote_cooldown_hint', 'Wait a moment before sending again');
      wrap.appendChild(coolHint);

      var muteRow = document.createElement('button');
      muteRow.type = 'button';
      muteRow.className = 'gn-emote-mute-row';
      muteRow.setAttribute('role', 'switch');
      muteRow.setAttribute('aria-checked', muted ? 'true' : 'false');
      var muteLabel = document.createElement('span');
      muteLabel.textContent = tr('emote_mute_label', 'Mute emotes');
      var sw = document.createElement('span');
      sw.className = 'gn-emote-switch';
      sw.setAttribute('aria-hidden', 'true');
      var thumb = document.createElement('span');
      thumb.className = 'gn-emote-switch-thumb';
      sw.appendChild(thumb);
      muteRow.appendChild(muteLabel);
      muteRow.appendChild(sw);
      muteRow.addEventListener('click', function() {
        muted = !muted;
        writeMuted(muted);
        muteRow.setAttribute('aria-checked', muted ? 'true' : 'false');
        btn.classList.toggle('is-muted', muted);
        if (muted) clearBubbles();
      });
      wrap.appendChild(muteRow);

      wrap.addEventListener('click', function(e) {
        var target = e.target && e.target.closest ? e.target.closest('[data-emote-id]') : null;
        if (!target) return;
        if (Date.now() < cooldownUntil) {
          coolHint.hidden = false;
          return;
        }
        var id = target.getAttribute('data-emote-id');
        if (!id || !EMOTE_MAP[id]) return;
        armCooldown();
        if (typeof opts.onSend === 'function') opts.onSend(id);
        if (sheet) sheet.close();
      });

      return wrap;
    }

    function ensureSheet() {
      if (sheet || !(window.GNUI && window.GNUI.sheet)) return sheet;
      sheet = window.GNUI.sheet({
        id: 'gnEmoteSheet',
        title: tr('emote_sheet_title', 'Quick Emotes'),
        desktopDialog: true,
        onOpen: function(s) {
          var titleEl = s.el && s.el.querySelector('.ui-sheet-title');
          if (titleEl) titleEl.textContent = tr('emote_sheet_title', 'Quick Emotes');
          s.setContent(buildSheetContent());
          syncCooldownUI();
        }
      });
      return sheet;
    }

    btn.addEventListener('click', function() {
      var s = ensureSheet();
      if (s) s.open();
    });

    function dismissBubble(entry, immediate) {
      if (!entry || entry.removed) return;
      entry.removed = true;
      clearTimeout(entry.timer);
      clearTimeout(entry.fallbackTimer);
      var idx = activeBubbles.indexOf(entry);
      if (idx !== -1) activeBubbles.splice(idx, 1);

      var node = entry.el;
      if (!node || !node.parentNode) return;
      if (immediate || isReducedMotion() || typeof node.animate !== 'function') {
        node.remove();
        return;
      }
      var fromTf = entry.isChip ? 'translate(-50%, 0)' : 'translateY(0)';
      var toTf = entry.isChip ? 'translate(-50%, -10px)' : 'translateY(-10px)';
      try {
        var anim = node.animate(
          [{ opacity: 1, transform: fromTf }, { opacity: 0, transform: toTf }],
          { duration: FADE_OUT_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
        );
        anim.onfinish = function() { if (node.parentNode) node.remove(); };
        entry.fallbackTimer = setTimeout(function() { if (node.parentNode) node.remove(); }, FADE_OUT_MS + 80);
      } catch (e) {
        node.remove();
      }
    }

    function clearBubbles() {
      var list = activeBubbles.slice();
      for (var i = 0; i < list.length; i++) {
        dismissBubble(list[i], true);
      }
      activeBubbles = [];
      if (topDock && topDock.parentNode) {
        topDock.innerHTML = '';
      }
    }

    function findPlayerChip(seat) {
      if (typeof seat !== 'number' || seat < 0) return null;
      if (document.body && document.body.classList.contains('gn-fs')) return null;
      var bar = document.getElementById('playerBar');
      // Card-table games hide the bar and seat the players on the felt instead.
      var chip = document.querySelector('.ct-seat[data-seat="' + seat + '"], [data-emote-seat="' + seat + '"]') ||
        (bar && bar.offsetParent !== null ? bar.querySelector('.player-tag.p' + seat) : null);
      if (!chip) return null;
      var r = chip.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      return r;
    }

    function showIncoming(msg) {
      if (!msg || typeof msg.id !== 'string') return;
      var spec = EMOTE_MAP[msg.id];
      if (!spec) return;
      if (muted) return;

      while (activeBubbles.length >= MAX_VISIBLE) {
        dismissBubble(activeBubbles[0], true);
      }

      var seat = typeof msg.seat === 'number' ? msg.seat : -1;
      var chipRect = findPlayerChip(seat);
      var isChip = !!chipRect;
      var reduced = isReducedMotion();

      var bubble = document.createElement('div');
      bubble.className = 'gn-emote-bubble' + (isChip ? ' is-chip' : '');
      bubble.setAttribute('role', 'status');

      if (!isChip && msg.name) {
        var nameSpan = document.createElement('span');
        nameSpan.className = 'gn-emote-bubble-name';
        nameSpan.textContent = String(msg.name);
        bubble.appendChild(nameSpan);
      }

      var bodySpan = document.createElement('span');
      bodySpan.className = 'gn-emote-bubble-text' + (spec.kind === 'emoji' ? ' is-emoji' : '');
      bodySpan.textContent = spec.kind === 'emoji' ? spec.emoji : tr(spec.key, spec.fallback);
      bubble.appendChild(bodySpan);

      if (isChip) {
        var sameSeatCount = 0;
        for (var i = 0; i < activeBubbles.length; i++) {
          if (activeBubbles[i].isChip && activeBubbles[i].seat === seat) sameSeatCount++;
        }
        document.body.appendChild(bubble);
        var bw = bubble.offsetWidth || 80;
        var bh = bubble.offsetHeight || 34;
        var vw = window.innerWidth || 390;
        var vh = window.innerHeight || 844;
        var cx = Math.max(bw / 2 + 10, Math.min(vw - bw / 2 - 10, chipRect.left + chipRect.width / 2));
        var stackOffset = sameSeatCount * (bh + 6);
        var placeAbove = chipRect.bottom + bh + 12 + stackOffset > vh;
        var topPos = placeAbove
          ? Math.max(8, chipRect.top - bh - 6 - stackOffset)
          : Math.min(vh - bh - 8, chipRect.bottom + 6 + stackOffset);
        bubble.style.left = Math.round(cx) + 'px';
        bubble.style.top = Math.round(topPos) + 'px';
      } else {
        ensureTopDock().appendChild(bubble);
      }

      if (!reduced && typeof bubble.animate === 'function') {
        var enterFrom = isChip ? 'translate(-50%, 8px) scale(0.92)' : 'translateY(8px) scale(0.92)';
        var enterTo = isChip ? 'translate(-50%, 0) scale(1)' : 'translateY(0) scale(1)';
        try {
          bubble.animate(
            [{ opacity: 0, transform: enterFrom }, { opacity: 1, transform: enterTo }],
            { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
        } catch (e) {}
      }

      var entry = { el: bubble, isChip: isChip, seat: seat, removed: false, timer: null, fallbackTimer: null };
      activeBubbles.push(entry);
      var holdMs = reduced ? BUBBLE_MS : Math.max(400, BUBBLE_MS - FADE_OUT_MS);
      entry.timer = setTimeout(function() {
        dismissBubble(entry, reduced);
      }, holdMs);
    }

    function setJoined(flag) {
      joined = !!flag;
      if (!joined) {
        clearBubbles();
        if (sheet && sheet.isOpen()) sheet.close();
      }
      syncLayout();
    }

    function destroy() {
      clearTimeout(cooldownTimer);
      clearBubbles();
      if (sheet) { sheet.destroy(); sheet = null; }
      if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
      if (topDock && topDock.parentNode) topDock.parentNode.removeChild(topDock);
    }

    window.addEventListener('gn:fullscreen', function() {
      syncLayout();
      requestAnimationFrame(syncLayout);
    });
    window.addEventListener('resize', syncLayout);

    return {
      setJoined: setJoined,
      syncLayout: syncLayout,
      showIncoming: showIncoming,
      clearBubbles: clearBubbles,
      isMuted: function() { return muted; },
      destroy: destroy
    };
  }

  window.GNUI.emotes = createEmotes;
})();
