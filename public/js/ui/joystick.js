// Shared virtual joystick component (Pointer Events, multi-touch safe).
// window.GNJoystick.create(container, { onMove(dx, dy, strength), onEnd(), deadZone: 0.15, mode: 'floating' | 'fixed' })
(function () {
  var STYLE_ID = 'gn-joystick-styles';
  var BASE_SIZE = 116;
  var KNOB_SIZE = 46;
  var DEFAULT_MAX_RADIUS = 44;

  function installStyles() {
    var css =
      '.gn-joy{position:absolute;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;z-index:12;box-sizing:border-box}' +
      '.gn-joy-floating{inset:0}' +
      '.gn-joy-floating.gn-joy-left{right:48%}' +
      '.gn-joy-fixed{left:max(14px,env(safe-area-inset-left,0px));bottom:max(14px,env(safe-area-inset-bottom,0px));width:' + BASE_SIZE + 'px;height:' + BASE_SIZE + 'px}' +
      '.gn-joy-base{position:absolute;width:' + BASE_SIZE + 'px;height:' + BASE_SIZE + 'px;border-radius:50%;pointer-events:none;box-sizing:border-box;' +
        'background:rgba(255,253,248,0.34);background:color-mix(in srgb,var(--ge-paper,#fffdf8) 42%,transparent);' +
        'border:1.5px solid var(--ge-line,rgba(28,27,25,0.16));' +
        'box-shadow:var(--ge-shadow-rest,0 2px 8px rgba(0,0,0,0.08));' +
        'backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);' +
        'display:flex;align-items:center;justify-content:center;' +
        'transition:opacity var(--dur-fast,120ms) var(--ease,cubic-bezier(.2,.8,.2,1)),transform var(--dur-fast,120ms) var(--ease,cubic-bezier(.2,.8,.2,1))}' +
      '.gn-joy-floating .gn-joy-base{left:0;top:0;opacity:0;transform:translate(-50%,-50%) scale(0.86)}' +
      '.gn-joy-floating.is-active .gn-joy-base{opacity:1;transform:translate(-50%,-50%) scale(1)}' +
      '.gn-joy-fixed .gn-joy-base{left:0;top:0;opacity:0.78}' +
      '.gn-joy-fixed.is-active .gn-joy-base{opacity:1}' +
      '.gn-joy-knob{width:' + KNOB_SIZE + 'px;height:' + KNOB_SIZE + 'px;border-radius:50%;pointer-events:none;box-sizing:border-box;' +
        'background:rgba(255,253,248,0.88);background:color-mix(in srgb,var(--ge-paper,#fffdf8) 88%,transparent);' +
        'border:1.5px solid var(--ge-gold,#b9954f);' +
        'box-shadow:var(--ge-shadow-lift,0 4px 12px rgba(0,0,0,0.14));' +
        'transform:translate3d(0,0,0);' +
        'transition:transform var(--dur,200ms) var(--ease,cubic-bezier(.2,.8,.2,1))}' +
      '.gn-joy.is-active .gn-joy-knob{transition:none}' +
      ':root[data-theme="dark"] .gn-joy-base{background:rgba(24,26,31,0.48);border-color:rgba(255,255,255,0.22);box-shadow:0 2px 10px rgba(0,0,0,0.35)}' +
      ':root[data-theme="dark"] .gn-joy-knob{background:rgba(245,245,247,0.85);border-color:var(--ge-gold,#b9954f)}' +
      '@media(prefers-reduced-motion:reduce){' +
        '.gn-joy-base,.gn-joy-knob{transition:none !important}' +
        '.gn-joy-floating .gn-joy-base{transform:translate(-50%,-50%) scale(1)}' +
      '}';

    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce(STYLE_ID, css);
      return;
    }
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = css;
    document.head.appendChild(s);
  }

  function create(container, opts) {
    if (!container) throw new Error('GNJoystick.create requires a container element');
    opts = opts || {};
    installStyles();

    var mode = opts.mode === 'fixed' ? 'fixed' : 'floating';
    var deadZone = typeof opts.deadZone === 'number' && isFinite(opts.deadZone)
      ? Math.max(0, Math.min(0.95, opts.deadZone))
      : 0.15;
    var maxRadius = typeof opts.maxRadius === 'number' && opts.maxRadius > 0
      ? opts.maxRadius
      : DEFAULT_MAX_RADIUS;
    var onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
    var onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : null;
    var onStart = typeof opts.onStart === 'function' ? opts.onStart : null;
    var touchOnly = !!opts.touchOnly;
    var region = opts.region === 'left' ? 'left' : '';

    var prevPos = container.style.position;
    var changedPosition = false;
    if (typeof getComputedStyle === 'function' && getComputedStyle(container).position === 'static') {
      container.style.position = 'relative';
      changedPosition = true;
    }

    var root = document.createElement('div');
    root.className = 'gn-joy gn-joy-' + mode + (region ? ' gn-joy-' + region : '');
    root.setAttribute('aria-hidden', 'true');

    var base = document.createElement('div');
    base.className = 'gn-joy-base';
    var knob = document.createElement('div');
    knob.className = 'gn-joy-knob';
    base.appendChild(knob);
    root.appendChild(base);
    container.appendChild(root);

    var activeId = null;
    var originX = 0;
    var originY = 0;
    var destroyed = false;

    function setKnob(kx, ky) {
      knob.style.transform = 'translate3d(' + kx.toFixed(1) + 'px,' + ky.toFixed(1) + 'px,0)';
    }

    function updateFromClient(clientX, clientY) {
      var vx = clientX - originX;
      var vy = clientY - originY;
      var dist = Math.hypot(vx, vy);
      var clampedDist = Math.min(maxRadius, dist);
      var ux = dist > 1e-6 ? vx / dist : 0;
      var uy = dist > 1e-6 ? vy / dist : 0;

      setKnob(ux * clampedDist, uy * clampedDist);

      var raw = maxRadius > 0 ? Math.min(1, dist / maxRadius) : 0;
      if (raw <= deadZone || dist <= 1e-6) {
        if (onMove) onMove(0, 0, 0);
        return;
      }
      var strength = Math.min(1, (raw - deadZone) / (1 - deadZone));
      if (onMove) onMove(ux, uy, strength);
    }

    function onPointerDown(e) {
      if (destroyed || activeId !== null) return;
      if (touchOnly && e.pointerType === 'mouse') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('button, a, input, [data-gn-no-joy]')) return;

      activeId = e.pointerId;
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch (_) {}
      if (onStart) onStart();

      if (mode === 'floating') {
        var rect = root.getBoundingClientRect();
        var lx = e.clientX - rect.left;
        var ly = e.clientY - rect.top;
        base.style.left = lx + 'px';
        base.style.top = ly + 'px';
        originX = e.clientX;
        originY = e.clientY;
      } else {
        var bRect = base.getBoundingClientRect();
        originX = bRect.left + bRect.width * 0.5;
        originY = bRect.top + bRect.height * 0.5;
      }

      root.classList.add('is-active');
      updateFromClient(e.clientX, e.clientY);
    }

    function onPointerMove(e) {
      if (destroyed || activeId === null || e.pointerId !== activeId) return;
      e.preventDefault();
      updateFromClient(e.clientX, e.clientY);
    }

    function finishPointer(e) {
      if (destroyed || activeId === null || e.pointerId !== activeId) return;
      var pid = activeId;
      activeId = null;
      root.classList.remove('is-active');
      setKnob(0, 0);
      try {
        if (root.hasPointerCapture && root.hasPointerCapture(pid)) {
          root.releasePointerCapture(pid);
        }
      } catch (_) {}
      if (onEnd) onEnd();
    }

    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('pointermove', onPointerMove);
    root.addEventListener('pointerup', finishPointer);
    root.addEventListener('pointercancel', finishPointer);
    root.addEventListener('lostpointercapture', finishPointer);

    return {
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        activeId = null;
        root.removeEventListener('pointerdown', onPointerDown);
        root.removeEventListener('pointermove', onPointerMove);
        root.removeEventListener('pointerup', finishPointer);
        root.removeEventListener('pointercancel', finishPointer);
        root.removeEventListener('lostpointercapture', finishPointer);
        if (root.parentNode) root.parentNode.removeChild(root);
        if (changedPosition) container.style.position = prevPos;
      },
    };
  }

  window.GNJoystick = { create: create };
})();
