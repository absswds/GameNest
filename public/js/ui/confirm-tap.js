// public/js/ui/confirm-tap.js
// Two-tap confirmation helper for destructive or irreversible buttons.
// First tap arms the button (colour change + countdown); second tap within `ms` fires `onConfirm`.
(function() {
  var STYLE_ID = 'gn-confirm-tap-styles';
  var STYLES = [
    '.gn-confirm-armed {',
    '  background: #991b1b !important;',
    '  color: #ffffff !important;',
    '  border-color: #fbbf24 !important;',
    '  box-shadow: 0 0 0 2px rgba(251, 191, 36, 0.85) !important;',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .gn-confirm-armed { transition: none !important; animation: none !important; }',
    '}'
  ].join('\n');

  var armedByKey = Object.create(null);

  function ensureStyles() {
    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce(STYLE_ID, STYLES);
      return;
    }
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = STYLES;
    document.head.appendChild(st);
  }

  function defaultConfirmLabel() {
    if (typeof window._t === 'function') {
      var res = window._t('ui_tap_again_confirm');
      if (res && res !== 'ui_tap_again_confirm') return res;
    }
    return '再点确认';
  }

  function formatArmedLabel(confirmLabel, remMs) {
    var secs = Math.max(1, Math.ceil(remMs / 1000));
    var base = confirmLabel || defaultConfirmLabel();
    if (base.indexOf('%s') !== -1) {
      return base.replace('%s', String(secs));
    }
    return base + ' (' + secs + 's)';
  }

  function clearTimer(rec) {
    if (rec && rec.timer) {
      clearInterval(rec.timer);
      rec.timer = null;
    }
  }

  function applyUnarmed(button, label) {
    if (!button) return;
    button.classList.remove('gn-confirm-armed');
    if (typeof button.removeAttribute === 'function') {
      button.removeAttribute('data-confirm-armed');
    }
    if (label !== undefined && label !== null) {
      button.textContent = label;
      var plain = button.innerHTML, drawn = window.GameIcons ? window.GameIcons.inHtml(plain) : plain;
      if (drawn !== plain) button.innerHTML = drawn;
    }
  }

  function applyArmed(button, confirmLabel, remMs) {
    if (!button) return;
    button.classList.add('gn-confirm-armed');
    if (typeof button.setAttribute === 'function') {
      button.setAttribute('data-confirm-armed', '1');
    }
    button.textContent = formatArmedLabel(confirmLabel, remMs);
  }

  function resetKey(key) {
    if (!key || !armedByKey[key]) return;
    var rec = armedByKey[key];
    clearTimer(rec);
    delete armedByKey[key];
    if (rec.button && rec.button.isConnected !== false) {
      applyUnarmed(rec.button, rec.label);
    }
  }

  function resetPrefix(prefix) {
    if (!prefix) return;
    Object.keys(armedByKey).forEach(function(k) {
      if (k.indexOf(prefix) === 0) resetKey(k);
    });
  }

  function reset(target) {
    if (!target) return;
    if (typeof target === 'string') {
      resetKey(target);
      return;
    }
    var st = target._gnConfirmState;
    if (st) st.disarm();
  }

  function bind(button, opts) {
    if (!button) return null;
    opts = opts || {};
    ensureStyles();

    var label = opts.label !== undefined && opts.label !== null ? String(opts.label) : String(button.textContent || '');
    var confirmLabel = opts.confirmLabel !== undefined && opts.confirmLabel !== null ? String(opts.confirmLabel) : defaultConfirmLabel();
    var ms = typeof opts.ms === 'number' && opts.ms > 0 ? opts.ms : 3000;
    var onConfirm = typeof opts.onConfirm === 'function' ? opts.onConfirm : function() {};
    var key = opts.key ? String(opts.key) : '';

    // Clean up any prior binding on this exact button element
    if (button._gnConfirmState) {
      button._gnConfirmState.detach();
    }

    var localRec = {
      deadline: 0,
      timer: null,
      button: button,
      label: label
    };

    function getRec() {
      if (key) {
        return armedByKey[key] || null;
      }
      return localRec.deadline > 0 ? localRec : null;
    }

    function disarm() {
      var rec = getRec();
      clearTimer(rec);
      localRec.deadline = 0;
      if (key && armedByKey[key]) {
        delete armedByKey[key];
      }
      applyUnarmed(button, label);
    }

    function syncTick() {
      var rec = getRec();
      if (!rec || button.isConnected === false || button.disabled) {
        if (!rec || button.disabled) {
          disarm();
        } else {
          clearTimer(rec);
        }
        return;
      }
      var rem = rec.deadline - Date.now();
      if (rem <= 0) {
        disarm();
        return;
      }
      applyArmed(button, confirmLabel, rem);
    }

    function arm() {
      var deadline = Date.now() + ms;
      var rec;
      if (key) {
        if (armedByKey[key]) clearTimer(armedByKey[key]);
        rec = armedByKey[key] = {
          deadline: deadline,
          timer: null,
          button: button,
          label: label
        };
      } else {
        clearTimer(localRec);
        localRec.deadline = deadline;
        localRec.button = button;
        localRec.label = label;
        rec = localRec;
      }
      applyArmed(button, confirmLabel, ms);
      rec.timer = setInterval(syncTick, 200);
    }

    function onClick(e) {
      if (button.disabled) return;
      var rec = getRec();
      if (rec && rec.deadline > Date.now()) {
        disarm();
        onConfirm(e);
      } else {
        arm();
      }
    }

    function detach() {
      if (typeof button.removeEventListener === 'function') {
        button.removeEventListener('click', onClick);
      }
      clearTimer(localRec);
      if (key && armedByKey[key] && armedByKey[key].button === button) {
        clearTimer(armedByKey[key]);
      }
      button._gnConfirmState = null;
    }

    button.addEventListener('click', onClick);
    button._gnConfirmState = {
      disarm: disarm,
      detach: detach
    };

    // If an armed record exists for `key`, re-attach timer and visual state to the newly built button
    if (key && armedByKey[key]) {
      var existing = armedByKey[key];
      var rem = existing.deadline - Date.now();
      if (rem > 0 && !button.disabled) {
        clearTimer(existing);
        existing.button = button;
        existing.label = label;
        applyArmed(button, confirmLabel, rem);
        existing.timer = setInterval(syncTick, 200);
      } else {
        disarm();
      }
    } else {
      applyUnarmed(button, label);
    }

    return { disarm: disarm, detach: detach };
  }

  window.GNConfirmTap = {
    bind: bind,
    reset: reset,
    resetPrefix: resetPrefix
  };
})();
