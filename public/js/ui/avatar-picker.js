// public/js/ui/avatar-picker.js
// The avatar picker, shared by the lobby ("my avatar and name") and the waiting room.
//   AvatarPicker.open({ title, avatar, onAvatar })                 pick one and it closes
//   AvatarPicker.open({ title, avatar, name, onAvatar, onName })   with a name field; stays open until Done
//   AvatarPicker.mark(id)                                          the avatar changed elsewhere
// Needs ui/avatar.js and ui/sheet.js.
(function(root) {
  var sheet = null, grid = null;

  function t(key) { return typeof root._t === 'function' ? root._t(key) : key; }

  function mark(current) {
    if (!grid) return;
    grid.querySelectorAll('.avatar-btn').forEach(function(b) {
      var on = b.dataset.avatar === current;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function nameField(opts) {
    var label = document.createElement('label');
    label.className = 'avatar-name';
    var text = document.createElement('span');
    text.textContent = t('profile_name');
    var input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 8;
    input.autocomplete = 'off';
    input.placeholder = t('name_placeholder');
    input.value = opts.name || '';
    input.addEventListener('input', function() { opts.onName(input.value); });
    input.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sheet.close(); }
    });
    label.appendChild(text);
    label.appendChild(input);
    return label;
  }

  function open(opts) {
    if (!sheet) sheet = root.GNUI.sheet({ id: 'avatarPicker', desktopDialog: true, title: '' });
    if (sheet.isOpen()) return;
    var withName = typeof opts.onName === 'function';
    var box = document.createElement('div');
    if (withName) box.appendChild(nameField(opts));

    grid = document.createElement('div');
    grid.className = 'avatar-grid';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', t('choose_avatar'));
    root.AvatarUI.list().forEach(function(id, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-btn';
      btn.dataset.avatar = id;
      btn.setAttribute('aria-label', t('avatar_n').replace('%s', i + 1));
      btn.innerHTML = root.AvatarUI.html(id, 'fill');
      btn.addEventListener('click', function() {
        mark(id);
        opts.onAvatar(id);
        if (!withName) sheet.close();
      });
      grid.appendChild(btn);
    });
    box.appendChild(grid);

    if (withName) {
      var wrap = document.createElement('div');
      wrap.className = 'ui-sheet-done-wrap';
      var done = document.createElement('button');
      done.type = 'button';
      done.className = 'btn btn-accent btn-sm ui-sheet-done';
      done.textContent = t('ui_done');
      done.addEventListener('click', function() { sheet.close(); });
      wrap.appendChild(done);
      box.appendChild(wrap);
    }

    mark(opts.avatar);
    sheet.el.querySelector('.ui-sheet-title').textContent = opts.title || t('choose_avatar');
    sheet.setContent(box);
    sheet.open();
  }

  root.AvatarPicker = { open: open, mark: mark };
})(typeof window !== 'undefined' ? window : globalThis);
