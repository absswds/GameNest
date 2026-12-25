// Small motion helpers shared by renderers. Transform/opacity only; honours
// prefers-reduced-motion (falls back to a plain fade).
(function() {
  var EASE = 'cubic-bezier(.2,.8,.2,1)';

  function reduced() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function canAnimate(el) {
    return el && typeof el.animate === 'function';
  }

  // FLIP: animate `el` (already at its final position) from `fromRect`.
  function flyFrom(el, fromRect, duration) {
    if (!canAnimate(el) || !fromRect) return;
    if (reduced()) { fade(el); return; }
    var to = el.getBoundingClientRect();
    var dx = fromRect.left - to.left;
    var dy = fromRect.top - to.top;
    var s = fromRect.width && to.width ? fromRect.width / to.width : 1;
    el.animate([
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')', opacity: 0.6 },
      { transform: 'none', opacity: 1 }
    ], { duration: duration || 320, easing: EASE });
  }

  function fade(el, duration) {
    if (!canAnimate(el)) return;
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration || 200, easing: EASE });
  }

  function pop(el) {
    if (!canAnimate(el)) return;
    if (reduced()) { fade(el); return; }
    el.animate([
      { transform: 'scale(.6)', opacity: 0 },
      { transform: 'scale(1.06)', opacity: 1, offset: 0.7 },
      { transform: 'scale(1)' }
    ], { duration: 260, easing: EASE });
  }

  // Tween a number displayed in `el` from its current text to `to`.
  function countTo(el, to, duration) {
    if (!el) return;
    var from = parseFloat(el.textContent) || 0;
    if (from === to || reduced()) { el.textContent = to; return; }
    var start = performance.now();
    var d = duration || 400;
    function step(now) {
      var t = Math.min(Math.max((now - start) / d, 0), 1);
      var e = 1 - Math.pow(1 - t, 3);
      el.textContent = Math.round(from + (to - from) * e);
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // Countdown text in its last 5 seconds: turns red and gives one small pulse per new second.
  // Safe to call on every tick; it only pulses when the whole-second value changes.
  function urgentTick(el, secsLeft) {
    if (!el) return;
    var s = Math.ceil(secsLeft);
    var urgent = s > 0 && s <= 5;
    el.style.color = urgent ? '#e74c3c' : '';
    if (!urgent || el._gnUrgentSec === s) { el._gnUrgentSec = urgent ? s : null; return; }
    el._gnUrgentSec = s;
    if (reduced() || typeof el.animate !== 'function') return;
    if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block';
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 260, easing: EASE });
  }

  // A centred card that pops in to announce a game event ("Drew a card", "Go to jail"),
  // stays a moment and fades. Calls queue up; tapping the card skips it.
  // opts: { icon, faces, sub, tone: 'info'|'gain'|'loss'|'warn', ms, onClose }
  // faces: trusted HTML built by the renderer (card faces), shown in place of the icon.
  var queue = [], showing = null, cancelShowing = null, announceBlocked = false;
  var TONES = {
    info: ['#fffdf8', '#b9954f', '#1c1b19'],
    gain: ['#eef8f1', '#3f9b68', '#1d4d33'],
    loss: ['#fdeeee', '#c0392b', '#6e1f17'],
    warn: ['#fff6e6', '#d98a1c', '#6b4210']
  };
  function ensureStyles() {
    if (document.getElementById('motionAnnounceStyles')) return;
    var s = document.createElement('style');
    s.id = 'motionAnnounceStyles';
    s.textContent = '.mo-announce{position:fixed;left:50%;top:42%;z-index:900;transform:translate(-50%,-50%);'
      + 'width:max-content;min-width:200px;max-width:min(86vw,360px);padding:18px 22px 16px;border-radius:20px;border:2px solid;'
      + 'box-shadow:0 4px 12px rgba(0,0,0,.12),0 18px 40px rgba(0,0,0,.22);text-align:center;cursor:pointer;'
      + 'font-family:inherit;user-select:none}'
      + '.mo-announce-icon{font-size:44px;line-height:1.1;margin-bottom:6px}'
      + '.mo-announce-faces{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:2px 0 10px}'
      + '.mo-announce-faces>*{flex-shrink:0;position:relative}'
      + '.mo-announce-title{font-size:20px;font-weight:800;line-height:1.3}'
      + '.mo-announce-sub{font-size:14px;margin-top:6px;line-height:1.45;opacity:.85}';
    document.head.appendChild(s);
  }
  function showNext() {
    if (showing || !queue.length) return;
    var a = queue.shift();
    ensureStyles();
    var t = TONES[a.tone] || TONES.info;
    var el = document.createElement('div');
    el.className = 'mo-announce';
    el.setAttribute('role', 'status');
    el.style.background = t[0]; el.style.borderColor = t[1]; el.style.color = t[2];
    el.innerHTML = (a.faces ? '<div class="mo-announce-faces">' + a.faces + '</div>' : a.icon ? '<div class="mo-announce-icon"></div>' : '')
      + '<div class="mo-announce-title"></div>' + (a.sub ? '<div class="mo-announce-sub"></div>' : '');
    if (a.icon && !a.faces) {
      var art = window.GameIcons ? window.GameIcons.fromEmoji(a.icon) : '';
      if (art) el.querySelector('.mo-announce-icon').innerHTML = art;
      else el.querySelector('.mo-announce-icon').textContent = a.icon;
    }
    el.querySelector('.mo-announce-title').textContent = a.title;
    if (a.sub) el.querySelector('.mo-announce-sub').textContent = a.sub;
    document.body.appendChild(el);
    showing = el;
    var done = false, timer;
    cancelShowing = function () {
      if (done) return;
      done = true; clearTimeout(timer);
      if (el.getAnimations) {
        el.getAnimations().forEach(function (an) { try { an.cancel(); } catch (e) {} });
      }
      el.remove();
      if (showing === el) showing = null;
      cancelShowing = null;
      if (a.onClose) a.onClose();
    };
    function close() {
      if (done) return;
      done = true; clearTimeout(timer);
      var finish = function () { el.remove(); if (showing === el) showing = null; cancelShowing = null; if (a.onClose) a.onClose(); showNext(); };
      if (!canAnimate(el)) { finish(); return; }
      el.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.94)' }],
        { duration: 220, easing: EASE, fill: 'forwards' }).onfinish = finish;
    }
    el.addEventListener('click', close);
    if (canAnimate(el)) {
      el.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [
        { opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1.06)', offset: 0.7 },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }
      ], { duration: 320, easing: EASE });
    }
    timer = setTimeout(close, a.ms || 1700);
  }
  function announce(title, opts) {
    if (!title || !document.body) return;
    if (announceBlocked) {
      if (opts && opts.onClose) opts.onClose();
      return;
    }
    var a = Object.assign({ title: String(title) }, opts || {});
    queue.push(a);
    if (queue.length > 3) { // never build a long backlog
      var dropped = queue.shift();
      if (dropped.onClose) dropped.onClose();
    }
    showNext();
  }
  function clearAnnouncements() {
    var dropped = queue.splice(0, queue.length);
    if (cancelShowing) cancelShowing();
    else if (showing) { showing.remove(); showing = null; }
    for (var i = 0; i < dropped.length; i++) {
      if (dropped[i].onClose) dropped[i].onClose();
    }
  }
  function setAnnounceBlocked(blocked) {
    announceBlocked = !!blocked;
    if (announceBlocked) clearAnnouncements();
  }

  // "Just arrived" glow for cards in a hand. Renderers rebuild the hand on every broadcast, so the
  // glow is keyed, not tied to one element: give each card data-mo-key="<game>:<id>", call
  // markNew(keys) when the cards arrive and refreshGlow(root) after every render. A rebuilt card
  // resumes the glow at the same point in time instead of restarting it.
  var GLOW_MS = 2100;
  // A filter, not box-shadow, so the card keeps its own shadow while it glows; `translate`
  // lifts it without touching the card's own transform (hover, selected)
  var RING = 'drop-shadow(0 0 1.5px #ffcf4a) drop-shadow(0 0 1.5px #ffcf4a) drop-shadow(0 0 10px rgba(255,190,60,.95))';
  var NO_RING = 'drop-shadow(0 0 0 rgba(255,207,74,0)) drop-shadow(0 0 0 rgba(255,207,74,0)) drop-shadow(0 0 0 rgba(255,190,60,0))';
  var glowing = {};
  function markNew(keys) {
    var now = performance.now();
    (keys || []).forEach(function (k) { glowing[k] = now; });
    refreshGlow();
  }
  function refreshGlow(root) {
    var now = performance.now(), live = false;
    Object.keys(glowing).forEach(function (k) {
      if (now - glowing[k] > GLOW_MS) delete glowing[k]; else live = true;
    });
    if (!live) return;
    var els = (root || document).querySelectorAll('[data-mo-key]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], start = glowing[el.getAttribute('data-mo-key')];
      if (start === undefined || el._moGlow === start || !canAnimate(el)) continue;
      el._moGlow = start;
      var anim = reduced()
        ? el.animate([{ filter: RING }, { filter: RING }], { duration: GLOW_MS })
        : el.animate([{ filter: NO_RING, translate: '0 0' }, { filter: RING, translate: '0 -5px', offset: 0.5 }, { filter: NO_RING, translate: '0 0' }],
          { duration: GLOW_MS / 3, iterations: 3, easing: 'ease-in-out' });
      anim.currentTime = Math.max(0, now - start);
    }
  }

  // Remembers a hand's card ids between renders and returns the ones that just arrived.
  // The first call (after a join, reconnect or reset) and a fresh deal (a non-empty hand, every id new) return [].
  function handTracker() {
    var prev = null;
    return {
      reset: function () { prev = null; },
      diff: function (ids) {
        var before = prev;
        prev = ids.slice();
        if (!before) return [];
        var seen = {};
        before.forEach(function (id) { seen[id] = true; });
        var fresh = ids.filter(function (id) { return !seen[id]; });
        // A hand that was empty can only fill up by drawing; a full hand that is all new is a fresh deal
        return before.length && fresh.length === ids.length ? [] : fresh;
      }
    };
  }

  // Pop the drawn cards up in the middle, then make them glow in the hand.
  // facesHtml: the card faces (trusted HTML); keys: their data-mo-key values in the hand.
  function showDrawn(title, facesHtml, keys, sub) {
    announce(title, { faces: facesHtml, sub: sub, ms: 1400, onClose: function () { markNew(keys); } });
  }

  // Floating +N / -N score text badge; animates transform/opacity only and removes itself.
  function floatText(container, text, opts) {
    if (!container || !text) return;
    opts = opts || {};
    var el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = 'position:absolute;left:' + (opts.x || '50%') + ';top:' + (opts.y || '40%') + ';'
      + 'transform:translate(-50%,-50%);pointer-events:none;z-index:920;font-weight:800;'
      + 'font-size:' + (opts.fontSize || '18px') + ';color:' + (opts.color || '#2ecc71') + ';'
      + 'text-shadow:0 2px 6px rgba(0,0,0,0.35);font-variant-numeric:tabular-nums;white-space:nowrap;';
    container.appendChild(el);
    var done = function () { if (el.parentNode) el.remove(); };
    if (!canAnimate(el)) { setTimeout(done, 450); return; }
    var anim = reduced()
      ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: EASE, fill: 'forwards' })
      : el.animate([
          { opacity: 0, transform: 'translate(-50%,-30%) scale(0.92)' },
          { opacity: 1, transform: 'translate(-50%,-60%) scale(1.06)', offset: 0.25 },
          { opacity: 0, transform: 'translate(-50%,-110%) scale(1)' }
        ], { duration: opts.duration || 850, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });
    anim.onfinish = done;
  }

  // One-shot celebratory confetti burst (~1.2s); skipped when reduced motion is active.
  function confetti(duration) {
    if (reduced() || !document.body || typeof document.createElement !== 'function') return;
    var c = document.createElement('canvas');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:950;';
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = window.innerWidth, h = window.innerHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    var ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    document.body.appendChild(c);
    var colors = ['#c8a45c', '#3f9b68', '#e07a5f', '#f4cc62', '#5dade2'];
    var parts = [];
    for (var i = 0; i < 36; i++) {
      var ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
      var spd = 280 + Math.random() * 340;
      parts.push({
        x: w * (0.25 + Math.random() * 0.5),
        y: h * 0.42,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        size: 5 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 8,
        col: colors[i % colors.length]
      });
    }
    var dur = duration || 1200;
    var start = performance.now();
    var last = start;
    function frame(now) {
      var dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
      last = now;
      var p = Math.max(0, (now - start) / dur);
      if (p >= 1 || !c.isConnected) { c.remove(); return; }
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = p > 0.7 ? Math.max(0, 1 - (p - 0.7) / 0.3) : 1;
      for (var i = 0; i < parts.length; i++) {
        var q = parts[i];
        q.vy += 680 * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.rot += q.vr * dt;
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot);
        ctx.fillStyle = q.col;
        ctx.fillRect(-q.size / 2, -q.size * 0.32, q.size, q.size * 0.64);
        ctx.restore();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // "Your turn" ribbon near the top of the table: drops in, holds about a second, leaves by itself.
  // Never blocks a tap. y: distance from the top of the window in px.
  var ribbon = null;
  function clearTurnBanner() {
    if (ribbon) { ribbon.remove(); ribbon = null; }
  }
  function turnBanner(text, y) {
    clearTurnBanner();
    if (!text || !document.body) return;
    var el = document.createElement('div');
    if (!canAnimate(el)) return;
    el.setAttribute('aria-hidden', 'true'); // the status line already announces the turn
    el.textContent = text;
    el.style.cssText = 'position:fixed;left:50%;top:' + Math.round(y || 12) + 'px;z-index:890;transform:translateX(-50%);pointer-events:none;'
      + 'padding:9px 26px;border-radius:999px;font-size:18px;font-weight:800;line-height:1.3;white-space:nowrap;'
      + 'color:#3d2c07;background:linear-gradient(180deg,#f6d27e,#e6b450);box-shadow:0 4px 18px rgba(120,80,10,.38)';
    document.body.appendChild(el);
    ribbon = el;
    var anim = el.animate(reduced() ? [
      { opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }
    ] : [
      { opacity: 0, transform: 'translate(-50%,-22px) scale(.85)', easing: 'cubic-bezier(.23,1,.32,1)' },
      { opacity: 1, transform: 'translate(-50%,2px) scale(1.06)', offset: 0.15, easing: 'ease-in-out' },
      { opacity: 1, transform: 'translate(-50%,0) scale(1)', offset: 0.22 },
      { opacity: 1, transform: 'translate(-50%,0) scale(1)', offset: 0.88, easing: 'cubic-bezier(.23,1,.32,1)' },
      { opacity: 0, transform: 'translate(-50%,-10px) scale(.97)' }
    ], { duration: 1500, fill: 'forwards' });
    anim.onfinish = function () { if (ribbon === el) ribbon = null; el.remove(); };
  }

  // Someone is out: their avatar loses its colour and sinks a little. The resting look (grey, 2px
  // down) belongs to the element's own CSS. `since` (performance.now() of the moment it happened)
  // lets an element rebuilt mid-way pick the animation up where it was.
  var SINK_MS = 420;
  function sinkOut(el, since) {
    var at = since === undefined ? 0 : performance.now() - since;
    if (!canAnimate(el) || reduced() || at >= SINK_MS) return;
    var anim = el.animate([
      { filter: 'grayscale(0)', transform: 'translateY(0)' },
      { filter: 'grayscale(1)', transform: 'translateY(5px)', offset: 0.6 },
      { filter: 'grayscale(1)', transform: 'translateY(2px)' }
    ], { duration: SINK_MS, easing: EASE });
    if (at > 0) anim.currentTime = at;
  }

  // Smooth modal/overlay exit (150ms scale 0.95 + fade; 100ms fade under reduced motion).
  function hideModal(el, onDone) {
    if (!el) { if (onDone) onDone(); return; }
    if (el._moClosing) return;
    el._moClosing = true;
    var finish = function () {
      el._moClosing = false;
      if (onDone) onDone();
    };
    if (!canAnimate(el)) { finish(); return; }
    var card = el.firstElementChild || el;
    var dur = reduced() ? 100 : 150;
    var anim = card.animate(
      reduced()
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.95)' }],
      { duration: dur, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
    );
    if (card !== el) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, easing: 'linear' });
    }
    anim.onfinish = finish;
    anim.oncancel = finish;
  }

  window.Motion = { flyFrom: flyFrom, fade: fade, pop: pop, countTo: countTo, urgentTick: urgentTick, announce: announce, clearAnnouncements: clearAnnouncements, setAnnounceBlocked: setAnnounceBlocked,
    markNew: markNew, refreshGlow: refreshGlow, handTracker: handTracker, showDrawn: showDrawn, floatText: floatText, confetti: confetti, turnBanner: turnBanner, clearTurnBanner: clearTurnBanner, sinkOut: sinkOut, hideModal: hideModal, reduced: reduced, EASE: EASE };
})();
