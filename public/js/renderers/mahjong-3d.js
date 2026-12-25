// public/js/renderers/mahjong-3d.js
// Lazy-loaded Three.js 3D Mahjong table renderer for GameNest (fullscreen landscape).
// Exposes window.Mahjong3D = { create(container, opts) }.
(function() {
  var THREE = null;
  var threePromise = null;

  function loadThree() {
    if (THREE) return Promise.resolve(THREE);
    if (!threePromise) {
      threePromise = import('/vendor/three.module.min.js').then(function(mod) {
        THREE = mod;
        return mod;
      });
    }
    return threePromise;
  }

  function isReducedMotion() {
    if (window.Motion && typeof window.Motion.reduced === 'function') {
      return !!window.Motion.reduced();
    }
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function easeOutCubic(t) {
    var u = 1 - clamp(t, 0, 1);
    return 1 - u * u * u;
  }

  // Canonical list of all 34 Mahjong tile faces.
  var ALL_TILE_SPECS = (function() {
    var list = [];
    var suits = ['wan', 'tong', 'tiao'];
    for (var si = 0; si < suits.length; si++) {
      for (var n = 1; n <= 9; n++) list.push({ k: suits[si], n: n });
    }
    for (var fn = 1; fn <= 4; fn++) list.push({ k: 'feng', n: fn });
    for (var jn = 1; jn <= 3; jn++) list.push({ k: 'jian', n: jn });
    return list;
  })();

  function tileKey(tile) {
    if (!tile || tile.k === undefined || tile.n === undefined) return '';
    return tile.k + ':' + tile.n;
  }

  // Atlas layout: 16 cols x 5 rows on 2048x1024 (cell 128x180, used height 900).
  // Slots 0..33 = full detail, slots 34..67 = simplified detail, slot 68 = blank ivory.
  var ATLAS_W = 2048;
  var ATLAS_H = 1024;
  var ATLAS_COLS = 16;
  var CELL_W = 128;
  var CELL_H = 180;
  var CELL_PAD_X = 10;
  var CELL_PAD_Y = 14;
  var INNER_W = CELL_W - CELL_PAD_X * 2;
  var INNER_H = CELL_H - CELL_PAD_Y * 2;

  // Optional painted faces: public/assets/mahjong-tiles/manifest.json maps "wan:1" -> "wan-1.webp".
  // A tile with a loaded image uses it; every other tile keeps the drawn MahjongFaceArt face.
  var TILE_IMG_BASE = '/assets/mahjong-tiles/';
  var tileImages = {};
  var tileImagesRequested = false;

  function loadTileImages(onLoaded) {
    if (tileImagesRequested || typeof fetch !== 'function') return;
    tileImagesRequested = true;
    fetch(TILE_IMG_BASE + 'manifest.json').then(function(r) {
      return r.ok ? r.json() : null;
    }).then(function(m) {
      var files = m && m.files;
      if (!files) return;
      Object.keys(files).forEach(function(key) {
        var img = new Image();
        img.onload = function() { tileImages[key] = img; onLoaded(); };
        img.src = TILE_IMG_BASE + files[key];
      });
    }).catch(function() {});
  }

  function drawAtlasCanvas(canvas) {
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
    ctx.fillStyle = '#f3f2eb';
    ctx.fillRect(0, 0, ATLAS_W, ATLAS_H);

    var art = window.MahjongFaceArt;
    var count = ALL_TILE_SPECS.length;

    function drawCell(slotIdx, tile, simplified) {
      var col = slotIdx % ATLAS_COLS;
      var row = Math.floor(slotIdx / ATLAS_COLS);
      var cx = col * CELL_W;
      var cy = row * CELL_H;

      var grad = ctx.createLinearGradient(cx, cy + CELL_PAD_Y, cx, cy + CELL_PAD_Y + INNER_H);
      grad.addColorStop(0, '#fcfbf7');
      grad.addColorStop(0.55, '#f4f3ec');
      grad.addColorStop(1, '#e3e2da');
      ctx.fillStyle = grad;
      ctx.fillRect(cx, cy, CELL_W, CELL_H);

      var ix = cx + CELL_PAD_X;
      var iy = cy + CELL_PAD_Y;

      var img = tile && tileImages[tileKey(tile)];
      if (img) {
        // contain-fit, centred, so a slightly different aspect never crops the art
        var sc = Math.min(INNER_W / img.width, INNER_H / img.height);
        var dw = img.width * sc, dh = img.height * sc;
        ctx.drawImage(img, ix + (INNER_W - dw) / 2, iy + (INNER_H - dh) / 2, dw, dh);
      } else if (tile && art && typeof art.drawTileFaceArt === 'function') {
        art.drawTileFaceArt(ctx, ix, iy, INNER_W, INNER_H, tile, simplified);
      }
    }

    for (var i = 0; i < count; i++) {
      drawCell(i, ALL_TILE_SPECS[i], false);
      drawCell(count + i, ALL_TILE_SPECS[i], true);
    }
    drawCell(count * 2, null, false);
  }

  function cellUvRect(slotIdx) {
    var col = slotIdx % ATLAS_COLS;
    var row = Math.floor(slotIdx / ATLAS_COLS);
    var x0 = col * CELL_W + CELL_PAD_X;
    var y0 = row * CELL_H + CELL_PAD_Y;
    var x1 = x0 + INNER_W;
    var y1 = y0 + INNER_H;
    return {
      u0: x0 / ATLAS_W,
      u1: x1 / ATLAS_W,
      v0: 1 - y1 / ATLAS_H,
      v1: 1 - y0 / ATLAS_H
    };
  }

  // Build rounded rectangle Shape centered at (0, 0).
  function createRoundedRectShape(three, w, h, r) {
    var s = new three.Shape();
    var hw = w * 0.5;
    var hh = h * 0.5;
    var rr = Math.min(r, hw * 0.45, hh * 0.45);
    s.moveTo(-hw + rr, -hh);
    s.lineTo(hw - rr, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
    s.lineTo(hw, hh - rr);
    s.quadraticCurveTo(hw, hh, hw - rr, hh);
    s.lineTo(-hw + rr, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
    s.lineTo(-hw, -hh + rr);
    s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
    return s;
  }

  // Merge two non-indexed BufferGeometries with vertex color tints.
  function createTwoLayerTileGeometry(three) {
    var w = 1.0;
    var h = 1.4;
    var r = 0.11;
    var shape = createRoundedRectShape(three, w, h, r);

    var bevelT = 0.035;
    var bevelS = 0.032;
    var frontDepth = 0.41;
    var backDepth = 0.21;

    var frontGeo = new three.ExtrudeGeometry(shape, {
      depth: frontDepth,
      bevelEnabled: true,
      bevelThickness: bevelT,
      bevelSize: bevelS,
      bevelSegments: 2,
      curveSegments: 4
    });
    // Back bevel of front layer meets z = 0; total span [0, frontDepth + 2*bevelT]
    frontGeo.translate(0, 0, bevelT);

    var backGeo = new three.ExtrudeGeometry(shape, {
      depth: backDepth,
      bevelEnabled: true,
      bevelThickness: bevelT,
      bevelSize: bevelS,
      bevelSegments: 2,
      curveSegments: 4
    });
    // Front bevel of back layer meets z = 0; spans [-(backDepth + 2*bevelT), 0]
    backGeo.translate(0, 0, -(backDepth + bevelT));

    // Center along Z around 0: total z in [-(backDepth+2*bevelT), +(frontDepth+2*bevelT)]
    var zMin = -(backDepth + 2 * bevelT);
    var zMax = frontDepth + 2 * bevelT;
    var zShift = -(zMin + zMax) * 0.5;
    frontGeo.translate(0, 0, zShift);
    backGeo.translate(0, 0, zShift);

    var fPos = frontGeo.getAttribute('position');
    var fNorm = frontGeo.getAttribute('normal');
    var bPos = backGeo.getAttribute('position');
    var bNorm = backGeo.getAttribute('normal');

    var totalVerts = fPos.count + bPos.count;
    var positions = new Float32Array(totalVerts * 3);
    var normals = new Float32Array(totalVerts * 3);
    var colors = new Float32Array(totalVerts * 3);

    positions.set(fPos.array, 0);
    positions.set(bPos.array, fPos.count * 3);
    normals.set(fNorm.array, 0);
    normals.set(bNorm.array, fNorm.count * 3);

    var cIvory = new three.Color('#f7f0db');
    var cGreen = new three.Color('#276b59');

    for (var i = 0; i < fPos.count; i++) {
      colors[i * 3] = cIvory.r;
      colors[i * 3 + 1] = cIvory.g;
      colors[i * 3 + 2] = cIvory.b;
    }
    var offset = fPos.count * 3;
    for (var j = 0; j < bPos.count; j++) {
      colors[offset + j * 3] = cGreen.r;
      colors[offset + j * 3 + 1] = cGreen.g;
      colors[offset + j * 3 + 2] = cGreen.b;
    }

    frontGeo.dispose();
    backGeo.dispose();

    var merged = new three.BufferGeometry();
    merged.setAttribute('position', new three.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new three.BufferAttribute(normals, 3));
    merged.setAttribute('color', new three.BufferAttribute(colors, 3));
    merged.computeBoundingSphere();
    merged.computeBoundingBox();

    return {
      geometry: merged,
      frontZ: zMax + zShift,
      backZ: zMin + zShift,
      width: w + bevelS * 2,
      height: h + bevelS * 2,
      depth: zMax - zMin
    };
  }

  function createFacePlaneGeometry(three, uvRect, w, h) {
    var geo = new three.PlaneGeometry(w, h);
    var uv = geo.getAttribute('uv');
    for (var i = 0; i < uv.count; i++) {
      var ux = uv.getX(i);
      var uy = uv.getY(i);
      uv.setXY(
        i,
        uvRect.u0 + (uvRect.u1 - uvRect.u0) * ux,
        uvRect.v0 + (uvRect.v1 - uvRect.v0) * uy
      );
    }
    uv.needsUpdate = true;
    return geo;
  }

  function createHighlightFrameGeometry(three, w, h, border) {
    var outer = createRoundedRectShape(three, w, h, 0.11);
    var hole = createRoundedRectShape(three, w - border * 2, h - border * 2, 0.08);
    outer.holes.push(hole);
    return new three.ShapeGeometry(outer, 4);
  }

  function createFeltTexture(three, maxAnisotropy) {
    var size = 512;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');

    var grad = ctx.createRadialGradient(size * 0.5, size * 0.48, 24, size * 0.5, size * 0.5, size * 0.72);
    grad.addColorStop(0, '#326f50');
    grad.addColorStop(0.5, '#215239');
    grad.addColorStop(0.85, '#163b28');
    grad.addColorStop(1, '#102b1d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Deterministic woven felt micro-texture
    var imgData = ctx.getImageData(0, 0, size, size);
    var d = imgData.data;
    var seed = 1337;
    for (var p = 0; p < d.length; p += 4) {
      seed = (seed * 1664525 + 1013904223) | 0;
      var n = ((seed >>> 24) & 255) - 128;
      var delta = (n * 7) >> 7;
      d[p] = clamp(d[p] + delta, 0, 255);
      d[p + 1] = clamp(d[p + 1] + delta, 0, 255);
      d[p + 2] = clamp(d[p + 2] + delta, 0, 255);
    }
    ctx.putImageData(imgData, 0, 0);

    // Subtle geometric center diamond inlay
    ctx.strokeStyle = 'rgba(200, 164, 92, 0.13)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.17);
    ctx.lineTo(size * 0.83, size * 0.5);
    ctx.lineTo(size * 0.5, size * 0.83);
    ctx.lineTo(size * 0.17, size * 0.5);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.25);
    ctx.lineTo(size * 0.75, size * 0.5);
    ctx.lineTo(size * 0.5, size * 0.75);
    ctx.lineTo(size * 0.25, size * 0.5);
    ctx.closePath();
    ctx.stroke();

    var tex = new three.CanvasTexture(canvas);
    tex.colorSpace = three.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy || 1);
    tex.needsUpdate = true;
    return tex;
  }

  function drawCompassCanvas(canvas, info) {
    var S = 512;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, S, S);

    // Outer dark jade frame
    ctx.fillStyle = '#122c1f';
    ctx.fillRect(0, 0, S, S);

    ctx.strokeStyle = 'rgba(200, 164, 92, 0.65)';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, S - 20, S - 20);

    var pad = 12;
    var cx = S / 2;
    var cy = S / 2;
    var WINDS = [window.traditionalPieces() ? '東' : '东', '南', '西', '北'];
    var myWind = info.myWind || 0;
    var sideWinds = {
      bottom: WINDS[myWind],
      right: WINDS[(myWind + 1) % 4],
      top: WINDS[(myWind + 2) % 4],
      left: WINDS[(myWind + 3) % 4]
    };

    var sw = 122;
    var bandMid = (pad + (cx - sw)) * 0.5;
    var segs = [
      { key: 'top', p1: [pad, pad], p2: [S - pad, pad], wx: cx, wy: bandMid },
      { key: 'right', p1: [S - pad, pad], p2: [S - pad, S - pad], wx: S - bandMid, wy: cy },
      { key: 'bottom', p1: [S - pad, S - pad], p2: [pad, S - pad], wx: cx, wy: S - bandMid },
      { key: 'left', p1: [pad, S - pad], p2: [pad, pad], wx: bandMid, wy: cy }
    ];

    for (var i = 0; i < segs.length; i++) {
      var seg = segs[i];
      var isAct = info.activePos === seg.key;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(seg.p1[0], seg.p1[1]);
      ctx.lineTo(seg.p2[0], seg.p2[1]);
      ctx.closePath();

      if (isAct) {
        var g = ctx.createLinearGradient(cx, cy, seg.wx, seg.wy);
        g.addColorStop(0, '#f7d568');
        g.addColorStop(1, '#d89b26');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = '#0c1f15';
      }
      ctx.fill();
      ctx.strokeStyle = isAct ? 'rgba(255, 248, 210, 0.78)' : 'rgba(200, 164, 92, 0.35)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.font = 'bold 70px system-ui, "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isAct ? '#1b1404' : 'rgba(218, 236, 225, 0.68)';
      ctx.fillText(sideWinds[seg.key], seg.wx, seg.wy);
      ctx.restore();
    }

    // Center digital display
    ctx.fillStyle = '#07140e';
    ctx.fillRect(cx - sw, cy - sw, sw * 2, sw * 2);
    ctx.strokeStyle = 'rgba(200, 164, 92, 0.72)';
    ctx.lineWidth = 5;
    ctx.strokeRect(cx - sw, cy - sw, sw * 2, sw * 2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var sec = info.secLeft;
    var wall = info.wallCount;
    if (sec !== null && sec !== undefined) {
      ctx.font = '800 148px ui-monospace, "SFMono-Regular", "Cascadia Mono", Consolas, monospace';
      ctx.fillStyle = sec <= 5 ? '#ff7b7b' : '#ffe49c';
      ctx.fillText(String(sec), cx, cy - (wall !== null && wall !== undefined ? 26 : 0));
      if (wall !== null && wall !== undefined) {
        ctx.font = '700 60px ui-monospace, "SFMono-Regular", "Cascadia Mono", Consolas, monospace';
        ctx.fillStyle = 'rgba(180, 235, 205, 0.88)';
        ctx.fillText(String(wall), cx, cy + 78);
      }
    } else if (wall !== null && wall !== undefined) {
      ctx.font = '800 132px ui-monospace, "SFMono-Regular", "Cascadia Mono", Consolas, monospace';
      ctx.fillStyle = '#a8f5ce';
      ctx.fillText(String(wall), cx, cy);
    }
  }

  function create(container, opts) {
    opts = opts || {};
    var destroyed = false;
    var ready = false;
    var renderer = null;
    var scene = null;
    var camera = null;
    var domEl = null;
    var raycaster = null;

    // Tracked resources for disposal
    var geometries = [];
    var materials = [];
    var textures = [];

    // Shared assets
    var tileInfo = null;
    var blockMat = null;
    var faceMat = null;
    var atlasCanvas = null;
    var atlasTex = null;
    var faceGeosFull = {};
    var faceGeosSimp = {};
    var blankFaceGeo = null;
    var hlGeo = null;
    var hlMats = null;
    var wildTintGeo = null;
    var wildTintMat = null;
    var wildBadgeGeo = null;
    var wildBadgeMat = null;
    var lastMarkerMesh = null;

    // Compass
    var compassCanvas = null;
    var compassTex = null;
    var lastCompassKey = '';

    // Tile mesh pool
    var tilePool = [];
    var poolCursor = 0;
    var myHandHitMeshes = [];
    var myHandMeshesByIdx = {};

    // Camera & table framing constants
    var BASE_CAM_Y = 10.2;
    var BASE_CAM_Z = 8.4;
    var BASE_LOOK_Z = 0.55;
    var BASE_FOV = 40;
    var FELT_HALF_Z = 4.85;
    var RIM_THICK = 0.55;
    var RIM_HEIGHT = 0.68;
    var RIM_TOP_Y = 0.14;
    var feltHalfX = 6.2;
    var curViewW = 812;
    var curViewH = 375;

    // Resizable table meshes
    var feltMesh = null;
    var rimNorth = null;
    var rimSouth = null;
    var rimWest = null;
    var rimEast = null;
    var trimNorth = null;
    var trimSouth = null;
    var trimWest = null;
    var trimEast = null;

    // Animation & snapshot state
    var prevSnap = null;
    var activeAnims = []; // { type, id, fromPos, fromQuat, toPos, toQuat, start, duration, arc }
    var liftStates = {};  // tileId -> { current, target }
    var lastViewModel = null;
    var rafId = null;
    var sizeObserver = null;
    var sizeRaf = null;

    function regGeo(g) { geometries.push(g); return g; }
    function regMat(m) { materials.push(m); return m; }
    function regTex(t) { textures.push(t); return t; }

    function initScene(three) {
      if (destroyed) return;
      var w = Math.max(container.clientWidth || window.innerWidth || 812, 100);
      var h = Math.max(container.clientHeight || window.innerHeight || 375, 100);

      renderer = new three.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = three.PCFSoftShadowMap;
      renderer.toneMapping = three.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.04;
      renderer.outputColorSpace = three.SRGBColorSpace;

      domEl = renderer.domElement;
      domEl.className = 'mj-3d-canvas';
      domEl.style.position = 'absolute';
      domEl.style.inset = '0';
      domEl.style.width = '100%';
      domEl.style.height = '100%';
      domEl.style.zIndex = '0';
      domEl.style.pointerEvents = 'none';
      domEl.style.display = 'block';
      if (container.firstChild) container.insertBefore(domEl, container.firstChild);
      else container.appendChild(domEl);

      scene = new three.Scene();
      scene.background = new three.Color('#0c1c14');

      camera = new three.PerspectiveCamera(BASE_FOV, w / h, 0.5, 60);
      raycaster = new three.Raycaster();

      // Lighting: hemisphere + soft shadow directional light
      var hemi = new three.HemisphereLight(0xf6f2e8, 0x163826, 0.92);
      scene.add(hemi);

      var dir = new three.DirectionalLight(0xfff7e6, 1.32);
      dir.position.set(4.2, 13.5, 5.2);
      dir.castShadow = true;
      dir.shadow.mapSize.set(1024, 1024);
      dir.shadow.camera.left = -8.5;
      dir.shadow.camera.right = 8.5;
      dir.shadow.camera.top = 6.5;
      dir.shadow.camera.bottom = -6.5;
      dir.shadow.camera.near = 2;
      dir.shadow.camera.far = 28;
      dir.shadow.bias = -0.0005;
      dir.shadow.normalBias = 0.025;
      scene.add(dir);

      var maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;

      // Table felt (unit plane scaled dynamically per aspect)
      var feltTex = regTex(createFeltTexture(three, maxAniso));
      var feltMat = regMat(new three.MeshStandardMaterial({
        map: feltTex,
        roughness: 0.9,
        metalness: 0.0
      }));
      var feltGeo = regGeo(new three.PlaneGeometry(1.0, 1.0));
      feltMesh = new three.Mesh(feltGeo, feltMat);
      feltMesh.rotation.x = -Math.PI / 2;
      feltMesh.receiveShadow = true;
      scene.add(feltMesh);

      // Raised table rim (4 unit boxes scaled dynamically) + subtle gold inner fillet
      var rimMat = regMat(new three.MeshStandardMaterial({
        color: '#183d2a',
        roughness: 0.42,
        metalness: 0.08
      }));
      var goldTrimMat = regMat(new three.MeshStandardMaterial({
        color: '#c8a45c',
        roughness: 0.35,
        metalness: 0.55
      }));

      var unitBoxGeo = regGeo(new three.BoxGeometry(1.0, 1.0, 1.0));
      function makeRimPart(mat, shadows) {
        var m = new three.Mesh(unitBoxGeo, mat);
        if (shadows) {
          m.receiveShadow = true;
          m.castShadow = true;
        }
        scene.add(m);
        return m;
      }
      rimNorth = makeRimPart(rimMat, true);
      rimSouth = makeRimPart(rimMat, true);
      rimWest = makeRimPart(rimMat, true);
      rimEast = makeRimPart(rimMat, true);
      trimNorth = makeRimPart(goldTrimMat, false);
      trimSouth = makeRimPart(goldTrimMat, false);
      trimWest = makeRimPart(goldTrimMat, false);
      trimEast = makeRimPart(goldTrimMat, false);

      // Center compass block (2.16 x 2.16)
      var compassBaseGeo = regGeo(new three.BoxGeometry(2.16, 0.16, 2.16));
      var compassBaseMat = regMat(new three.MeshStandardMaterial({
        color: '#11291d',
        roughness: 0.45,
        metalness: 0.12
      }));
      var compassBase = new three.Mesh(compassBaseGeo, compassBaseMat);
      compassBase.position.set(0, 0.08, 0);
      compassBase.castShadow = true;
      compassBase.receiveShadow = true;
      scene.add(compassBase);

      compassCanvas = document.createElement('canvas');
      compassCanvas.width = 512;
      compassCanvas.height = 512;
      drawCompassCanvas(compassCanvas, { myWind: 0, activePos: null, secLeft: null, wallCount: null });
      compassTex = regTex(new three.CanvasTexture(compassCanvas));
      compassTex.colorSpace = three.SRGBColorSpace;
      compassTex.anisotropy = Math.min(8, maxAniso);
      var compassTopGeo = regGeo(new three.PlaneGeometry(2.12, 2.12));
      var compassTopMat = regMat(new three.MeshStandardMaterial({
        map: compassTex,
        roughness: 0.45,
        metalness: 0.05
      }));
      var compassTop = new three.Mesh(compassTopGeo, compassTopMat);
      compassTop.rotation.x = -Math.PI / 2;
      compassTop.position.set(0, 0.162, 0);
      compassTop.receiveShadow = true;
      scene.add(compassTop);

      // Shared tile geometry & materials
      tileInfo = createTwoLayerTileGeometry(three);
      regGeo(tileInfo.geometry);

      blockMat = regMat(new three.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.34,
        metalness: 0.04
      }));

      atlasCanvas = document.createElement('canvas');
      atlasCanvas.width = ATLAS_W;
      atlasCanvas.height = ATLAS_H;
      drawAtlasCanvas(atlasCanvas);
      atlasTex = regTex(new three.CanvasTexture(atlasCanvas));
      atlasTex.colorSpace = three.SRGBColorSpace;
      atlasTex.generateMipmaps = true;
      atlasTex.minFilter = three.LinearMipmapLinearFilter;
      atlasTex.magFilter = three.LinearFilter;
      atlasTex.anisotropy = Math.min(8, maxAniso);
      atlasTex.needsUpdate = true;
      loadTileImages(function() {
        if (destroyed || !atlasCanvas || !atlasTex) return;
        drawAtlasCanvas(atlasCanvas);
        atlasTex.needsUpdate = true;
        renderOnce();
      });

      faceMat = regMat(new three.MeshStandardMaterial({
        map: atlasTex,
        roughness: 0.38,
        metalness: 0.02
      }));

      var faceW = 0.92;
      var faceH = 1.32;
      var count = ALL_TILE_SPECS.length;
      for (var k = 0; k < count; k++) {
        var key = tileKey(ALL_TILE_SPECS[k]);
        faceGeosFull[key] = regGeo(createFacePlaneGeometry(three, cellUvRect(k), faceW, faceH));
        faceGeosSimp[key] = regGeo(createFacePlaneGeometry(three, cellUvRect(count + k), faceW, faceH));
      }
      blankFaceGeo = regGeo(createFacePlaneGeometry(three, cellUvRect(count * 2), faceW, faceH));

      // Highlight & wildcard overlays (shared)
      hlGeo = regGeo(createHighlightFrameGeometry(three, 1.0, 1.4, 0.065));
      hlMats = {
        hover: regMat(new three.MeshBasicMaterial({ color: '#e6b845', side: three.DoubleSide })),
        drawn: regMat(new three.MeshBasicMaterial({ color: '#06b6d4', side: three.DoubleSide })),
        last: regMat(new three.MeshBasicMaterial({ color: '#ef7d22', side: three.DoubleSide })),
        void: regMat(new three.MeshBasicMaterial({ color: '#e5534b', side: three.DoubleSide }))
      };

      wildTintGeo = regGeo(new three.PlaneGeometry(0.94, 1.34));
      wildTintMat = regMat(new three.MeshBasicMaterial({
        color: '#f5c451',
        transparent: true,
        opacity: 0.18,
        depthWrite: false
      }));

      var badgeShape = new three.Shape();
      badgeShape.moveTo(-0.47, 0.67);
      badgeShape.lineTo(-0.14, 0.67);
      badgeShape.lineTo(-0.47, 0.34);
      badgeShape.closePath();
      wildBadgeGeo = regGeo(new three.ShapeGeometry(badgeShape));
      wildBadgeMat = regMat(new three.MeshBasicMaterial({ color: '#d99b26' }));

      // Last discard marker cone above river tile
      var markerGeo = regGeo(new three.ConeGeometry(0.11, 0.22, 4));
      markerGeo.rotateX(Math.PI);
      var markerMat = regMat(new three.MeshBasicMaterial({ color: '#f5c451' }));
      lastMarkerMesh = new three.Mesh(markerGeo, markerMat);
      lastMarkerMesh.visible = false;
      scene.add(lastMarkerMesh);

      updateCameraFraming(w, h);
      ready = true;

      // On Android, entering fullscreen / hiding the system bars can grow the
      // container after the last window 'resize' event, leaving the camera
      // framed for the old, shorter size (table stretched, hand pushed off
      // screen). Watch the container itself instead.
      if (typeof ResizeObserver === 'function') {
        sizeObserver = new ResizeObserver(function() {
          if (sizeRaf) return;
          sizeRaf = requestAnimationFrame(function() {
            sizeRaf = null;
            var cw = container.clientWidth, ch = container.clientHeight;
            if (cw > 0 && ch > 0 && (cw !== curViewW || ch !== curViewH)) doResize();
          });
        });
        sizeObserver.observe(container);
      }
    }

    function doResize() {
      if (destroyed || !ready || !renderer) return;
      var w = Math.max(container.clientWidth || window.innerWidth || 812, 100);
      var h = Math.max(container.clientHeight || window.innerHeight || 375, 100);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      updateCameraFraming(w, h);
      if (lastViewModel) buildAndApplyScene(lastViewModel);
      renderOnce();
    }

    function updateCameraFraming(w, h) {
      if (!camera) return;
      curViewW = w;
      curViewH = h;
      var aspect = w / Math.max(1, h);
      // Scale distance out gently on narrower viewports so the full table rim stays inside horizontally
      var distScale = aspect < 1.62 ? (1.62 / Math.max(1.0, aspect)) : 1.0;
      camera.fov = BASE_FOV;
      camera.aspect = aspect;
      camera.position.set(0, BASE_CAM_Y * distScale, BASE_CAM_Z * distScale);
      camera.lookAt(0, 0, BASE_LOOK_Z);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);

      // Compute table horizontal half-width so the table fills the area between left avatars and right tool buttons
      var camDistCenter = Math.hypot(BASE_CAM_Y * distScale, BASE_CAM_Z * distScale - BASE_LOOK_Z);
      var halfVisWCenter = camDistCenter * Math.tan((BASE_FOV * Math.PI / 180) * 0.5) * aspect;
      feltHalfX = clamp(halfVisWCenter * 0.72, 5.4, 7.6);

      if (feltMesh) {
        feltMesh.scale.set(feltHalfX * 2, FELT_HALF_Z * 2, 1);
      }
      var rimCenterY = RIM_TOP_Y - RIM_HEIGHT * 0.5;
      var totalW = feltHalfX * 2 + RIM_THICK * 2;
      if (rimNorth && rimSouth && rimWest && rimEast) {
        rimNorth.scale.set(totalW, RIM_HEIGHT, RIM_THICK);
        rimNorth.position.set(0, rimCenterY, -(FELT_HALF_Z + RIM_THICK * 0.5));
        rimSouth.scale.set(totalW, RIM_HEIGHT, RIM_THICK);
        rimSouth.position.set(0, rimCenterY, FELT_HALF_Z + RIM_THICK * 0.5);
        rimWest.scale.set(RIM_THICK, RIM_HEIGHT, FELT_HALF_Z * 2);
        rimWest.position.set(-(feltHalfX + RIM_THICK * 0.5), rimCenterY, 0);
        rimEast.scale.set(RIM_THICK, RIM_HEIGHT, FELT_HALF_Z * 2);
        rimEast.position.set(feltHalfX + RIM_THICK * 0.5, rimCenterY, 0);
      }
      var trimH = 0.025;
      var trimW = 0.04;
      var trimY = RIM_TOP_Y + 0.005;
      if (trimNorth && trimSouth && trimWest && trimEast) {
        trimNorth.scale.set(feltHalfX * 2 + 0.08, trimH, trimW);
        trimNorth.position.set(0, trimY, -(FELT_HALF_Z + 0.02));
        trimSouth.scale.set(feltHalfX * 2 + 0.08, trimH, trimW);
        trimSouth.position.set(0, trimY, FELT_HALF_Z + 0.02);
        trimWest.scale.set(trimW, trimH, FELT_HALF_Z * 2 + 0.08);
        trimWest.position.set(-(feltHalfX + 0.02), trimY, 0);
        trimEast.scale.set(trimW, trimH, FELT_HALF_Z * 2 + 0.08);
        trimEast.position.set(feltHalfX + 0.02, trimY, 0);
      }
    }

    function acquireTileObj(three) {
      if (poolCursor < tilePool.length) {
        var obj = tilePool[poolCursor++];
        obj.group.visible = true;
        return obj;
      }
      var group = new three.Group();
      var blockMesh = new three.Mesh(tileInfo.geometry, blockMat);
      blockMesh.castShadow = true;
      blockMesh.receiveShadow = true;
      group.add(blockMesh);

      var faceMesh = new three.Mesh(blankFaceGeo, faceMat);
      faceMesh.position.z = tileInfo.frontZ + 0.002;
      faceMesh.receiveShadow = true;
      group.add(faceMesh);

      var hlMesh = new three.Mesh(hlGeo, hlMats.hover);
      hlMesh.position.z = tileInfo.frontZ + 0.005;
      hlMesh.visible = false;
      group.add(hlMesh);

      var wildTint = new three.Mesh(wildTintGeo, wildTintMat);
      wildTint.position.z = tileInfo.frontZ + 0.003;
      wildTint.visible = false;
      group.add(wildTint);

      var wildBadge = new three.Mesh(wildBadgeGeo, wildBadgeMat);
      wildBadge.position.z = tileInfo.frontZ + 0.006;
      wildBadge.visible = false;
      group.add(wildBadge);

      scene.add(group);
      var created = {
        group: group,
        blockMesh: blockMesh,
        faceMesh: faceMesh,
        hlMesh: hlMesh,
        wildTint: wildTint,
        wildBadge: wildBadge
      };
      tilePool.push(created);
      poolCursor++;
      return created;
    }

    function placeTileObj(obj, tile, opts) {
      var faceUp = opts.faceUp !== false;
      var simplified = !!opts.simplified;
      var key = tile ? tileKey(tile) : '';
      if (faceUp && key && (faceGeosFull[key] || faceGeosSimp[key])) {
        obj.faceMesh.geometry = simplified ? faceGeosSimp[key] : faceGeosFull[key];
        obj.faceMesh.visible = true;
      } else {
        obj.faceMesh.visible = false;
      }

      if (opts.hl && hlMats[opts.hl]) {
        obj.hlMesh.material = hlMats[opts.hl];
        obj.hlMesh.visible = true;
      } else {
        obj.hlMesh.visible = false;
      }

      var showWild = faceUp && !!opts.isWild;
      obj.wildTint.visible = showWild;
      obj.wildBadge.visible = showWild;

      obj.blockMesh.userData.handIndex = (opts.handIndex !== undefined) ? opts.handIndex : -1;
      obj.group.scale.set(opts.sx, opts.sy, opts.sz);
      obj.group.position.copy(opts.pos);
      obj.group.quaternion.copy(opts.quat);
    }

    // Orient a flat tile lying on the felt (face pointing +Y, top of tile pointing along yaw dir).
    function flatQuat(three, rotY) {
      var q1 = new three.Quaternion().setFromAxisAngle(new three.Vector3(1, 0, 0), -Math.PI / 2);
      var q2 = new three.Quaternion().setFromAxisAngle(new three.Vector3(0, 1, 0), rotY);
      return q2.multiply(q1);
    }

    function sideClaimYawOffset(ownerPos, fromPos) {
      if (!fromPos || fromPos === ownerPos) return 0;
      var order = ['bottom', 'right', 'top', 'left'];
      var oi = order.indexOf(ownerPos);
      var fi = order.indexOf(fromPos);
      if (oi < 0 || fi < 0) return Math.PI / 2;
      var rel = (fi - oi + 4) % 4;
      if (rel === 3) return Math.PI / 2;  // from upstream (left)
      if (rel === 1) return -Math.PI / 2; // from downstream (right)
      return Math.PI / 2;                 // from across
    }

    function buildAndApplyScene(vm) {
      if (!ready || destroyed) return;
      var three = THREE;

      // Update compass texture if changed
      var myWind = ((vm.playerIndex - vm.dealerIndex) % 4 + 4) % 4;
      var activePos = null;
      for (var si = 0; si < vm.seats.length; si++) {
        if (vm.seats[si].index === vm.activeActor) {
          activePos = vm.seats[si].pos;
          break;
        }
      }
      var compKey = myWind + '|' + (activePos || '') + '|' + vm.turnSecondsLeft + '|' + vm.wallCount;
      if (compKey !== lastCompassKey) {
        lastCompassKey = compKey;
        drawCompassCanvas(compassCanvas, {
          myWind: myWind,
          activePos: activePos,
          secLeft: vm.turnSecondsLeft,
          wallCount: vm.wallCount
        });
        compassTex.needsUpdate = true;
      }

      poolCursor = 0;
      myHandHitMeshes = [];
      myHandMeshesByIdx = {};
      lastMarkerMesh.visible = false;

      var now = performance.now();
      var reduced = isReducedMotion();
      var wildKey = vm.wildcard ? tileKey(vm.wildcard) : '';

      var curSnap = {
        roundNumber: vm.roundNumber,
        riverById: {},
        handPosById: {},
        seatHandOrigin: {},
        meldCounts: {}
      };

      var baseFrontZ = tileInfo.frontZ;
      var baseD = tileInfo.depth;

      // Helper to record animations only when snapshot changes and !vm.skipAnim
      var canAnim = !vm.skipAnim && prevSnap !== null && prevSnap.roundNumber === vm.roundNumber && !reduced;
      if (vm.skipAnim || (prevSnap && prevSnap.roundNumber !== vm.roundNumber)) {
        activeAnims = [];
        liftStates = {};
      }

      // Prune finished animations
      activeAnims = activeAnims.filter(function(a) { return (now - a.start) < a.duration; });
      var animById = {};
      for (var ai = 0; ai < activeAnims.length; ai++) {
        animById[activeAnims[ai].id] = activeAnims[ai];
      }

      var seatsByPos = {};
      for (var s = 0; s < vm.seats.length; s++) {
        seatsByPos[vm.seats[s].pos] = vm.seats[s];
      }

      var tableScaleX = clamp(feltHalfX / 5.5, 1.0, 1.38);

      // 1. Walls: 2-3 two-high stacks in top-left and bottom-right inner corners
      if (vm.wallCount !== null && vm.wallCount > 0) {
        var ws = 0.44 * Math.min(1.12, tableScaleX * 0.96);
        var wThick = baseD * ws * 0.72;
        var wStep = ws * 1.12;
        var wQ = flatQuat(three, 0);
        function placeWallCluster(coords, maxStacks, isBot) {
          for (var wi = 0; wi < maxStacks; wi++) {
            var stacks = (isBot && wi === maxStacks - 1 && vm.wallCount === 1) ? 1 : 2;
            for (var lv = 0; lv < stacks; lv++) {
              var wObj = acquireTileObj(three);
              placeTileObj(wObj, null, {
                faceUp: false,
                sx: ws,
                sy: ws,
                sz: ws * 0.72,
                pos: new three.Vector3(coords[wi][0], wThick * (0.5 + lv), coords[wi][1]),
                quat: wQ
              });
            }
          }
        }
        // Out toward the rim, past where a long river row ends; as the wall shrinks
        // the stacks nearest the river go first (coords run outermost-first).
        var wxTop = -feltHalfX * 0.70;
        var wxBot = feltHalfX * 0.70;
        var topStacks = vm.wallCount >= 36 ? 3 : (vm.wallCount >= 14 ? 2 : (vm.wallCount >= 4 ? 1 : 0));
        if (topStacks > 0) placeWallCluster([[wxTop, -3.35], [wxTop + wStep, -3.35], [wxTop + wStep * 2, -3.35]], topStacks, false);
        var botStacks = vm.wallCount >= 22 ? 3 : (vm.wallCount >= 6 ? 2 : 1);
        placeWallCluster([[wxBot, 3.35], [wxBot - wStep, 3.35], [wxBot - wStep * 2, 3.35]], botStacks, true);
      }

      // 5. My Hand (standing near bottom edge facing camera) + My Melds (flat to the right)
      // Laid out before the other seats so they can keep clear of it (handCoverZ).
      var handCoverZ = Infinity;
      var mySeat = seatsByPos.bottom;
      if (mySeat) {
        var hand = Array.isArray(mySeat.hand) ? mySeat.hand : [];
        var myMelds = mySeat.melds || [];
        var hn = hand.length;

        // Order hand so newly drawn tile sits rightmost
        var drawnIdx = -1;
        var order = [];
        for (var hi = 0; hi < hn; hi++) {
          if (vm.drawnId && hand[hi] && hand[hi].id === vm.drawnId && drawnIdx === -1) {
            drawnIdx = hi;
          } else {
            order.push(hi);
          }
        }
        if (drawnIdx >= 0) order.push(drawnIdx);

        // Fit my hand (14-tile capacity + drawn gap + melds) from the camera projection:
        // spans ~8% to ~88% of canvas width, bottom 4-8 px above the bottom edge.
        var unitW = tileInfo.width;
        var unitH = tileInfo.height;
        var handTiltX = -0.60;
        var handZ = 4.96;
        var heightRatio = 1.07; // slight vertical stretch for standing hand legibility
        var hGapFactor = 0.028;
        var hDrawnGapFactor = 0.19;
        var mScaleRatio = 0.68;
        var mGapFactor = 0.025;
        var mGroupGapFactor = 0.14;
        var handMeldGapFactor = 0.34;

        function computeMySpan(curHs) {
          var curMs = curHs * mScaleRatio;
          var g = curHs * hGapFactor;
          var dg = curHs * hDrawnGapFactor;
          var hw = hn > 0 ? (hn * unitW * curHs + Math.max(0, hn - 1) * g + (drawnIdx >= 0 && hn > 1 ? dg : 0)) : 0;
          var mw = 0;
          var mg = curHs * mGapFactor;
          var mgg = curHs * mGroupGapFactor;
          for (var gIdx = 0; gIdx < myMelds.length; gIdx++) {
            var md = myMelds[gIdx];
            for (var k = 0; k < md.tiles.length; k++) {
              var cl = !md.concealedKong && k === md.claimIdx;
              mw += (cl ? unitH : unitW) * curMs + mg;
            }
            mw += mgg - mg;
          }
          if (myMelds.length > 0) mw -= mgg;
          var hmg = curHs * handMeldGapFactor;
          var total = hw + (hw > 0 && mw > 0 ? hmg : 0) + mw;
          var baseline14 = 14 * unitW * curHs + 13 * g + dg;
          return {
            hw: hw, mw: mw, curMs: curMs, total: total,
            budget: Math.max(total, baseline14),
            gap: g, drawnGap: dg, mGap: mg, mGroupGap: mgg, handMeldGap: hmg
          };
        }

        var targetBotPx = 6;
        var targetBotNdcY = -1 + (targetBotPx / Math.max(100, curViewH)) * 2;
        var cosT = Math.cos(Math.abs(handTiltX));
        var sinT = Math.sin(Math.abs(handTiltX));

        function solveHandBaseY(curHs) {
          var halfLocalH = (unitH * 0.5) * curHs * heightRatio;
          var halfLocalD = (baseD * 0.5) * curHs * 0.88;
          var dy1 = -(halfLocalH * cosT - halfLocalD * sinT);
          var dz1 = halfLocalH * sinT + halfLocalD * cosT;
          var dy2 = -(halfLocalH * cosT + halfLocalD * sinT);
          var dz2 = halfLocalH * sinT - halfLocalD * cosT;
          var lo = -1.5, hi = 2.5;
          for (var it = 0; it < 14; it++) {
            var mid = (lo + hi) * 0.5;
            var p1 = new three.Vector3(0, mid + dy1, handZ + dz1).project(camera);
            var p2 = new three.Vector3(0, mid + dy2, handZ + dz2).project(camera);
            if (Math.min(p1.y, p2.y) < targetBotNdcY) lo = mid;
            else hi = mid;
          }
          return (lo + hi) * 0.5;
        }

        // On narrow (4:3) screens the camera pulls back, and reaching the bottom edge
        // would sink the hand below the tabletop where the table hides half of it.
        // Then keep it standing on the table and bring it nearer the camera instead.
        function minHandBaseY(curHs) {
          return (unitH * 0.5) * curHs * heightRatio * cosT + 0.05;
        }
        function solveHandZ(curHs, baseY) {
          var halfLocalH = (unitH * 0.5) * curHs * heightRatio;
          var halfLocalD = (baseD * 0.5) * curHs * 0.88;
          var dy1 = -(halfLocalH * cosT - halfLocalD * sinT);
          var dz1 = halfLocalH * sinT + halfLocalD * cosT;
          var dy2 = -(halfLocalH * cosT + halfLocalD * sinT);
          var dz2 = halfLocalH * sinT - halfLocalD * cosT;
          var lo = 4.96, hi = Math.max(lo, camera.position.z - 1.5);
          for (var it = 0; it < 16; it++) {
            var mid = (lo + hi) * 0.5;
            var p1 = new three.Vector3(0, baseY + dy1, mid + dz1).project(camera);
            var p2 = new three.Vector3(0, baseY + dy2, mid + dz2).project(camera);
            if (Math.min(p1.y, p2.y) < targetBotNdcY) hi = mid;
            else lo = mid;
          }
          return (lo + hi) * 0.5;
        }
        function placeHandVertically(curHs) {
          handZ = 4.96;
          var y = solveHandBaseY(curHs);
          var yMin = minHandBaseY(curHs);
          if (y < yMin) {
            y = yMin;
            handZ = solveHandZ(curHs, y);
          }
          return y;
        }

        // Two-pass exact camera-space fit for [8% .. 88%] width and 6px bottom margin
        var hs = 0.72;
        var handBaseY = placeHandVertically(hs);
        var handCenterX = 0;
        for (var pass = 0; pass < 2; pass++) {
          var p0 = new three.Vector3(0, handBaseY, handZ).project(camera);
          var p1 = new three.Vector3(1, handBaseY, handZ).project(camera);
          var ndcPerUnit = Math.max(0.01, p1.x - p0.x);
          var targetWorldSpan = 1.60 / ndcPerUnit; // 88% - 8% = 80% -> 1.60 NDC
          handCenterX = -0.04 / ndcPerUnit;        // center of [8%, 88%] = 48% -> -0.04 NDC
          var unitSpan = computeMySpan(1.0);
          hs = targetWorldSpan / Math.max(1, unitSpan.budget);
          handBaseY = placeHandVertically(hs);
        }

        var span = computeMySpan(hs);
        var startX = handCenterX - span.total * 0.5;
        var handSy = hs * heightRatio;
        var handBaseQuat = new three.Quaternion().setFromAxisAngle(new three.Vector3(1, 0, 0), handTiltX);

        var curX = startX;
        var swapSet = {};
        if (Array.isArray(vm.swapSelectedIds)) {
          for (var swi = 0; swi < vm.swapSelectedIds.length; swi++) swapSet[vm.swapSelectedIds[swi]] = true;
        }

        for (var oi = 0; oi < order.length; oi++) {
          var idx = order[oi];
          if (oi === order.length - 1 && idx === drawnIdx && oi > 0) curX += span.drawnGap;
          var tile = hand[idx];
          var tid = tile && tile.id;
          var isDrawn = idx === drawnIdx;
          var isSwap = !!(tid && swapSet[tid]);
          var isHover = vm.hoverIdx === idx;
          var targetLift = isSwap ? 0.24 * hs : (isHover ? 0.18 * hs : (isDrawn ? 0.10 * hs : 0));

          if (tid) {
            if (!liftStates[tid]) {
              liftStates[tid] = { current: targetLift, target: targetLift };
            } else {
              liftStates[tid].target = targetLift;
            }
            if (reduced || !canAnim) liftStates[tid].current = targetLift;
          }
          var lift = tid ? liftStates[tid].current : targetLift;

          // Slide-in animation for newly drawn tile
          var slideDx = 0;
          if (isDrawn && tid && canAnim && prevSnap.drawnId !== vm.drawnId && !animById['draw:' + tid]) {
            var drawAnim = { type: 'draw', id: 'draw:' + tid, start: now, duration: 220 };
            activeAnims.push(drawAnim);
            animById[drawAnim.id] = drawAnim;
          }
          var drawAnimating = tid ? animById['draw:' + tid] : null;
          if (drawAnimating) {
            var dp = easeOutCubic((now - drawAnimating.start) / drawAnimating.duration);
            slideDx = (1 - dp) * hs * 0.9;
          }

          var tileX = curX + (unitW * hs) * 0.5 + slideDx;
          var tileY = handBaseY + lift * Math.cos(handTiltX);
          var tileZ = handZ + lift * Math.sin(handTiltX);
          var pos = new three.Vector3(tileX, tileY, tileZ);

          if (tid) {
            curSnap.handPosById[tid] = { pos: new three.Vector3(curX + (unitW * hs) * 0.5, tileY, tileZ), quat: handBaseQuat.clone() };
          }

          var isVoid = !!(vm.voidSuit && tile && tile.k === vm.voidSuit);
          var hl = (isSwap || isHover) ? 'hover' : (isDrawn ? 'drawn' : (isVoid ? 'void' : null));
          var hObj = acquireTileObj(three);
          placeTileObj(hObj, tile, {
            faceUp: true,
            simplified: false,
            hl: hl,
            isWild: !!(wildKey && tile && tileKey(tile) === wildKey),
            handIndex: idx,
            sx: hs,
            sy: handSy,
            sz: hs * 0.88,
            pos: pos,
            quat: handBaseQuat
          });
          myHandHitMeshes.push(hObj.blockMesh);
          myHandMeshesByIdx[idx] = { obj: hObj, tileId: tid, isVoid: isVoid, baseY: handBaseY, baseZ: handZ, tiltX: handTiltX, hs: hs };

          curX += unitW * hs + span.gap;
        }
        curSnap.drawnId = vm.drawnId;

        // My melds to the right of my hand, slightly larger than river tiles
        if (myMelds.length > 0) {
          var mx = startX + span.hw + (span.hw > 0 ? span.handMeldGap : 0);
          var msMe = span.curMs;
          var mzMe = 4.66;
          var prevMeCnt = prevSnap && prevSnap.meldCounts.bottom !== undefined ? prevSnap.meldCounts.bottom : myMelds.length;
          for (var mg = 0; mg < myMelds.length; mg++) {
            var mdMe = myMelds[mg];
            var isNewMeMeld = canAnim && mg >= prevMeCnt;
            for (var mk = 0; mk < mdMe.tiles.length; mk++) {
              var mt = mdMe.tiles[mk];
              var mFaceDown = mdMe.concealedKong ? (mk === 0 || mk === 3 || !mt) : (mdMe.concealed || !mt);
              var mClaimed = !mdMe.concealedKong && mk === mdMe.claimIdx;
              var mAdv = (mClaimed ? unitH : unitW) * msMe;
              var mCenterZ = mzMe + (mClaimed ? (unitH - unitW) * msMe * 0.25 : 0);
              if (isNewMeMeld && mClaimed && mt && mt.id && prevSnap.riverById[mt.id] && !animById['meld:' + mt.id]) {
                var meFrom = prevSnap.riverById[mt.id];
                var meAnim = { type: 'meld', id: 'meld:' + mt.id, fromPos: meFrom.pos.clone(), fromQuat: meFrom.quat.clone(), start: now, duration: 240 };
                activeAnims.push(meAnim);
                animById[meAnim.id] = meAnim;
              }
              placeMeldGroupTile(mt, mx + mAdv * 0.5, mCenterZ, 0, msMe, mFaceDown, mClaimed, mdMe.fromPos, 'bottom', mt && mt.id);
              mx += mAdv + span.mGap;
            }
            mx += span.mGroupGap - span.mGap;
          }
          curSnap.meldCounts.bottom = myMelds.length;
        } else {
          curSnap.meldCounts.bottom = 0;
        }

        // Where my standing hand starts hiding the felt: the felt depth whose screen
        // height matches the hand's top edge (lifted tiles included). Side seats keep
        // their tiles behind it, so a late-game meld row never slides under my hand.
        if (hn > 0) {
          var topH = (unitH * 0.5) * hs * heightRatio + 0.24 * hs;
          var topD = (baseD * 0.5) * hs * 0.88;
          var handTopNdcY = Math.max(
            new three.Vector3(0, handBaseY + topH * cosT - topD * sinT, handZ - (topH * sinT + topD * cosT)).project(camera).y,
            new three.Vector3(0, handBaseY + topH * cosT + topD * sinT, handZ - (topH * sinT - topD * cosT)).project(camera).y
          );
          var zLo = 0, zHi = FELT_HALF_Z + 1;
          for (var zi = 0; zi < 18; zi++) {
            var zMid = (zLo + zHi) * 0.5;
            if (new three.Vector3(0, 0.12, zMid).project(camera).y > handTopNdcY) zLo = zMid;
            else zHi = zMid;
          }
          handCoverZ = zLo;
        }
      }

      // 2. Opponents standing hands & seat origins for animations
      var oppS = 0.52 * Math.min(1.10, tableScaleX * 0.96);
      var oppH = tileInfo.height * oppS;
      var oppW = tileInfo.width * oppS;
      var oppGap = 0.03;
      var sideHandX = feltHalfX - 0.50;
      var topHandZ = -(FELT_HALF_Z - 0.42);

      // Opponent melds lie flat in line with the standing hand, at the owner's
      // right end (sections 3). Reserve their length first so the hand is laid
      // out in what is left and the two never overlap.
      var OM_S = 0.48, OM_GAP = 0.025, OM_GROUP_GAP = 0.16, MELD_HAND_GAP = 0.22;
      function meldLineLength(melds) {
        if (!melds || !melds.length) return 0;
        var len = 0;
        for (var mg = 0; mg < melds.length; mg++) {
          var md = melds[mg];
          for (var mk = 0; mk < md.tiles.length; mk++) {
            var claimed = !md.concealedKong && mk === md.claimIdx;
            len += (claimed ? tileInfo.height : tileInfo.width) * OM_S + OM_GAP;
          }
          len += OM_GROUP_GAP - OM_GAP;
        }
        return len - (OM_GROUP_GAP - OM_GAP) + MELD_HAND_GAP;
      }
      // Lays cnt tiles evenly inside [a, b], shrinking them if they do not fit.
      function fitHandLine(cnt, a, b) {
        var natural = oppW + oppGap;
        var step = Math.min(natural, (b - a) / Math.max(1, cnt));
        var span = cnt * step;
        return { step: step, scale: oppS * Math.min(1, step / natural), start: (a + b) * 0.5 - span * 0.5 };
      }

      // One opponent hand tile. Hidden: standing, back to us. Round over
      // (seat.revealedHand): knocked down face up toward the table centre; the
      // first time we see it revealed it tips over, tiles staggered.
      curSnap.revealed = {};
      function placeOppHandTile(seat, i, standPos, standQuat, scale, inward, flatYaw) {
        var obj = acquireTileObj(three);
        var tile = seat.revealedHand ? seat.revealedHand[i] : null;
        if (!tile) {
          placeTileObj(obj, null, { faceUp: false, sx: scale, sy: scale, sz: scale * 0.85, pos: standPos, quat: standQuat });
          return;
        }
        curSnap.revealed[seat.index] = true;
        var h = tileInfo.height * scale;
        var flatPos = standPos.clone().addScaledVector(inward, h * 0.5);
        flatPos.y = baseD * scale * 0.85 * 0.5;
        var flatQ = flatQuat(three, flatYaw);
        var rid = 'rev:' + seat.index + ':' + i;
        if (canAnim && !(prevSnap.revealed && prevSnap.revealed[seat.index]) && !animById[rid]) {
          var rAnim = { type: 'reveal', id: rid, start: now + i * 40, duration: 360 };
          activeAnims.push(rAnim);
          animById[rid] = rAnim;
        }
        var pos = flatPos, q = flatQ;
        var ra = animById[rid];
        if (ra) {
          var rt = easeOutCubic((now - ra.start) / ra.duration);
          pos = new three.Vector3().lerpVectors(standPos, flatPos, rt);
          pos.y += Math.sin(rt * Math.PI) * h * 0.15;
          q = new three.Quaternion().slerpQuaternions(standQuat, flatQ, rt);
        }
        placeTileObj(obj, tile, {
          faceUp: true,
          simplified: scale < 0.5,
          isWild: !!(wildKey && tileKey(tile) === wildKey),
          sx: scale, sy: scale, sz: scale * 0.85,
          pos: pos, quat: q
        });
      }

      // Top opponent (their right is our left: melds start at the left end)
      if (seatsByPos.top) {
        var topSeat = seatsByPos.top;
        var tCnt = topSeat.revealedHand ? topSeat.revealedHand.length : (topSeat.handCount || 0);
        var tLineA = -(feltHalfX - 0.60), tLineB = feltHalfX - 0.60;
        var tFit = fitHandLine(tCnt, tLineA + meldLineLength(topSeat.melds), tLineB);
        var tStartX = tFit.start;
        var tTotalW = tCnt * tFit.step;
        var tH = tileInfo.height * tFit.scale;
        var tQ = new three.Quaternion().setFromAxisAngle(new three.Vector3(0, 1, 0), Math.PI);
        curSnap.seatHandOrigin[topSeat.index] = {
          pos: new three.Vector3(tStartX + tTotalW * 0.5, tH * 0.5, topHandZ),
          quat: tQ.clone()
        };
        for (var ti = 0; ti < tCnt; ti++) {
          placeOppHandTile(topSeat, ti, new three.Vector3(tStartX + (ti + 0.5) * tFit.step, tH * 0.5, topHandZ),
            tQ, tFit.scale, new three.Vector3(0, 0, 1), Math.PI);
        }
      }

      // Left & Right opponents
      // Left player's right is +Z (melds at the near end), right player's right is -Z (far end)
      var sideDefs = [
        { posName: 'left', x: -sideHandX, rotY: -Math.PI / 2, meldsAtNear: true },
        { posName: 'right', x: sideHandX, rotY: Math.PI / 2, meldsAtNear: false }
      ];
      var sLineHalf = Math.min(3.4, FELT_HALF_Z - 0.50);
      // Near end of the side seats' line (their melds or hand), kept above my hand
      var sNearZ = Math.min(FELT_HALF_Z - 0.50, handCoverZ - 0.10);
      for (var sdi = 0; sdi < sideDefs.length; sdi++) {
        var sd = sideDefs[sdi];
        var sSeat = seatsByPos[sd.posName];
        if (!sSeat) continue;
        var sCnt = sSeat.revealedHand ? sSeat.revealedHand.length : (sSeat.handCount || 0);
        var sMeldLen = meldLineLength(sSeat.melds);
        var sA = -sLineHalf, sB = Math.min(sLineHalf, sNearZ);
        if (sMeldLen > 0) {
          if (sd.meldsAtNear) sB = sNearZ - sMeldLen;
          else sA = -(FELT_HALF_Z - 0.50) + sMeldLen;
        }
        var sFit = fitHandLine(sCnt, sA, sB);
        var sStep = sFit.step;
        var sScale = sFit.scale;
        var sSpan = sCnt * sStep;
        var sStartZ = sFit.start;
        var sCenterZ = sStartZ + sSpan * 0.5;
        var sQ = new three.Quaternion().setFromAxisAngle(new three.Vector3(0, 1, 0), sd.rotY);
        curSnap.seatHandOrigin[sSeat.index] = {
          pos: new three.Vector3(sd.x, (tileInfo.height * sScale) * 0.5, sCenterZ),
          quat: sQ.clone()
        };
        var sInward = new three.Vector3(sd.x < 0 ? 1 : -1, 0, 0);
        for (var si2 = 0; si2 < sCnt; si2++) {
          placeOppHandTile(sSeat, si2, new three.Vector3(sd.x, (tileInfo.height * sScale) * 0.5, sStartZ + (si2 + 0.5) * sStep),
            sQ, sScale, sInward, sd.rotY);
        }
      }

      // 3. Opponent Melds (near corners, flat on felt)
      var omS = OM_S;
      var omW = tileInfo.width * omS;
      var omH = tileInfo.height * omS;
      var omGap = OM_GAP;
      var omGroupGap = OM_GROUP_GAP;

      function placeMeldGroupTile(tile, x, z, rotY, scale, faceDown, isClaimed, fromPos, ownerPos, tileId) {
        var yaw = rotY + (isClaimed ? sideClaimYawOffset(ownerPos, fromPos) : 0);
        var mQ = flatQuat(three, yaw);
        var mThick = baseD * scale * 0.72;
        var targetPos = new three.Vector3(x, mThick * 0.5, z);

        var drawPos = targetPos;
        var drawQuat = mQ;
        var active = tileId ? animById['meld:' + tileId] : null;
        if (active) {
          var t = easeOutCubic((now - active.start) / active.duration);
          drawPos = new three.Vector3().lerpVectors(active.fromPos, targetPos, t);
          drawPos.y += Math.sin(t * Math.PI) * 0.55;
          drawQuat = new three.Quaternion().slerpQuaternions(active.fromQuat, mQ, t);
        }

        var obj = acquireTileObj(three);
        placeTileObj(obj, tile, {
          faceUp: !faceDown,
          simplified: scale < 0.5,
          isWild: !!(wildKey && tile && tileKey(tile) === wildKey),
          sx: scale,
          sy: scale,
          sz: scale * 0.72,
          pos: drawPos,
          quat: drawQuat
        });
        return { pos: targetPos, quat: mQ };
      }

      // Top opponent melds: top-left corner, growing left-to-right
      if (seatsByPos.top && seatsByPos.top.melds && seatsByPos.top.melds.length) {
        var topM = seatsByPos.top.melds;
        var tmx = -(feltHalfX - 0.60);
        var tmz = -(FELT_HALF_Z - 0.58);
        var prevTopCnt = prevSnap && prevSnap.meldCounts.top !== undefined ? prevSnap.meldCounts.top : topM.length;
        for (var tmg = 0; tmg < topM.length; tmg++) {
          var tmd = topM[tmg];
          var isNewTopMeld = canAnim && tmg >= prevTopCnt;
          for (var tmk = 0; tmk < tmd.tiles.length; tmk++) {
            var tmt = tmd.tiles[tmk];
            var tFaceDown = tmd.concealedKong ? (tmk === 0 || tmk === 3 || !tmt) : (tmd.concealed || !tmt);
            var tClaimed = !tmd.concealedKong && tmk === tmd.claimIdx;
            var tAdv = tClaimed ? omH : omW;
            var tCenterZ = tmz + (tClaimed ? (omH - omW) * 0.25 : 0);
            if (isNewTopMeld && tClaimed && tmt && tmt.id && prevSnap.riverById[tmt.id] && !animById['meld:' + tmt.id]) {
              var tFrom = prevSnap.riverById[tmt.id];
              var tAnim = { type: 'meld', id: 'meld:' + tmt.id, fromPos: tFrom.pos.clone(), fromQuat: tFrom.quat.clone(), start: now, duration: 240 };
              activeAnims.push(tAnim);
              animById[tAnim.id] = tAnim;
            }
            placeMeldGroupTile(tmt, tmx + tAdv * 0.5, tCenterZ, Math.PI, omS, tFaceDown, tClaimed, tmd.fromPos, 'top', tmt && tmt.id);
            tmx += tAdv + omGap;
          }
          tmx += omGroupGap - omGap;
        }
        curSnap.meldCounts.top = topM.length;
      } else {
        curSnap.meldCounts.top = 0;
      }

      // Left opponent melds: bottom-left corner, growing bottom-to-top (-Z)
      if (seatsByPos.left && seatsByPos.left.melds && seatsByPos.left.melds.length) {
        var leftM = seatsByPos.left.melds;
        var lmx = -(feltHalfX - 0.85);
        var lmz = sNearZ;
        var prevLeftCnt = prevSnap && prevSnap.meldCounts.left !== undefined ? prevSnap.meldCounts.left : leftM.length;
        for (var lmg = 0; lmg < leftM.length; lmg++) {
          var lmd = leftM[lmg];
          var isNewLeftMeld = canAnim && lmg >= prevLeftCnt;
          for (var lmk = 0; lmk < lmd.tiles.length; lmk++) {
            var lmt = lmd.tiles[lmk];
            var lFaceDown = lmd.concealedKong ? (lmk === 0 || lmk === 3 || !lmt) : (lmd.concealed || !lmt);
            var lClaimed = !lmd.concealedKong && lmk === lmd.claimIdx;
            var lAdv = lClaimed ? omH : omW;
            var lCenterX = lmx + (lClaimed ? (omH - omW) * 0.25 : 0);
            if (isNewLeftMeld && lClaimed && lmt && lmt.id && prevSnap.riverById[lmt.id] && !animById['meld:' + lmt.id]) {
              var lFrom = prevSnap.riverById[lmt.id];
              var lAnim = { type: 'meld', id: 'meld:' + lmt.id, fromPos: lFrom.pos.clone(), fromQuat: lFrom.quat.clone(), start: now, duration: 240 };
              activeAnims.push(lAnim);
              animById[lAnim.id] = lAnim;
            }
            placeMeldGroupTile(lmt, lCenterX, lmz - lAdv * 0.5, -Math.PI / 2, omS, lFaceDown, lClaimed, lmd.fromPos, 'left', lmt && lmt.id);
            lmz -= lAdv + omGap;
          }
          lmz -= (omGroupGap - omGap);
        }
        curSnap.meldCounts.left = leftM.length;
      } else {
        curSnap.meldCounts.left = 0;
      }

      // Right opponent melds: top-right corner, growing top-to-bottom (+Z)
      if (seatsByPos.right && seatsByPos.right.melds && seatsByPos.right.melds.length) {
        var rightM = seatsByPos.right.melds;
        var rmx = feltHalfX - 0.85;
        var rmz = -(FELT_HALF_Z - 0.50);
        var prevRightCnt = prevSnap && prevSnap.meldCounts.right !== undefined ? prevSnap.meldCounts.right : rightM.length;
        for (var rmg = 0; rmg < rightM.length; rmg++) {
          var rmd = rightM[rmg];
          var isNewRightMeld = canAnim && rmg >= prevRightCnt;
          for (var rmk = 0; rmk < rmd.tiles.length; rmk++) {
            var rmt = rmd.tiles[rmk];
            var rFaceDown = rmd.concealedKong ? (rmk === 0 || rmk === 3 || !rmt) : (rmd.concealed || !rmt);
            var rClaimed = !rmd.concealedKong && rmk === rmd.claimIdx;
            var rAdv = rClaimed ? omH : omW;
            var rCenterX = rmx - (rClaimed ? (omH - omW) * 0.25 : 0);
            if (isNewRightMeld && rClaimed && rmt && rmt.id && prevSnap.riverById[rmt.id] && !animById['meld:' + rmt.id]) {
              var rFrom = prevSnap.riverById[rmt.id];
              var rAnim = { type: 'meld', id: 'meld:' + rmt.id, fromPos: rFrom.pos.clone(), fromQuat: rFrom.quat.clone(), start: now, duration: 240 };
              activeAnims.push(rAnim);
              animById[rAnim.id] = rAnim;
            }
            placeMeldGroupTile(rmt, rCenterX, rmz + rAdv * 0.5, Math.PI / 2, omS, rFaceDown, rClaimed, rmd.fromPos, 'right', rmt && rmt.id);
            rmz += rAdv + omGap;
          }
          rmz += (omGroupGap - omGap);
        }
        curSnap.meldCounts.right = rightM.length;
      } else {
        curSnap.meldCounts.right = 0;
      }

      // 4. Rivers (discards): 4 sides around compass forming a 回 shape, 8 per row, rows grow outward
      var rivS = 0.39;
      var rivThick = baseD * rivS * 0.72;
      var rivW = tileInfo.width * rivS;
      var rivH = tileInfo.height * rivS;
      var rivGap = 0.02;
      var rivStepX = rivW + rivGap;
      var rivStepZ = rivH + rivGap;
      var COLS = 8;
      var compassClear = 1.08 + 0.14;
      // Pinwheel layout (as on a real table): each river starts at its owner's
      // left corner of the compass and runs past the other corner, so a row
      // wider than the compass never overlaps the neighbour's river.
      var rivEdge = compassClear;
      // At most 3 rows: deeper rows ran into the melds and walls near the rim, so a
      // long river grows its rows instead (the pinwheel keeps longer rows apart).
      var RIV_MAX_ROWS = 3, RIV_MAX_COLS = 12;
      function riverCols(n) {
        if (n <= COLS * RIV_MAX_ROWS) return COLS;
        return Math.min(RIV_MAX_COLS, Math.ceil(n / RIV_MAX_ROWS));
      }

      function placeRiverTile(tile, x, z, rotY, seatIndex) {
        var rQ = flatQuat(three, rotY);
        var targetPos = new three.Vector3(x, rivThick * 0.5, z);
        var tid = tile && tile.id;
        if (tid) curSnap.riverById[tid] = { pos: targetPos.clone(), quat: rQ.clone() };

        var isNewDiscard = tid && canAnim && !prevSnap.riverById[tid];
        if (isNewDiscard && !animById['fly:' + tid]) {
          var fromOrigin = prevSnap.handPosById[tid] || prevSnap.seatHandOrigin[seatIndex];
          if (fromOrigin) {
            var flyAnim = {
              type: 'fly',
              id: 'fly:' + tid,
              fromPos: fromOrigin.pos.clone(),
              fromQuat: fromOrigin.quat.clone(),
              start: now,
              duration: 250
            };
            activeAnims.push(flyAnim);
            animById[flyAnim.id] = flyAnim;
          }
        }

        var drawPos = targetPos;
        var drawQuat = rQ;
        var flying = tid ? animById['fly:' + tid] : null;
        if (flying) {
          var fp = easeOutCubic((now - flying.start) / flying.duration);
          drawPos = new three.Vector3().lerpVectors(flying.fromPos, targetPos, fp);
          drawPos.y += Math.sin(fp * Math.PI) * 0.85;
          drawQuat = new three.Quaternion().slerpQuaternions(flying.fromQuat, rQ, fp);
        }

        var isLast = !!(vm.lastDiscardId && tid === vm.lastDiscardId);
        var obj = acquireTileObj(three);
        placeTileObj(obj, tile, {
          faceUp: true,
          simplified: true,
          hl: isLast ? 'last' : null,
          isWild: !!(wildKey && tile && tileKey(tile) === wildKey),
          sx: rivS,
          sy: rivS,
          sz: rivS * 0.72,
          pos: drawPos,
          quat: drawQuat
        });

        if (isLast && !flying) {
          lastMarkerMesh.visible = true;
          lastMarkerMesh.position.set(targetPos.x, rivThick + 0.20, targetPos.z);
        }
      }

      // Bottom river (mine): left-to-right, rows grow +Z
      if (seatsByPos.bottom) {
        var bDisc = seatsByPos.bottom.discards || [];
        var bCols = riverCols(bDisc.length);
        var bZStep = rivStepZ;
        for (var bi = 0; bi < bDisc.length; bi++) {
          var br = Math.floor(bi / bCols);
          var bc = bi % bCols;
          placeRiverTile(bDisc[bi], -rivEdge + rivW * 0.5 + bc * rivStepX, compassClear + rivH * 0.5 + br * bZStep, 0, seatsByPos.bottom.index);
        }
      }

      // Top river: right-to-left from our view, rows grow -Z
      if (seatsByPos.top) {
        var tDisc = seatsByPos.top.discards || [];
        var tCols = riverCols(tDisc.length);
        var tZStep = rivStepZ;
        for (var ti2 = 0; ti2 < tDisc.length; ti2++) {
          var tr = Math.floor(ti2 / tCols);
          var tc = ti2 % tCols;
          placeRiverTile(tDisc[ti2], rivEdge - rivW * 0.5 - tc * rivStepX, -(compassClear + rivH * 0.5 + tr * tZStep), Math.PI, seatsByPos.top.index);
        }
      }

      // Left river: top-to-bottom (-Z to +Z), cols grow -X
      if (seatsByPos.left) {
        var lDisc = seatsByPos.left.discards || [];
        var lCols = riverCols(lDisc.length);
        var lXStep = rivStepZ;
        for (var li = 0; li < lDisc.length; li++) {
          var lr = Math.floor(li / lCols);
          var lc = li % lCols;
          placeRiverTile(lDisc[li], -(compassClear + rivH * 0.5 + lr * lXStep), -rivEdge + rivW * 0.5 + lc * rivStepX, -Math.PI / 2, seatsByPos.left.index);
        }
      }

      // Right river: bottom-to-top (+Z to -Z), cols grow +X
      if (seatsByPos.right) {
        var rDisc = seatsByPos.right.discards || [];
        var rCols = riverCols(rDisc.length);
        var rXStep = rivStepZ;
        for (var ri = 0; ri < rDisc.length; ri++) {
          var rr = Math.floor(ri / rCols);
          var rc = ri % rCols;
          placeRiverTile(rDisc[ri], compassClear + rivH * 0.5 + rr * rXStep, rivEdge - rivW * 0.5 - rc * rivStepX, Math.PI / 2, seatsByPos.right.index);
        }
      }


      // Hide unused pooled tiles
      for (var pi = poolCursor; pi < tilePool.length; pi++) {
        tilePool[pi].group.visible = false;
        tilePool[pi].blockMesh.userData.handIndex = -1;
      }

      prevSnap = curSnap;
    }

    function stepLiftAnimations(dt) {
      var anyMoving = false;
      var speed = Math.min(1, dt / 110);
      for (var idx in myHandMeshesByIdx) {
        var entry = myHandMeshesByIdx[idx];
        var st = entry.tileId ? liftStates[entry.tileId] : null;
        if (!st) continue;
        var diff = st.target - st.current;
        if (Math.abs(diff) > 0.002) {
          st.current += diff * speed;
          anyMoving = true;
        } else if (st.current !== st.target) {
          st.current = st.target;
        }
        entry.obj.group.position.y = entry.baseY + st.current * Math.cos(entry.tiltX);
        entry.obj.group.position.z = entry.baseZ + st.current * Math.sin(entry.tiltX);
      }
      return anyMoving;
    }

    function renderOnce() {
      if (!ready || destroyed || !renderer || !scene || !camera) return;
      renderer.render(scene, camera);
    }

    var lastTickTs = 0;
    function ensureAnimLoop() {
      if (rafId || destroyed) return;
      lastTickTs = performance.now();
      var tick = function(ts) {
        rafId = null;
        if (destroyed || !ready) return;
        var dt = Math.max(1, Math.min(50, ts - lastTickTs));
        lastTickTs = ts;

        var now = performance.now();
        var hasTimeAnim = false;
        for (var i = 0; i < activeAnims.length; i++) {
          if (now - activeAnims[i].start < activeAnims[i].duration) {
            hasTimeAnim = true;
            break;
          }
        }
        if (hasTimeAnim && lastViewModel) {
          buildAndApplyScene(lastViewModel);
        }
        var lifting = !isReducedMotion() && stepLiftAnimations(dt);
        renderOnce();

        if (hasTimeAnim || lifting) {
          rafId = requestAnimationFrame(tick);
        } else if (activeAnims.length > 0) {
          activeAnims = [];
          if (lastViewModel) buildAndApplyScene(lastViewModel);
          renderOnce();
        }
      };
      rafId = requestAnimationFrame(tick);
    }

    function hasPendingAnims() {
      if (isReducedMotion()) return false;
      if (activeAnims.length > 0) return true;
      for (var tid in liftStates) {
        if (Math.abs(liftStates[tid].target - liftStates[tid].current) > 0.002) return true;
      }
      return false;
    }

    // Kick off lazy Three.js load + WebGL init
    loadThree().then(function(three) {
      if (destroyed) return;
      try {
        initScene(three);
        if (lastViewModel) {
          buildAndApplyScene(lastViewModel);
          renderOnce();
        }
        if (typeof opts.onReady === 'function') opts.onReady();
      } catch (err) {
        if (typeof opts.onError === 'function') opts.onError(err);
      }
    }).catch(function(err) {
      if (!destroyed && typeof opts.onError === 'function') opts.onError(err);
    });

    return {
      isReady: function() {
        return ready && !destroyed;
      },
      update: function(viewModel) {
        if (destroyed) return;
        lastViewModel = viewModel;
        if (!ready) return;
        buildAndApplyScene(viewModel);
        renderOnce();
        if (hasPendingAnims()) ensureAnimLoop();
      },
      setHover: function(hoverIdx) {
        if (destroyed || !lastViewModel) return;
        if (lastViewModel.hoverIdx === hoverIdx) return;
        lastViewModel.hoverIdx = hoverIdx;
        if (!ready) return;
        // Update hover highlight & target lift without touching prevSnap animations
        for (var idx in myHandMeshesByIdx) {
          var entry = myHandMeshesByIdx[idx];
          var iNum = Number(idx);
          var isSwap = Array.isArray(lastViewModel.swapSelectedIds) && entry.tileId && lastViewModel.swapSelectedIds.indexOf(entry.tileId) >= 0;
          var isDrawn = entry.tileId && entry.tileId === lastViewModel.drawnId;
          var isHov = iNum === hoverIdx;
          var hl = (isSwap || isHov) ? 'hover' : (isDrawn ? 'drawn' : (entry.isVoid ? 'void' : null));
          if (hl && hlMats[hl]) {
            entry.obj.hlMesh.material = hlMats[hl];
            entry.obj.hlMesh.visible = true;
          } else {
            entry.obj.hlMesh.visible = false;
          }
          var entryHs = entry.hs || 0.72;
          var targetLift = isSwap ? 0.24 * entryHs : (isHov ? 0.18 * entryHs : (isDrawn ? 0.10 * entryHs : 0));
          if (entry.tileId && liftStates[entry.tileId]) {
            liftStates[entry.tileId].target = targetLift;
            if (isReducedMotion()) {
              liftStates[entry.tileId].current = targetLift;
              entry.obj.group.position.y = entry.baseY + targetLift * Math.cos(entry.tiltX);
              entry.obj.group.position.z = entry.baseZ + targetLift * Math.sin(entry.tiltX);
            }
          }
        }
        renderOnce();
        if (hasPendingAnims()) ensureAnimLoop();
      },
      refreshFaceAtlas: function() {
        if (destroyed || !ready || !atlasCanvas || !atlasTex) return;
        drawAtlasCanvas(atlasCanvas);
        atlasTex.needsUpdate = true;
        renderOnce();
      },
      resize: function() {
        doResize();
      },
      pick: function(clientX, clientY) {
        if (destroyed || !ready || !domEl || !raycaster || !camera || !myHandHitMeshes.length) return -1;
        var rect = domEl.getBoundingClientRect();
        if (!rect || rect.width <= 0 || rect.height <= 0) return -1;
        var ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
        var ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
        var hits = raycaster.intersectObjects(myHandHitMeshes, false);
        if (hits && hits.length > 0) {
          var hi = hits[0].object.userData.handIndex;
          return typeof hi === 'number' ? hi : -1;
        }
        return -1;
      },
      // Where a tile of the own hand is on the page (null when it is not drawn)
      tileBox: function(handIndex) {
        var mesh = destroyed || !ready ? null : myHandHitMeshes.filter(function(m) { return m.userData.handIndex === handIndex; })[0];
        if (!mesh) return null;
        var rect = domEl.getBoundingClientRect(), xs = [], ys = [];
        mesh.updateWorldMatrix(true, false);
        mesh.geometry.computeBoundingBox();
        var a = mesh.geometry.boundingBox.min, b = mesh.geometry.boundingBox.max;
        for (var i = 0; i < 8; i++) {
          var v = new THREE.Vector3(i & 1 ? a.x : b.x, i & 2 ? a.y : b.y, i & 4 ? a.z : b.z).applyMatrix4(mesh.matrixWorld).project(camera);
          xs.push(rect.left + (v.x + 1) / 2 * rect.width);
          ys.push(rect.top + (1 - v.y) / 2 * rect.height);
        }
        var left = Math.min.apply(null, xs), top = Math.min.apply(null, ys);
        return { left: left, top: top, width: Math.max.apply(null, xs) - left, height: Math.max.apply(null, ys) - top };
      },
      destroy: function() {
        if (destroyed) return;
        destroyed = true;
        ready = false;
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        if (sizeObserver) { sizeObserver.disconnect(); sizeObserver = null; }
        if (sizeRaf) { cancelAnimationFrame(sizeRaf); sizeRaf = null; }
        activeAnims = [];
        myHandHitMeshes = [];
        myHandMeshesByIdx = {};
        tilePool = [];
        lastViewModel = null;
        prevSnap = null;
        liftStates = {};
        for (var i = 0; i < geometries.length; i++) {
          try { geometries[i].dispose(); } catch (e) {}
        }
        for (var j = 0; j < materials.length; j++) {
          try { materials[j].dispose(); } catch (e) {}
        }
        for (var k = 0; k < textures.length; k++) {
          try { textures[k].dispose(); } catch (e) {}
        }
        geometries = [];
        materials = [];
        textures = [];
        if (renderer) {
          try { renderer.dispose(); } catch (e) {}
          renderer = null;
        }
        if (domEl && domEl.parentNode) {
          domEl.parentNode.removeChild(domEl);
        }
        domEl = null;
        scene = null;
        camera = null;
        raycaster = null;
      }
    };
  }

  window.Mahjong3D = { create: create };
})();
