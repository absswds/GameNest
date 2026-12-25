// Shared playing-card renderer and hand interaction helpers.
// Returns HTML strings to match the renderers' string-building style.
// Card shape: { id, suit: 's'|'h'|'c'|'d'|'wild'|'ghost', rank }
// Jokers: id 'SJ' / 'BJ' (Dou Dizhu).
// Loaded as window.CardUI in the browser and via require() in Node tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CardUI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var SUIT_SYMBOL = { s: '♠', h: '♥', c: '♣', d: '♦' };
  var SUIT_FALLBACK_ZH = { s: '黑桃', h: '红桃', c: '梅花', d: '方块' };
  var SUIT_FALLBACK_EN = { s: 'Spades', h: 'Hearts', c: 'Clubs', d: 'Diamonds' };

  function cardLabel(card) {
    if (!card) return '';
    var en = typeof window !== 'undefined' && window.__ACTIVE_LANG === 'en';
    function tr(key, fallback) {
      if (typeof _t === 'function') {
        var v = _t(key);
        if (v && v !== key) return v;
      }
      return fallback;
    }
    if (isSmallJoker(card)) return tr('card_joker_sj', en ? 'Small Joker' : '小王');
    if (isBigJoker(card)) return tr('card_joker_bj', en ? 'Big Joker' : '大王');
    if (card.suit === 'wild') return window._pick('百搭', 'Wild');
    if (card.suit === 'ghost') return window._pick('鬼牌', 'Ghost');
    var fbSuit = en ? SUIT_FALLBACK_EN[card.suit] : SUIT_FALLBACK_ZH[card.suit];
    var suit = card.suit && fbSuit ? tr('card_suit_' + card.suit, fbSuit) : '';
    var rank = card.rank != null ? String(card.rank) : '';
    if (suit && rank) return en ? (suit + ' ' + rank) : (suit + rank);
    return rank || suit || String(card.name || card.type || card.id || '');
  }

  function esc(v) { return window.escapeHtml(v); } // looked up late: Node tests load this file without a window

  function isSmallJoker(card) {
    return card && (card.id === 'SJ' || card.rank === 'SJ');
  }

  function isBigJoker(card) {
    return card && (card.id === 'BJ' || card.rank === 'BJ');
  }

  function isRed(card) {
    return card.suit === 'h' || card.suit === 'd' || isBigJoker(card);
  }

  function render(card, opts) {
    opts = opts || {};
    var cls = 'pc-card pc-' + (opts.size || 'md');
    if (opts.selected) cls += ' is-selected';
    if (opts.disabled) cls += ' is-disabled';
    if (opts.className) cls += ' ' + opts.className;
    var attrs = opts.attrs || '';
    var style = opts.index != null ? ' style="--i:' + opts.index + '"' : '';

    if (!card || opts.faceDown) {
      return '<div class="' + cls + ' pc-back"' + style + ' ' + attrs + '></div>';
    }

    var dataId = card.id != null ? ' data-id="' + esc(card.id) + '"' : '';

    if (isSmallJoker(card) || isBigJoker(card)) {
      var bj = isBigJoker(card);
      var jokerLabel = opts.jokerLabel || (bj ? 'JOKER' : 'joker');
      return '<div class="' + cls + ' pc-joker' + (bj ? ' pc-red' : '') + '"' + dataId + style + ' ' + attrs + '>' +
        '<span class="pc-joker-text">' + esc(jokerLabel) + '</span><span class="pc-pip">★</span></div>';
    }
    if (card.suit === 'wild') {
      return '<div class="' + cls + ' pc-special pc-wild"' + dataId + style + ' ' + attrs + '><span class="pc-pip">★</span></div>';
    }
    if (card.suit === 'ghost') {
      return '<div class="' + cls + ' pc-special pc-ghost"' + dataId + style + ' ' + attrs + '><span class="pc-pip">👻</span></div>';
    }

    var sym = SUIT_SYMBOL[card.suit] || '';
    var corner = '<span class="pc-rank">' + esc(card.rank) + '</span><span class="pc-suit">' + sym + '</span>';
    return '<div class="' + cls + (isRed(card) ? ' pc-red' : '') + '"' + dataId + style + ' ' + attrs + '>' +
      '<span class="pc-corner">' + corner + '</span>' +
      '<span class="pc-pip">' + sym + '</span>' +
      '<span class="pc-corner pc-corner-br">' + corner + '</span>' +
      '</div>';
  }

  // A row of cards. layout: 'row' (tabletop), 'hand' (fan on desktop, scroll on phones)
  function group(cards, opts) {
    opts = opts || {};
    var html = '';
    for (var i = 0; i < cards.length; i++) {
      var o = Object.assign({}, opts.cardOpts ? opts.cardOpts(cards[i], i) : opts, { index: i });
      html += render(cards[i], o);
    }
    var layout = opts.layout || 'row';
    return '<div class="pc-group pc-layout-' + layout + (opts.deal ? ' pc-deal' : '') + '" style="--n:' + cards.length + '">' + html + '</div>';
  }

  // Pure swipe-selection state machine.
  // A gesture locks targetState = !initialSelected from the first card pressed, then sets every
  // card crossed along the row to targetState at most once per gesture (with step interpolation
  // so fast thumb swipes never skip narrow overlapped cards).
  function createSwipeTracker() {
    var active = false;
    var targetState = null;
    var lastIndex = null;
    var visited = {};
    var history = [];

    function reset() {
      active = false;
      targetState = null;
      lastIndex = null;
      visited = {};
      history = [];
    }

    function start(index, currentlySelected) {
      reset();
      if (typeof index !== 'number' || index < 0) return [];
      active = true;
      targetState = !currentlySelected;
      lastIndex = index;
      visited[index] = true;
      history.push({ index: index, prev: !!currentlySelected });
      return [{ index: index, selected: targetState }];
    }

    function moveTo(index, getCurrentlySelected) {
      if (!active || typeof index !== 'number' || index < 0) return [];
      if (lastIndex === null) lastIndex = index;
      var step = index >= lastIndex ? 1 : -1;
      var changes = [];
      for (var i = lastIndex; ; i += step) {
        if (!visited[i]) {
          visited[i] = true;
          var cur = !!(getCurrentlySelected && getCurrentlySelected(i));
          history.push({ index: i, prev: cur });
          if (cur !== targetState) {
            changes.push({ index: i, selected: targetState });
          }
        }
        if (i === index) break;
      }
      lastIndex = index;
      return changes;
    }

    function end() {
      var done = history.slice();
      reset();
      return done;
    }

    function cancel() {
      var reverts = [];
      for (var i = history.length - 1; i >= 0; i--) {
        if (history[i].prev !== targetState) {
          reverts.push({ index: history[i].index, selected: history[i].prev });
        }
      }
      reset();
      return reverts;
    }

    return {
      start: start,
      moveTo: moveTo,
      end: end,
      cancel: cancel,
      isActive: function () { return active; }
    };
  }

  // touch-action rule for swipe-selected hands:
  // - Never allow vertical page scrolling (no pan-y) while touching a card hand.
  // - When a .pc-layout-hand row overflows horizontally (same threshold as .hs-bar:
  //   scrollWidth - clientWidth > 4), keep touch-action: pan-x so horizontal hand
  //   scrolling still works; otherwise use touch-action: none so swipe-select runs
  //   uninterrupted in every direction.
  function syncTouchAction(el) {
    if (!el || !el.style) return;
    var row = el.matches && el.matches('.pc-layout-hand')
      ? el
      : (el.querySelector ? el.querySelector('.pc-layout-hand') : null);
    if (row) {
      if (el !== row) el.style.touchAction = 'pan-x';
      var over = row.scrollWidth - row.clientWidth > 4;
      row.style.touchAction = over ? 'pan-x' : 'none';
      return;
    }
    var selfOver = el.scrollWidth - el.clientWidth > 4;
    el.style.touchAction = selfOver ? 'pan-x' : 'none';
  }

  var activeSwipes = [];

  function pruneDisconnectedSwipes() {
    for (var i = activeSwipes.length - 1; i >= 0; i--) {
      var item = activeSwipes[i];
      if (!item.el || item.el.isConnected === false) {
        item.cleanup();
      }
    }
  }

  function swipeSelect(handEl, opts) {
    if (!handEl || typeof document === 'undefined') return function () {};
    pruneDisconnectedSwipes();
    if (handEl._gnSwipeCleanup) handEl._gnSwipeCleanup();
    opts = opts || {};

    var cardSelector = opts.cardSelector || '.pc-card.pc-selectable';
    var tracker = createSwipeTracker();
    var activePointerId = null;
    var activeCards = null;
    var suppressNextClick = false;

    handEl.setAttribute('data-gn-swipe', '1');
    syncTouchAction(handEl);

    function getCards() {
      return Array.prototype.slice.call(handEl.querySelectorAll(cardSelector));
    }

    function cardAtPoint(x, y, cards) {
      var hit = document.elementFromPoint(x, y);
      if (hit && hit.closest) {
        var c = hit.closest(cardSelector);
        if (c && handEl.contains(c)) return c;
      }
      // Fallback for the 18px top padding / lifted-card gap inside the hand row
      var hRect = handEl.getBoundingClientRect();
      if (x >= hRect.left - 4 && x <= hRect.right + 4 && y >= hRect.top - 8 && y <= hRect.bottom + 8) {
        for (var i = cards.length - 1; i >= 0; i--) {
          var r = cards[i].getBoundingClientRect();
          // only the row under the finger: past the end of a short row there may be a longer one above
          if (x >= r.left && x <= r.right && y >= r.top - 26 && y <= r.bottom + 16) return cards[i];
        }
      }
      return null;
    }

    function playTick() {
      if (opts.haptic === false) return;
      if (typeof window !== 'undefined' && window.GNHaptics && typeof window.GNHaptics.play === 'function') {
        window.GNHaptics.play('tick');
      }
    }

    function applyChanges(changes, cards, silent) {
      if (!changes || !changes.length) return;
      for (var i = 0; i < changes.length; i++) {
        var ch = changes[i];
        var cardEl = cards[ch.index];
        if (!cardEl) continue;
        if (typeof opts.setSelected === 'function') opts.setSelected(cardEl, ch.selected);
        if (cardEl.getAttribute && cardEl.getAttribute('role') === 'button' && cardEl.setAttribute) {
          cardEl.setAttribute('aria-pressed', cardEl.classList && cardEl.classList.contains('is-selected') ? 'true' : 'false');
        }
        if (!silent) playTick();
      }
      if (typeof opts.onChange === 'function') opts.onChange();
    }

    function onPointerDown(e) {
      if (e.isPrimary === false) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (activePointerId !== null) return;
      var targetCard = e.target && e.target.closest ? e.target.closest(cardSelector) : null;
      if (!targetCard || !handEl.contains(targetCard)) return;
      var cards = getCards();
      var idx = cards.indexOf(targetCard);
      if (idx < 0) return;

      activePointerId = e.pointerId;
      activeCards = cards;
      if (e.pointerType === 'mouse') e.preventDefault();

      var changes = tracker.start(idx, !!(opts.isSelected && opts.isSelected(targetCard)));
      applyChanges(changes, cards, false);
    }

    function onPointerMove(e) {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      if (typeof opts.allowSwipe === 'function' && !opts.allowSwipe()) return;
      var cards = activeCards || getCards();
      var hitCard = cardAtPoint(e.clientX, e.clientY, cards);
      if (!hitCard) return;
      var idx = cards.indexOf(hitCard);
      if (idx < 0) return;

      var changes = tracker.moveTo(idx, function (i) {
        return !!(opts.isSelected && opts.isSelected(cards[i]));
      });
      applyChanges(changes, cards, false);
    }

    function onPointerUp(e) {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;
      activeCards = null;
      tracker.end();
      suppressNextClick = true;
      setTimeout(function () { suppressNextClick = false; }, 0);
    }

    function onPointerCancel(e) {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      var cards = activeCards || getCards();
      var reverts = tracker.cancel();
      activePointerId = null;
      activeCards = null;
      if (reverts.length) applyChanges(reverts, cards, true);
    }

    function onClick(e) {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      var targetCard = e.target && e.target.closest ? e.target.closest(cardSelector) : null;
      if (!targetCard || !handEl.contains(targetCard)) return;
      var cur = !!(opts.isSelected && opts.isSelected(targetCard));
      if (typeof opts.setSelected === 'function') opts.setSelected(targetCard, !cur);
      if (targetCard.getAttribute && targetCard.getAttribute('role') === 'button' && targetCard.setAttribute) {
        targetCard.setAttribute('aria-pressed', targetCard.classList && targetCard.classList.contains('is-selected') ? 'true' : 'false');
      }
      playTick();
      if (typeof opts.onChange === 'function') opts.onChange();
    }

    handEl.addEventListener('pointerdown', onPointerDown);
    handEl.addEventListener('click', onClick);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);

    var cleanup = function () {
      handEl.removeEventListener('pointerdown', onPointerDown);
      handEl.removeEventListener('click', onClick);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      if (handEl._gnSwipeCleanup === cleanup) delete handEl._gnSwipeCleanup;
      for (var i = activeSwipes.length - 1; i >= 0; i--) {
        if (activeSwipes[i].cleanup === cleanup) activeSwipes.splice(i, 1);
      }
    };
    handEl._gnSwipeCleanup = cleanup;
    activeSwipes.push({ el: handEl, cleanup: cleanup });
    return cleanup;
  }

  // Scroll-position bar under any horizontally scrolling hand, so phone players can
  // see there are more cards and where they are. Tap the bar to jump.
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    var SCROLLERS = '.pc-layout-hand, .ek-hand-wrap';
    var syncBar = function (el) {
      var bar = el.nextElementSibling;
      var over = el.scrollWidth - el.clientWidth > 4;
      if (el.closest && el.closest('[data-gn-swipe]')) {
        el.style.touchAction = over ? 'pan-x' : 'none';
      }
      if (!bar || !bar.classList.contains('hs-bar')) {
        if (!over) return;
        bar = document.createElement('div');
        bar.className = 'hs-bar';
        bar.innerHTML = '<i></i>';
        bar.addEventListener('click', function (e) {
          var r = bar.getBoundingClientRect();
          el.scrollTo({ left: (e.clientX - r.left) / r.width * el.scrollWidth - el.clientWidth / 2, behavior: 'smooth' });
        });
        el.parentNode.insertBefore(bar, el.nextSibling);
      }
      bar.hidden = !over;
      if (!over) return;
      var thumb = bar.firstChild;
      thumb.style.width = (el.clientWidth / el.scrollWidth * 100) + '%';
      thumb.style.left = (el.scrollLeft / el.scrollWidth * 100) + '%';
    };
    var pending = false;
    var syncAll = function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        var els = document.querySelectorAll(SCROLLERS);
        for (var i = 0; i < els.length; i++) syncBar(els[i]);
      });
    };
    document.addEventListener('scroll', function (e) {
      if (e.target.matches && e.target.matches(SCROLLERS)) syncBar(e.target);
    }, true);
    window.addEventListener('resize', syncAll);
    if (window.MutationObserver) {
      new MutationObserver(function (list) {
        // Ignore our own bar updates
        for (var i = 0; i < list.length; i++) {
          var t = list[i].target;
          if (!(t.classList && (t.classList.contains('hs-bar') || (t.parentNode && t.parentNode.classList && t.parentNode.classList.contains('hs-bar'))))) { syncAll(); return; }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  return {
    render: render,
    group: group,
    isRed: isRed,
    SUIT_SYMBOL: SUIT_SYMBOL,
    cardLabel: cardLabel,
    createSwipeTracker: createSwipeTracker,
    swipeSelect: swipeSelect
  };
});
