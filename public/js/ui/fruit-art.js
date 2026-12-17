// public/js/ui/fruit-art.js — the 11 merge fruits, cut from one painted atlas (scripts/build-fruit-atlas.py).
// Every fruit fills exactly the circle the physics uses, so what touches on screen touches in the simulation.
(function () {
  'use strict';
  var SRC = '/assets/fruits/fruits.webp', CELL = 384, COLS = 4, ROWS = 3, COUNT = 11;
  // Shown for the moment before the atlas has loaded
  var PLAIN = ['#a3122b', '#e2383c', '#5b3a86', '#f2921d', '#f3d24a', '#86b93a', '#d9331f', '#f39a80', '#dc9a2c', '#7a4c2b', '#3f8a3a'];
  var img = null, ready = false, cache = {}, cached = 0;

  function load() {
    if (img) return;
    img = new Image();
    img.onload = function () { ready = true; };
    img.src = SRC;
  }

  // Scaled once per size: shrinking the big cell on every frame would be slow and shimmer
  function sprite(type, px) {
    var key = type + '@' + px;
    if (cache[key]) return cache[key];
    if (cached > 60) { cache = {}; cached = 0; } // sizes pile up while a window is being resized
    var cv = document.createElement('canvas');
    cv.width = cv.height = px;
    var c = cv.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, type % COLS * CELL, Math.floor(type / COLS) * CELL, CELL, CELL, 0, 0, px, px);
    cached++;
    return (cache[key] = cv);
  }

  window.FruitArt = {
    count: COUNT,
    load: load,
    // Draw fruit `type` centred on x,y with radius r (CSS px). scale stretches the sprite for the merge swell;
    // dpr is the canvas backing-store scale.
    draw: function (ctx, type, x, y, r, angle, scale, dpr) {
      if (!(type >= 0 && type < COUNT) || !(r > 0)) return;
      load();
      ctx.save();
      ctx.translate(x, y);
      if (scale && scale !== 1) ctx.scale(scale, scale);
      if (ready) {
        ctx.rotate(angle || 0);
        ctx.drawImage(sprite(type, Math.max(8, Math.ceil(r * 2 * (dpr || 1)))), -r, -r, r * 2, r * 2);
      } else {
        ctx.fillStyle = PLAIN[type];
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    },
    // CSS background for a DOM element of any square size
    css: function (type) {
      return 'background:url(' + SRC + ') ' + (type % COLS) / (COLS - 1) * 100 + '% ' + Math.floor(type / COLS) / (ROWS - 1) * 100 + '%/' + COLS * 100 + '% ' + ROWS * 100 + '% no-repeat';
    }
  };
})();
