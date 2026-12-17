// public/js/ui/seat-wait.js
// The table waits for someone: the host's question (a bot plays on / remove / wait a bit) and the
// cover on the page of the player whose seat a bot is playing. When to ask is the server's call (checkWaiting).
(function() {
  var bar = null;   // { el, index }
  var cover = null;

  function t(key, name) { return String(window._t(key)).replace('%s', function() { return name; }); }

  function button(cls, label, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm ' + cls;
    b.textContent = label;
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  function close(index) {
    if (!bar || (index !== undefined && bar.index !== index)) return;
    window.GNConfirmTap.reset('seat-remove');
    bar.el.remove();
    bar = null;
  }

  // msg: { index, name, reason: 'idle' | 'away', seconds, canBot }; answer('bot' | 'remove' | 'wait')
  function ask(msg, answer) {
    close();
    var el = document.createElement('div');
    el.className = 'seat-wait';
    el.setAttribute('role', 'alertdialog');
    var text = document.createElement('p');
    text.className = 'seat-wait-text';
    text.textContent = t(msg.reason === 'away' ? 'seat_wait_away' : 'seat_wait_idle', msg.name || window._t('player'));
    var row = document.createElement('div');
    row.className = 'seat-wait-actions';
    var pick = function(action) { return function() { close(); answer(action); }; };
    if (msg.canBot) row.appendChild(button('btn-primary', window._t('seat_wait_bot'), pick('bot')));
    var remove = button('btn-outline', window._t('seat_wait_remove'));
    row.appendChild(remove);
    row.appendChild(button('btn-outline', window._t('seat_wait_wait'), pick('wait')));
    el.appendChild(text);
    el.appendChild(row);
    document.body.appendChild(el);
    bar = { el: el, index: msg.index };
    window.GNConfirmTap.bind(remove, { key: 'seat-remove', onConfirm: pick('remove') });
  }

  function lent(back) {
    if (cover) return;
    cover = document.createElement('div');
    cover.className = 'seat-lent';
    var box = document.createElement('div');
    box.className = 'seat-lent-box';
    var text = document.createElement('p');
    text.textContent = window._t('seat_lent');
    box.appendChild(text);
    box.appendChild(button('btn-primary', window._t('seat_lent_back'), back));
    cover.appendChild(box);
    document.body.appendChild(cover);
  }

  function returned() {
    if (cover) cover.remove();
    cover = null;
  }

  window.SeatWait = { ask: ask, close: close, lent: lent, returned: returned, isLent: function() { return !!cover; } };
})();
