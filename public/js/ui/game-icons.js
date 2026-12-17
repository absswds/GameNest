// public/js/ui/game-icons.js — one hand-drawn icon set for pieces, tiles and props (instead of system emoji,
// which look different on every device). Each icon is a list of layers on a 48x48 grid; the same data is turned
// into inline SVG for HTML boards and into Path2D sprites for canvas boards, so there is nothing to download.
(function () {
  'use strict';

  function n(v) { return Math.round(v * 100) / 100; }
  function E(x, y, rx, ry) {
    return 'M' + n(x - rx) + ' ' + n(y) + 'A' + rx + ' ' + ry + ' 0 1 1 ' + n(x + rx) + ' ' + n(y) +
      'A' + rx + ' ' + ry + ' 0 1 1 ' + n(x - rx) + ' ' + n(y) + 'Z';
  }
  function C(x, y, r) { return E(x, y, r, r); }
  function R(x, y, w, h, r) {
    var a = 'A' + r + ' ' + r + ' 0 0 1 ';
    return 'M' + (x + r) + ' ' + y + 'H' + (x + w - r) + a + (x + w) + ' ' + (y + r) + 'V' + (y + h - r) + a + (x + w - r) + ' ' + (y + h) +
      'H' + (x + r) + a + x + ' ' + (y + h - r) + 'V' + (y + r) + a + (x + r) + ' ' + y + 'Z';
  }
  function ring(x, y, count, dist, r) {
    var d = '';
    for (var i = 0; i < count; i++) d += C(x + Math.cos(i / count * Math.PI * 2 - Math.PI / 2) * dist, y + Math.sin(i / count * Math.PI * 2 - Math.PI / 2) * dist, r);
    return d;
  }
  function star(x, y, points, outer, inner) {
    var d = '';
    for (var i = 0; i < points * 2; i++) {
      var r = i % 2 ? inner : outer, a = i / points * Math.PI - Math.PI / 2;
      d += (i ? 'L' : 'M') + n(x + Math.cos(a) * r) + ' ' + n(y + Math.sin(a) * r);
    }
    return d + 'Z';
  }
  // Overlapping blobs drawn as one shape: a fat outline underneath, the fill on top
  function blob(d, fill, line) { return [[d, null, line, 4], [d, fill]]; }

  var WOOL = C(24, 12, 8) + C(14, 16, 7) + C(34, 16, 7) + C(11, 26, 7) + C(37, 26, 7) + C(16, 35, 7) + C(32, 35, 7) + C(24, 37, 7) + C(24, 25, 13);
  var CROWN = C(24, 12, 8) + C(14, 18, 7.5) + C(34, 18, 7.5) + C(18, 25, 6) + C(30, 25, 6) + C(24, 20, 9);
  var LEAF = '#5aae4a', LEAF_D = '#2f7431', RED = '#e8483e', RED_D = '#9c2420', INK = '#3d4759', INK_D = '#1f2633';
  var GOLD = '#f6c23c', GOLD_D = '#98690e', BLUE = '#4285d8', BLUE_D = '#1f4f90', CREAM = '#fffaf0', WOOD = '#9a6538', WOOD_D = '#5b3618';

  function medal(main, dark, digit) {
    return [['M12 3H21L27 19H18Z', BLUE, BLUE_D], ['M36 3H27L21 19H30Z', '#6ba3e8', BLUE_D], [C(24, 30, 14), main, dark],
      [C(24, 30, 10), null, 'rgba(255,255,255,.55)', 1.6], [digit, null, dark, 3.2]];
  }

  // layer: [path, fill, stroke, strokeWidth = 2]; 'T' and 'S' are the caller's tint and tint shade
  var ICONS = {
    // ---- food and nature ----
    sheep: blob(WOOL, CREAM, '#a99a84').concat([[E(12.5, 25, 5, 2.8) + E(35.5, 25, 5, 2.8), '#4d3f39'], [E(24, 28, 9, 11), '#65544c', '#4d3f39'],
      [C(19, 18, 4) + C(29, 18, 4) + C(24, 16.5, 5), CREAM], [C(20.3, 26.5, 2.3) + C(27.7, 26.5, 2.3), '#fff'], [C(20.7, 27, 1.2) + C(27.3, 27, 1.2), '#2a211d'],
      [E(24, 34, 4.6, 3), '#937c70'], ['M22.4 33.4V34.4M25.6 33.4V34.4', null, '#4d3f39', 1.4]]),
    watermelon: [['M3 16H45A21 21 0 0 1 3 16Z', '#3f9b4a', '#22642e'], ['M7.5 16H40.5A16.5 16.5 0 0 1 7.5 16Z', '#e9f4bd'], ['M10 16H38A14 14 0 0 1 10 16Z', '#f0545c'],
      [E(17, 17.5, 1.3, 2) + E(24, 17.5, 1.3, 2) + E(31, 17.5, 1.3, 2) + E(20.5, 22.5, 1.3, 2) + E(27.5, 22.5, 1.3, 2), '#3a2320'], ['M11 30C14 33 18 35 22 35.5', null, '#83c97a', 2.2]],
    carrot: [['M24 19C17 14 13 8 15 3C20 4 23 7 24 11C25 7 28 4 33 3C35 8 31 14 24 19Z', LEAF, LEAF_D], ['M24 46C18 40 12 27 13 20C14 13 34 13 35 20C36 27 30 40 24 46Z', '#f68b2c', '#b1541a'],
      ['M14 25H20M34 29H28M18 35H23', null, '#b1541a', 2], ['M19 18.5C22 17 26 17 28 17.8', null, '#ffc07a', 2.4]],
    corn: [['M24 3C32 8 34 18 33 28C32 38 28 42 24 43C20 42 16 38 15 28C14 18 16 8 24 3Z', '#fad043', '#b18312'],
      ['M20 7V38M24 4V40M28 7V38M17 13H31M15.5 19H32.5M15.5 25H32.5M16 31H32', null, '#d9a11f', 1.4],
      ['M24 45C13 44 7 35 8 21C16 24 22 32 24 45Z', '#69b852', LEAF_D], ['M24 45C35 44 41 35 40 21C32 24 26 32 24 45Z', LEAF, LEAF_D]],
    tomato: [[E(24, 28, 19, 16), RED, RED_D], ['M40 24C41 35 32 41 22 41C34 43 43 36 40 24Z', '#c4342e'], ['M11 26C12 21 14 19 17 18.5', null, '#ffaaa0', 3],
      ['M24 18C20 22 14 21 11 17C15 14 19 13 22 13C21.5 10 22.5 7 25 4L28.5 6C26.5 9 26 11 26.5 13C30 13 34 14 37 17C33 21 28 22 24 18Z', LEAF, LEAF_D]],
    eggplant: [['M31 15C40 21 43 32 35 40C27 47 13 46 8 36C5 28 12 25 18 22C22 20 23 17 25 13Z', '#8450b2', '#472566'], ['M13 32C17 29 21 28 24 23', null, '#c39be3', 3.2],
      ['M30 10C31 7 33 5 37 4', null, LEAF_D, 5], ['M20 15C22 9 31 7 36 13C38 18 35 22 31 20C29 23 25 22 25 19C22 20 19 18 20 15Z', LEAF, LEAF_D]],
    chili: [['M14 12C21 9 27 13 29 19C32 28 38 33 45 34C37 43 20 41 13 28C10 22 10 15 14 12Z', RED, RED_D], ['M16 20C17 26 21 31 27 34', null, '#ff9d92', 3],
      ['M15 10C15 7 12 5 8 5', null, LEAF_D, 4], ['M9 16C10 9 19 6 25 12C21 16 14 18 9 16Z', LEAF, LEAF_D]],
    onion: [['M24 12C22 8 21 6 18 3M24 12C26 8 27 6 30 3', null, LEAF_D, 3.4], ['M19 41L17 46M24 41V46.5M29 41L31 46', null, '#a88a62', 2],
      ['M24 8C26 16 42 18 42 30C42 39 33 42 24 42C15 42 6 39 6 30C6 18 22 16 24 8Z', '#d774a4', '#863761'],
      ['M24 15C17 22 14 33 18 41M24 15C31 22 34 33 30 41M24 15V41', null, '#f4b9d3', 2]],
    potato: [['M13 13C21 5 35 7 40 17C45 28 38 41 26 42C13 43 4 36 5 26C6 20 10 17 13 13Z', '#d0a269', '#80592b'], ['M39 22C41 32 34 40 23 40.5C35 43 44 33 39 22Z', '#b3834b'],
      [E(18, 20, 2.2, 1.5) + E(30, 17, 1.8, 1.3) + E(25, 29, 2.2, 1.5) + E(14, 30, 1.7, 1.3) + E(33, 29, 1.6, 1.2), '#80592b'], ['M16 14.5C19 12 22 11 25 11', null, '#f0d2a4', 3]],
    mushroom: [['M17 26H31C30 32 31 37 34 41C29 45 19 45 14 41C17 37 18 32 17 26Z', '#f7ecd9', '#9c825f'], ['M3 27C3 14 13 5 24 5C35 5 45 14 45 27C40 31 8 31 3 27Z', '#d9503f', '#8a2820'],
      [C(15, 17, 3.8) + C(28, 12.5, 3.4) + C(36, 21.5, 3) + C(25, 22.5, 2.8) + C(9.5, 25, 1.8), '#fff4e6']],
    chestnut: [['M24 5C27 11 43 15 43 28C43 38 34 42 24 42C14 42 5 38 5 28C5 15 21 11 24 5Z', '#965731', '#4f270f'], ['M7.5 34C12 29 36 29 40.5 34C37 40 31 42 24 42C17 42 11 40 7.5 34Z', '#e0be90', '#4f270f'],
      ['M12 25C13 20 16 18 19 16.5', null, '#d39a6c', 3.2]],
    sunflower: blob(ring(24, 24, 10, 14.5, 5.6), '#ffc934', '#b17a0c').concat([[C(24, 24, 10), '#85512a', '#4f2c12'], [C(20.5, 21, 1.4) + C(27.5, 21, 1.4) + C(24, 25, 1.4) + C(20, 28, 1.4) + C(28, 28, 1.4) + C(24, 18.5, 1.2), '#c98b4e']]),
    grapes: [['M24 15C24 10 26 6 30 4', null, WOOD, 3.2], ['M24 14C17 15 12 11 13 5C20 3 25 7 24 14Z', LEAF, LEAF_D], [C(14, 20, 6.2), '#6273d6', '#323d8c'], [C(34, 20, 6.2), '#6273d6', '#323d8c'],
      [C(24, 19.5, 6.2), '#6f80e2', '#323d8c'], [C(19, 29, 6.2), '#6273d6', '#323d8c'], [C(29, 29, 6.2), '#5666c6', '#323d8c'], [C(24, 38, 6.2), '#5666c6', '#323d8c'],
      [C(12.2, 18, 1.7) + C(22.2, 17.5, 1.7) + C(32.2, 18, 1.7) + C(17.2, 27, 1.7) + C(27.2, 27, 1.7) + C(22.2, 36, 1.7), '#c9d1ff']],
    broccoli: [['M18 26H30L32 41C30 45 18 45 16 41Z', '#b2d985', '#5a8533'], ['M21 33V41M27 33V41', null, '#86b659', 2]].concat(blob(CROWN, '#45a352', '#1f5f2e'),
      [[C(21, 9, 2.6) + C(11.5, 16, 2.2) + C(31, 14.5, 2.4) + C(22, 19, 2.4) + C(16, 25, 1.8) + C(31.5, 24, 1.8), '#80cf7c']]),
    apple: [['M24 13C19 8 6 9 5 23C4 35 13 45 19 45C21 45 22 44 24 44C26 44 27 45 29 45C35 45 44 35 43 23C42 9 29 8 24 13Z', RED, RED_D], ['M40 20C41 33 34 41 27 42C36 44 45 31 40 20Z', '#c4342e'],
      ['M11 24C11 19 13 16 17 15.5', null, '#ffaaa0', 3.4], ['M24 14C24 9 25 6 27 3', null, WOOD, 3.2], ['M26.5 9.5C29 4 35 2 40 4.5C38 10.5 32 13 26.5 9.5Z', LEAF, LEAF_D]],
    flower: blob(ring(24, 24, 5, 11, 8.6), '#f7a6c2', '#b85278').concat([[ring(24, 24, 5, 8, 2), '#e0708f'], [C(24, 24, 5), '#ffd95a', '#b1830f']]),
    sunrise: [['M24 5V10M8 12L11.5 15.5M40 12L36.5 15.5M2.5 27H7M45.5 27H41', null, '#f3a02c', 3.4], ['M9 33A15 15 0 0 1 39 33Z', '#ffc53d', '#b9760f'], ['M15 29C16 25 18 23 21 22', null, '#fff0b5', 2.8],
      ['M3 35H45M9 41H39', null, '#5a83bd', 3.6]],
    // ---- Monopoly ----
    house: [[R(9, 21, 30, 22, 2), '#fbeacb', '#806038'], ['M24 4L46 24H2Z', '#4cab5e', '#23662f'], ['M24 8L32 15.5H16Z', '#86d091'], [R(20, 29, 8, 14, 1.5), WOOD, WOOD_D]],
    hotel: [[R(8, 10, 32, 34, 2), '#e65f54', '#862822'], [R(5, 4, 38, 8, 2.5), '#c0413a', '#862822'],
      [R(13, 17, 5, 6, 1) + R(21.5, 17, 5, 6, 1) + R(30, 17, 5, 6, 1) + R(13, 27, 5, 6, 1) + R(30, 27, 5, 6, 1), '#ffe8a3'], [R(20, 30, 8, 14, 1.5), '#6b3a22']],
    jail: [[R(5, 6, 38, 36, 4), '#98a4b3', '#465162'], [R(10, 11, 28, 26, 2), INK_D], [C(24, 21, 5) + 'M14 37C14 28 34 28 34 37Z', '#f0bd8b'], ['M15.5 11V37M24 11V37M32.5 11V37', null, '#cdd6df', 3.2]],
    parking: [[R(5, 5, 38, 38, 9), BLUE, BLUE_D], ['M19 36V13H26C36 13 36 27 26 27H19', null, '#fff', 5]],
    policecar: [[R(19, 6, 10, 7, 2), RED, RED_D], ['M24 6H27A2 2 0 0 1 29 8V13H24Z', BLUE], ['M3 29C3 25 6 24 10 23L14 15C15 13 16 12 19 12H30C32 12 33 13 34 15L38 23C43 24 45 25 45 29V36H3Z', '#f7f9fb', '#39465a'],
      ['M15 22L18 16H23V22ZM26 22V16H30L33 22Z', '#8ecbee'], ['M4 27.5H44V32H4Z', BLUE], [C(13, 36, 5.5) + C(35, 36, 5.5), INK, INK_D], [C(13, 36, 2) + C(35, 36, 2), '#d6dde5']],
    train: [['M14 37L8 45M34 37L40 45M11 41.5H37', null, '#5a6676', 3], [R(9, 4, 30, 34, 8), '#dd5046', '#85261f'], [R(14, 10, 20, 11, 3), '#c4e7f7', '#85261f'], ['M10 26H38', null, '#ffd98a', 2.6],
      [C(16.5, 32, 2.8) + C(31.5, 32, 2.8), '#ffe693']],
    bolt: [['M28 2L8 27H21L17 46L40 19H27Z', '#ffcb36', '#ad720a'], ['M24.5 10L15 22.5', null, '#fff1b3', 2.8]],
    chance: [[R(8, 4, 32, 40, 6), '#f7963f', '#9d4f10'], ['M17 18C17 9 31 9 31 18C31 23 24 23 24 29', null, '#fff', 4.4], [C(24, 36, 2.8), '#fff']],
    money: [['M15 4C20 7 28 7 33 4L30 14H18Z', '#e6b65c', '#825715'], ['M18 14C8 22 4 30 6 37C7 43 14 44 24 44C34 44 41 43 42 37C44 30 40 22 30 14Z', '#deaa4c', '#825715'],
      ['M17 14H31', null, '#a5432a', 4], ['M29.5 25.5C28 21.5 19.5 22 19.5 26C19.5 30.5 29.5 28 29.5 32.5C29.5 36.5 20.5 37 18.5 33M24 19.5V39', null, '#6d460c', 2.8]],
    card: [['M6 13L27 8L34 38L13 43Z', '#efe2c6', '#8a744c'], [R(17, 4, 25, 36, 4), '#dd5046', '#85261f'], ['M29.5 11L37 22L29.5 33L22 22Z', '#ffe3a1', '#85261f', 1.5]],
    trade: [['M5 11H29V4L44 15.5L29 27V20H5Z', '#4cab5e', '#23662f'], ['M43 28H19V21L4 32.5L19 44V37H43Z', BLUE, BLUE_D]],
    broke: [[C(24, 24, 20), GOLD, GOLD_D], [C(24, 24, 14.5), null, '#fbe29a', 2.2], ['M26 4L20 16L29 23L18 31L24 44', null, '#5f3f07', 3.4]],
    build: [['M11 41L29 21', null, WOOD_D, 8.5], ['M11 41L29 21', null, '#b9814c', 5], ['M18 14L28 4C34 4 38 7 39 11L45 17L36 26L30 20L26 22Z', '#a4b0bf', '#465162']],
    go: [['M4 17H24V6L45 24L24 42V31H4Z', '#45ac59', '#1f652e'], ['M8 21H27', null, '#a3e0ac', 2.6]],
    plane: [['M24 2C27 2 28.5 7 28.5 12V18L45 29V34.5L28.5 29.5V37L34 41.5V45.5L24 42.5L14 45.5V41.5L19.5 37V29.5L3 34.5V29L19.5 18V12C19.5 7 21 2 24 2Z', 'T', 'S']],
    dice: [[R(5, 5, 38, 38, 10), '#fffdf7', '#857560'], [C(14.5, 14.5, 3.6) + C(33.5, 14.5, 3.6) + C(14.5, 33.5, 3.6) + C(33.5, 33.5, 3.6), INK], [C(24, 24, 4.2), RED]],
    // ---- bombs, lives, results ----
    bomb: [['M34 15C35 8 39 12 42 7', null, '#c9924e', 3.4], ['M27 14L34 21', null, '#7f8b9d', 8], [C(20, 29, 16), '#566280', INK_D], ['M10 27C11 22 14 19 18.5 18', null, '#aab7cc', 3.6],
      [star(42, 7, 7, 6, 2.8), '#ffb52e', '#c4580f', 1]],
    flag: [['M6 43.5H22M14 5V43', null, '#5d4c3b', 5.6], ['M6 43.5H22M14 5V43', null, '#d8c19b', 2.4], ['M15 5C24 2 30 11 42 6V25C30 30 24 21 15 24Z', RED, RED_D], ['M19 9.5C24 8.5 28 12 33 12.5', null, '#ff9d92', 2.6]],
    skull: [['M24 4C12 4 5 12 5 22C5 28 8 32 12 34.5V41C12 43 14 44.5 16 44.5H32C34 44.5 36 43 36 41V34.5C40 32 43 28 43 22C43 12 36 4 24 4Z', '#f4f1e8', '#78705f'],
      [E(16, 22.5, 4.8, 5.4) + E(32, 22.5, 4.8, 5.4), '#48443d'], ['M24 28L20.8 33.5H27.2Z', '#48443d'], ['M19 38.5V44M24 38.5V44M29 38.5V44', null, '#78705f', 2]],
    heart: [['M24 43C9 32 3 25 3 17C3 10 8.5 5.5 14.5 5.5C19 5.5 22 8 24 12C26 8 29 5.5 33.5 5.5C39.5 5.5 45 10 45 17C45 25 39 32 24 43Z', '#ee4d58', '#9d1f2d'], ['M10 18.5C10 14 12.5 11.5 16 11.5', null, '#ffb7ba', 3.4]],
    boom: [[star(24, 24, 11, 22, 13.5), '#ff8530', '#b0340f'], [star(24, 24, 11, 14.5, 9), '#ffd24a'], [C(24, 24, 5), '#fff7d4']],
    trophy: [['M13 10H6C6 19 9 23 15 24M35 10H42C42 19 39 23 33 24', null, GOLD_D, 3.6], ['M21 30H27V38H21Z', '#dda52a', GOLD_D], ['M12 5H36V18C36 28 30 32 24 32C18 32 12 28 12 18Z', GOLD, GOLD_D],
      ['M17 10V18C17 21 18 24 20 26', null, '#fff0b5', 3], [R(13, 37, 22, 7, 2), WOOD, WOOD_D]],
    party: [['M5 44L15 16L33 34Z', GOLD, GOLD_D], ['M12 25L24 37M9 33L16 40', null, RED, 3.4], ['M25 18C26 12 23 9 26 4M30 24C35 25 37 20 43 23M28 20L36 11', null, BLUE, 2.8],
      [C(17, 8, 2.4) + C(41, 33, 2.4), '#ee6f9c'], [C(35, 4.5, 2) + C(43, 13, 2.2) + C(34, 30, 1.8), '#5bbd6a']],
    clock: [[R(19, 2, 10, 6, 2), '#8592a3', '#465162'], ['M37 11L40 14', null, '#465162', 4], [C(24, 27, 17), '#fffdf7', '#dd5046', 4], ['M24 17V27L31 31', null, INK, 3.4], [C(24, 27, 2.2), INK]],
    search: [['M30 30L42 42', null, WOOD_D, 8.5], ['M31 31L42 42', null, '#b9814c', 5], [C(20, 20, 14.5), '#d3edf9', '#486880', 4], ['M12 19C12.5 15 15 12.5 19 12', null, '#fff', 3.2]],
    // ---- quick-fire games ----
    tap: [['M12 9L8 5M9 17H4M33 9L37 5M36 17H41', null, '#f3a02c', 3], ['M18 25V9C18 3.5 26.5 3.5 26.5 9V21L37 23C41 24 43 26.5 42 31L39 41C38 44 36 45.5 33 45.5H23C20 45.5 18 44.5 16 42L7 31C5 27.5 9 24.5 12.5 27L18 31Z', '#ffdcae', '#9c6631']],
    light: [[R(12, 2, 24, 44, 9), '#465067', INK_D], [C(24, 11.5, 5), '#8a4340'], [C(24, 24, 5), '#8a7433'], [C(24, 36.5, 6), '#4fe07a', '#1d7a3c']],
    palette: [['M24 5C12 5 3 14 3 25C3 36 13 43 22 43C28 43 28 39 26 35C24 31 27 29 31 29H37C42 29 45 26 45 21C45 12 35 5 24 5Z', '#e7c08b', '#86602f'], [C(13, 18, 3.8), RED], [C(23.5, 12.5, 3.8), '#ffcb36'], [C(34.5, 17, 3.8), '#45ac59'], [C(12, 29, 3.8), BLUE]],
    count: [['M24 3L36 21H12Z', '#ffcb36', '#ad720a'], [C(13, 34, 9.5), RED, RED_D], [R(26, 25, 18, 18, 3), BLUE, BLUE_D]],
    calc: [[R(7, 3, 34, 42, 6), '#6380cf', '#2d4286'], [R(12, 8, 24, 10, 2), '#dff0d0', '#2d4286'], [R(12, 23, 6, 6, 1.5) + R(21, 23, 6, 6, 1.5) + R(12, 33, 6, 6, 1.5) + R(21, 33, 6, 6, 1.5), '#fff'], [R(30, 23, 6, 16, 1.5), '#ffb13b']],
    arrow: [[R(4, 4, 40, 40, 10), BLUE, BLUE_D], ['M12 24H35M26 14L36 24L26 34', null, '#fff', 5]],
    order: [[R(4, 4, 40, 40, 10), '#8b6ad6', '#4a2f8c'], ['M18 17L25 12V36M18 36H32', null, '#fff', 5]],
    medal1: medal(GOLD, '#85590a', 'M20.5 26.5L25 23V37'),
    medal2: medal('#d3dae2', '#56616f', 'M19.5 27C19.5 21.5 28.5 21.5 28.5 27C28.5 30.5 19.5 33 19.5 37H28.5'),
    medal3: medal('#df9a62', '#75401a', 'M19.5 23.5H28L23.5 28.5C30 28.5 29.5 37 24 37C21.5 37 20 36 19.2 34.8'),
    fire: [['M25 2C27 11 40 17 40 30C40 39 33 46 24 46C15 46 8 39 8 30C8 23 13 19 15 13C18 16 19 18 20 21C23 16 25 10 25 2Z', '#ff7c30', '#ad360f'], ['M24 23C26 29 32 31 32 36.5C32 41 29 43.5 24 43.5C19 43.5 16 41 16 36.5C16 32 22 30 24 23Z', '#ffd750']],
    // ---- announcements ----
    gun: [['M21 25C21 33 31 33 31 25', null, '#465162', 3], ['M7 18L19 24L15 43H4L8 29Z', WOOD, WOOD_D], ['M5 13C6 8 13 8 16 10H46V18H32V25H17C10 25 5 20 5 13Z', '#97a4b4', '#39465a'], [R(19, 11, 12, 12, 3), '#c3ccd6', '#39465a'], ['M20 17H30', null, '#39465a', 1.8]],
    golf: [[E(24, 40, 20, 5.5), '#58b558', '#286c30'], [E(21, 39.5, 5, 1.8), '#1f4d26'], ['M21 4V39', null, '#6b5947', 3.4], ['M22.5 4L40 11.5L22.5 19Z', RED, RED_D], [C(34, 37, 3.8), '#fff', '#8b94a0', 1.6]],
    ice: [['M24 3L43 13V35L24 45L5 35V13Z', '#92d2f2', '#33799f'], ['M24 23L43 13V35L24 45Z', '#6dbbe3'], ['M24 3L43 13L24 23L5 13Z', '#dff5fe', '#33799f'], ['M24 23V45', null, '#33799f'], ['M10 20V29', null, '#e9f9ff', 3]],
    ballot: [[R(14, 3, 20, 24, 2), '#fffdf7', '#857560'], ['M19 13L23 17L30 9', null, '#45ac59', 3.4], [R(5, 22, 38, 22, 4), '#6380cf', '#2d4286'], ['M14 27H34', null, '#223365', 3.4]],
    scales: [['M24 6V41M9 12H39M15 43H33', null, GOLD_D, 4], [C(24, 7, 3.6), GOLD, GOLD_D], ['M10 12L4 28M10 12L16 28M38 12L32 28M38 12L44 28', null, GOLD_D, 1.8], ['M3 28H17C17 36 3 36 3 28ZM31 28H45C45 36 31 36 31 28Z', GOLD, GOLD_D]],
    rocket: [['M18 34C16 40 20 42 24 47C28 42 32 40 30 34Z', '#ff9a33', '#b0440f'], ['M15 22L6 33V40L17 34ZM33 22L42 33V40L31 34Z', RED, RED_D], ['M24 1C33 8 36 21 31 35H17C12 21 15 8 24 1Z', '#f7f9fb', '#465162'],
      ['M24 1C28 4 30.5 8 32 12.5H16C17.5 8 20 4 24 1Z', RED, RED_D], [C(24, 21, 4.4), '#8ecbee', '#465162']],
    crown: [['M5 13L15 22L24 6L33 22L43 13L39 37H9Z', GOLD, GOLD_D], [R(8, 36, 32, 7, 2), '#e0a82b', GOLD_D], [C(24, 29, 3.2), RED], [C(15, 30, 2.2) + C(33, 30, 2.2), BLUE]],
    bulb: [['M24 3C14 3 8 10 8 18C8 25 14 28 16 34H32C34 28 40 25 40 18C40 10 34 3 24 3Z', '#ffd84f', '#a5750f'], ['M14.5 18C14.5 13 17 10 21 9', null, '#fff6cc', 3.2], ['M17 38H31M19.5 43.5H28.5', null, '#697688', 4]],
    pencil: [['M6 42L9 31L33 7L41 15L17 39Z', '#ffbf3f', '#96600d'], ['M33 7L36 4C38 2 40 2 42 4L44 6C46 8 46 10 44 12L41 15Z', '#f08aa4', '#93405a'], ['M6 42L9 31L17 39Z', '#f6dcb5', '#96600d'], ['M6 42L7.5 36.8L11.4 40.5Z', INK]],
    eye: [['M2 24C8 14 15 9 24 9C33 9 40 14 46 24C40 34 33 39 24 39C15 39 8 34 2 24Z', '#fffdf7', '#5a6676', 2.6], [C(24, 24, 9), BLUE, BLUE_D], [C(24, 24, 4.4), INK_D], [C(21, 20.5, 2.3), '#fff']],
    eyeoff: [['M2 24C8 14 15 9 24 9C33 9 40 14 46 24C40 34 33 39 24 39C15 39 8 34 2 24Z', '#c3ccd6', '#5a6676', 2.6], ['M8 24C16 31 32 31 40 24M24 30V36M13 28L9 33M35 28L39 33', null, '#39465a', 3.2]],
    allin: [['M11 7H37L46 19L24 44L2 19Z', '#74c8ef', '#24709a'], ['M11 7L17 19L24 7L31 19L37 7M2 19H46M17 19L24 44L31 19', null, '#24709a', 1.6], ['M13 9.5L8 17', null, '#e6f8ff', 2.6]]
  };

  // ---- status marks ----
  ICONS.moon = [['M30 4C16 5 6 15 7 27C8 39 20 47 32 43C37 41 41 38 43 33C32 36 22 30 22 19C22 13 25 7 30 4Z', '#ffdc7a', '#a5750f'], [C(15, 27, 2.4) + C(21, 36, 2), '#e9b94a']];
  ICONS.sun = [['M24 2V8M24 40V46M2 24H8M40 24H46M8.5 8.5L12.5 12.5M35.5 35.5L39.5 39.5M8.5 39.5L12.5 35.5M35.5 12.5L39.5 8.5', null, '#f3a02c', 4], [C(24, 24, 11), '#ffcb36', '#b9760f'], ['M17 23C17.5 20 19.5 18 22 17.5', null, '#fff0b5', 2.6]];
  ICONS.horn = [['M13 30L17 43H23L20 30Z', '#97a4b4', '#39465a'], ['M5 18H16L37 6V40L16 30H5Z', RED, RED_D], ['M37 5V41', null, '#f7f9fb', 4], ['M42 18C44 21 44 25 42 28', null, '#f3a02c', 3]];
  ICONS.target = [[C(24, 24, 20), '#fffdf7', '#9c2420'], [C(24, 24, 15), RED], [C(24, 24, 10), '#fffdf7'], [C(24, 24, 5), RED]];
  ICONS.sword = [['M39 4L44 9L21 34L14 27Z', '#d6dee7', '#465162'], ['M39 9L19 30', null, '#8895a5', 1.8], ['M10 24L24 38', null, GOLD_D, 5.4], ['M14 34L7 41', null, WOOD_D, 6]];
  ICONS.shield = [['M24 3C30 7 36 9 42 9C43 26 37 38 24 45C11 38 5 26 6 9C12 9 18 7 24 3Z', BLUE, BLUE_D], ['M24 9C28 12 33 13.5 37 14C37 26 33 34 24 39Z', '#7db1ef']];
  ICONS.check = [[C(24, 24, 20), '#45ac59', '#1f652e'], ['M14 25L21 32L34 17', null, '#fff', 5]];
  ICONS.cross = [[C(24, 24, 20), RED, RED_D], ['M16 16L32 32M32 16L16 32', null, '#fff', 5]];
  ICONS.skip = [['M5 9L22 24L5 39Z', BLUE, BLUE_D], ['M21 9L38 24L21 39Z', BLUE, BLUE_D], ['M42 9V39', null, BLUE_D, 5]];
  ICONS.star = [[star(24, 25, 5, 21, 10), '#ffcb36', '#ad720a'], ['M15 20L21 19L23.5 13', null, '#fff1b3', 2.6]];

  ICONS.shuffle = [['M4 14H13C23 14 25 34 35 34H38M4 34H13C17 34 19.5 31 21.5 27M26.5 21C28.5 17 31 14 35 14H38', null, BLUE_D, 7], ['M4 14H13C23 14 25 34 35 34H38M4 34H13C17 34 19.5 31 21.5 27M26.5 21C28.5 17 31 14 35 14H38', null, '#6ba3e8', 3.4], ['M36 6L46 14L36 22Z', BLUE, BLUE_D], ['M36 26L46 34L36 42Z', BLUE, BLUE_D]];
  ICONS.popout = [['M24 5L42 27H6Z', '#45ac59', '#1f652e'], [R(6, 33, 36, 9, 3), '#45ac59', '#1f652e']];
  ICONS.mouse = [[R(11, 3, 26, 42, 13), '#f7f9fb', '#465162'], ['M24 4V20M11 20H37', null, '#465162'], [R(21.5, 9, 5, 8, 2.4), BLUE]];
  ICONS.phone = [[R(11, 2, 26, 44, 5), INK, INK_D], [R(14.5, 7, 19, 31, 1.5), '#8ecbee'], [C(24, 42, 1.8), '#d6dde5']];
  ICONS.wrench = [['M44 13A12 12 0 0 1 28 24L14 41C10 46 2 38 7 34L24 20A12 12 0 0 1 35 4L29 11L31 17L37 19Z', '#a4b0bf', '#465162'], [C(10.5, 37.5, 2), '#465162']];
  ICONS.crystal = [['M12 38H36L40 45H8Z', GOLD, GOLD_D], [C(24, 21, 18), '#9a7ae0', '#4a2f8c'], ['M12 20C12.5 14 16 10.5 21 9.5', null, '#e6dcff', 3.4], [star(28, 25, 4, 7, 2.6), '#fff3c4']];
  ICONS.boltpale = [[ICONS.bolt[0][0], '#fff8dc', '#8a3d08', 2.6]];
  ICONS.undo = [['M18 5L4 18L18 31V23H29C37 23 37 35 29 35H17V43H29C48 43 48 14 29 14H18Z', '#f7963f', '#9d4f10']];

  // ---- odd-one-out pairs: close in colour or outline, so the round stays a spotting test ----
  ICONS.cherry = [['M15 32C16 20 22 10 34 5M33 32C33 22 33 12 34 5', null, LEAF_D, 3], ['M34 5C40 3 45 7 46 13C40 14 35 11 34 5Z', LEAF, LEAF_D], [C(14, 35, 9.5), RED, RED_D], [C(34, 35, 9.5), RED, RED_D], ['M8.5 33C9 31 10.5 29.5 12.5 29M28.5 33C29 31 30.5 29.5 32.5 29', null, '#ffaaa0', 2.6]];
  function beast(fur, dark, ears, muzzle) { return [[ears, fur, dark], [C(24, 26, 17), fur, dark], [E(24, 33, 9, 7), muzzle], [C(17, 23, 2.4) + C(31, 23, 2.4), '#2a211d'], ['M24 33V36.5M20 37.5C22 39 26 39 28 37.5', null, '#2a211d', 1.8], [E(24, 31, 3.2, 2.3), '#2a211d']]; }
  ICONS.dog = beast('#d9a066', '#7d4f22', 'M12 14C4 12 1 22 4 32C8 34 12 28 14 20ZM36 14C44 12 47 22 44 32C40 34 36 28 34 20Z', '#f8ead4');
  ICONS.wolf = beast('#9aa5b3', '#4b5563', 'M8 4L22 14L9 25ZM40 4L26 14L39 25Z', '#eef1f5');
  ICONS.fox = beast('#f0883a', '#9d4f10', 'M7 4L22 13L9 25ZM41 4L26 13L39 25Z', '#fffaf0');
  ICONS.cat = beast('#f3bd55', '#93660f', 'M8 6L22 12L9 25ZM40 6L26 12L39 25Z', '#fff3d6').concat([['M3 29L11 31M3 36L11 35M45 29L37 31M45 36L37 35', null, '#93660f', 1.8]]);
  ICONS.glowstar = [[star(24, 25, 5, 17, 8.2), '#ffcb36', '#ad720a'], ['M24 2V5M4 13L7 15M44 13L41 15M8 42L10.5 39.5M40 42L37.5 39.5', null, '#f3a02c', 3.4], ['M17 21L21.5 20.5L23.5 16', null, '#fff1b3', 2.4]];
  ICONS.fullmoon = [[C(24, 24, 20), '#ffe08a', '#a5750f'], [C(16, 17, 4) + C(31, 14, 2.6) + C(32, 30, 5) + C(18, 33, 3), '#ecc45c']];
  ICONS.newmoon = [[C(24, 24, 20), '#5d6880', '#2b3346'], [C(16, 17, 4) + C(31, 14, 2.6) + C(32, 30, 5) + C(18, 33, 3), '#48526a']];
  ICONS.frog = [[C(13, 13, 8) + C(35, 13, 8), '#62b94f', '#2f7431'], [E(24, 28, 20, 15), '#62b94f', '#2f7431'], [C(13, 13, 4.6) + C(35, 13, 4.6), '#fff'], [C(13.5, 13, 2.4) + C(34.5, 13, 2.4), '#22301c'], ['M11 30C17 37 31 37 37 30', null, '#22542a', 2.6]];
  ICONS.turtle = [[C(40, 24, 6), '#8fce72', '#2f7431'], ['M11 33L8 41H15L17 35ZM29 35L31 41H38L35 33Z', '#8fce72', '#2f7431'], ['M4 34C4 18 12 9 21 9C30 9 37 18 37 34Z', '#4c9a4a', '#22542a'], ['M21 15L28 21L26 29H16L14 21ZM14 21L7 24M28 21L35 24M16 29L14 34M26 29L28 34M21 15V9', null, '#a6d98f', 2], [C(42, 22.5, 1.4), '#22301c']];
  function auto(body, dark, extra) { return [['M3 29C3 25 6 24 10 23L14 14C15 12 16 11 19 11H30C32 11 33 12 34 14L38 23C43 24 45 25 45 29V36H3Z', body, dark], ['M15 22L18 15H23V22ZM26 22V15H30L33 22Z', '#c4e7f7']].concat(extra, [[C(13, 36, 5.5) + C(35, 36, 5.5), INK, INK_D], [C(13, 36, 2) + C(35, 36, 2), '#d6dde5']]); }
  ICONS.car = auto(RED, RED_D, [['M7 29H41', null, '#ffaaa0', 2.2]]);
  ICONS.taxi = auto('#ffcb36', '#96600d', [[R(19, 5, 11, 6, 2), INK, INK_D], ['M8 29H11M15 29H18M22 29H25M29 29H32M36 29H39', null, INK, 3]]);
  ICONS.balloon = [['M24 38C20 41 28 43 24 47', null, '#857560', 2], ['M24 2C34 2 40 9 40 18C40 28 31 36 24 36C17 36 8 28 8 18C8 9 14 2 24 2Z', RED, RED_D], ['M21 40H27L24 35Z', RED, RED_D], ['M14 17C14 12 17 9 21 8', null, '#ffaaa0', 3.2]];
  ICONS.lantern = [['M24 2V7M24 40V47', null, GOLD_D, 3], [E(24, 23, 19, 15), RED, RED_D], [E(24, 23, 9, 15), null, '#ffc07a', 2], [R(15, 6, 18, 5, 1.5) + R(15, 35, 18, 5, 1.5), GOLD, GOLD_D]];
  ICONS.clover = [['M24 24C25 33 28 39 33 44', null, LEAF_D, 4]].concat(blob(C(15, 12, 7) + C(33, 12, 7) + C(12, 20, 6.5) + C(36, 20, 6.5) + C(15, 30, 7) + C(33, 30, 7) + C(20, 9, 5) + C(28, 9, 5) + C(24, 21, 9), LEAF, LEAF_D), [['M24 21L14 13M24 21L34 13M24 21L15 29M24 21L33 29', null, '#a3dc93', 2]]);
  ICONS.herb = [['M24 46C24 32 24 18 24 8', null, LEAF_D, 4], ['M24 16C18 14 16 8 19 2C25 4 27 10 24 16ZM23 27C14 28 8 23 7 15C16 14 22 19 23 27ZM25 27C34 28 40 23 41 15C32 14 26 19 25 27ZM23 39C14 40 8 35 7 27C16 27 22 31 23 39ZM25 39C34 40 40 35 41 27C32 27 26 31 25 39Z', LEAF, LEAF_D]];
  ICONS.pizza = [['M5 12C16 4 32 4 43 12L24 46Z', '#ffd15c', '#a5670f'], ['M5 12C16 4 32 4 43 12', null, '#a5670f', 7.5], ['M5 12C16 4 32 4 43 12', null, '#dd9a4c', 4.5], [C(18, 19, 3.8) + C(30, 20, 3.8) + C(24, 31, 3.6), RED, RED_D, 1.4]];
  ICONS.cheese = [['M3 23L31 7C39 9 44 15 45 23Z', '#ffe08a', '#a5750f'], ['M3 23H45V40H3Z', '#ffc93f', '#a5750f'], [C(13, 31, 3.8) + C(27, 34, 3) + C(36, 29, 3.6), '#dd9c1e']];
  ICONS.bee = [[E(17, 13, 7, 10) + E(31, 13, 7, 10), '#dff3fd', '#6f93a8'], [E(24, 28, 18, 13), '#ffcb36', '#6b4a08'], ['M19 15.8C16 23 16 33 19 40.2H25C22 33 22 23 25 15.2ZM31 17C29 24 29 32 31 39L36 36C34.5 31 34.5 25 36 20Z', '#3a2d1c'], [C(12, 25, 2.2), '#2a211d']];
  ICONS.ladybug = [[C(24, 11, 8), INK, INK_D], [C(24, 27, 17.5), RED, RED_D], ['M24 10V44', null, INK_D, 2.6], [C(15, 21, 3.6) + C(33, 21, 3.6) + C(14, 32, 3.2) + C(34, 32, 3.2) + C(19.5, 39, 2.2) + C(28.5, 39, 2.2), INK_D], [C(21, 8.5, 1.7) + C(27, 8.5, 1.7), '#fff']];
  ICONS.hibiscus = blob(ring(24, 24, 5, 11, 8.6), '#ee5f7f', '#9c2446').concat([[ring(24, 24, 5, 7, 2.4), '#b52d52'], ['M24 24L34 13', null, '#ffd95a', 3.6], [C(34.5, 12.5, 2.8), '#ffd95a', '#b1830f', 1.4]]);
  ICONS.melon = [['M3 16H45A21 21 0 0 1 3 16Z', '#86bd5a', '#456f26'], ['M7.5 16H40.5A16.5 16.5 0 0 1 7.5 16Z', '#eff6c4'], ['M10 16H38A14 14 0 0 1 10 16Z', '#bfe08a'], [E(19, 20, 1.2, 2) + E(24, 20.5, 1.2, 2) + E(29, 20, 1.2, 2), '#f3e3a6'], ['M11 33C14 36 18 38 22 38.5', null, '#c9e6a0', 2.2]];
  ICONS.soccer = [[C(24, 24, 20), '#f7f9fb', '#465162'], ['M24 15L32.5 21.2L29.3 31.2H18.7L15.5 21.2Z', INK], ['M24 15V5M32.5 21.2L42 18M29.3 31.2L35 39.5M18.7 31.2L13 39.5M15.5 21.2L6 18', null, INK, 2.4]];
  ICONS.basketball = [[C(24, 24, 20), '#ee8434', '#7d3d0e'], ['M4 24H44M24 4V44M10 10C18 18 18 30 10 38M38 10C30 18 30 30 38 38', null, '#7d3d0e', 2.2]];
  ICONS.bluediamond = [['M24 3L45 24L24 45L3 24Z', '#57a5ea', BLUE_D], ['M24 9L39 24L24 24Z', '#a9d3f8']];
  ICONS.strawberry = [['M24 45C14 41 5 29 7 19C9 11 18 11 24 14C30 11 39 11 41 19C43 29 34 41 24 45Z', '#ea4453', '#9d1f2d'], [E(16, 22, 1.2, 1.8) + E(24, 21, 1.2, 1.8) + E(32, 22, 1.2, 1.8) + E(19, 30, 1.2, 1.8) + E(29, 30, 1.2, 1.8) + E(24, 37, 1.2, 1.8), '#ffe08a'], ['M24 16C19 18 13 17 10 12C15 9 19 8 22 9L24 3L26 9C29 8 33 9 38 12C35 17 29 18 24 16Z', LEAF, LEAF_D]];

  // Emoji still used as plain data (announcement and pop-card icons) -> icon name
  var EMOJI = { '⚡': 'bolt', '💣': 'bomb', '💥': 'boom', '🚩': 'flag', '💀': 'skull', '❤': 'heart', '🏆': 'trophy', '🎉': 'party', '🏠': 'house', '🏨': 'hotel', '🚂': 'train', '❓': 'chance', '💰': 'money',
    '🎴': 'card', '🤝': 'trade', '💸': 'broke', '🚔': 'policecar', '🚓': 'policecar', '👮': 'jail', '🏗': 'build', '🔫': 'gun', '⛳': 'golf', '🧊': 'ice', '🗳': 'ballot', '⚖': 'scales', '🌅': 'sunrise',
    '🚀': 'rocket', '🌸': 'flower', '🔥': 'fire', '🥇': 'medal1', '🥈': 'medal2', '🥉': 'medal3', '👑': 'crown', '💡': 'bulb', '💎': 'allin', '⏭': 'skip', '🌙': 'moon', '🍉': 'watermelon', '⭐': 'star', '✅': 'check', '❌': 'cross', '🎲': 'dice', '🔍': 'search', '⏱': 'clock', '⏰': 'clock', '⏳': 'clock', '🔀': 'shuffle', '⏏': 'popout', '↩': 'undo', '🖱': 'mouse', '📱': 'phone', '🎯': 'target', '🔧': 'wrench', '🔮': 'crystal', '⚔': 'sword',
    '🍎': 'apple', '🍒': 'cherry', '🐶': 'dog', '🐺': 'wolf', '🌟': 'glowstar', '🌕': 'fullmoon', '🌑': 'newmoon', '🐸': 'frog', '🐢': 'turtle', '🚗': 'car', '🚕': 'taxi', '🎈': 'balloon', '🏮': 'lantern',
    '🍀': 'clover', '🌿': 'herb', '🍕': 'pizza', '🧀': 'cheese', '🐝': 'bee', '🐞': 'ladybug', '🌺': 'hibiscus', '🍈': 'melon', '⚽': 'soccer', '🏀': 'basketball', '🔷': 'bluediamond', '🦊': 'fox', '🐱': 'cat', '🍓': 'strawberry', '🍇': 'grapes' };

  function paint(c, tint, shade) { return c === 'T' ? tint || '#fff' : c === 'S' ? shade || '#5a6676' : c; }

  var styled = false;
  function styles() {
    if (styled || !window.injectStylesOnce) return;
    styled = true;
    // Sized like the emoji they replace: follows font-size, never takes a tap away from its button
    window.injectStylesOnce('game-icons-styles', '.gn-icon{display:inline-block;width:1.15em;height:1.15em;vertical-align:-.22em;flex:none;overflow:visible;pointer-events:none}');
  }

  function has(name) { return Object.prototype.hasOwnProperty.call(ICONS, name); }

  function svg(name, cls, tint, shade) {
    if (!has(name)) return '';
    styles();
    return '<svg class="gn-icon' + (cls ? ' ' + cls : '') + '" data-icon="' + name + '" viewBox="0 0 48 48" width="1.15em" height="1.15em" aria-hidden="true" focusable="false">' +
      ICONS[name].map(function (l) {
        return '<path d="' + l[0] + '" fill="' + (l[1] ? paint(l[1], tint, shade) : 'none') + '"' +
          (l[2] ? ' stroke="' + paint(l[2], tint, shade) + '" stroke-width="' + (l[3] || 2) + '" stroke-linecap="round" stroke-linejoin="round"' : '') + '/>';
      }).join('') + '</svg>';
  }

  function nameOf(emoji) {
    var key = String(emoji == null ? '' : emoji).replace(/️/g, '');
    return Object.prototype.hasOwnProperty.call(EMOJI, key) ? EMOJI[key] : '';
  }

  var EMOJI_RE = new RegExp('(' + Object.keys(EMOJI).join('|') + ')\\uFE0F?', 'g');

  // Labels in the language files still carry an emoji: swap it for the drawing. `html` must already be escaped.
  function inHtml(html) { return String(html).replace(EMOJI_RE, function (m, key) { return svg(EMOJI[key]); }); }

  var sprites = {}, spriteCount = 0;
  function sprite(name, px, tint, shade) {
    var key = name + '@' + px + (tint || '') + (shade || '');
    if (sprites[key]) return sprites[key];
    if (spriteCount > 200) { sprites = {}; spriteCount = 0; } // sizes pile up while a window is being resized
    var cv = document.createElement('canvas');
    cv.width = cv.height = px;
    var c = cv.getContext('2d');
    c.scale(px / 48, px / 48);
    c.lineCap = c.lineJoin = 'round';
    ICONS[name].forEach(function (l) {
      var p = new Path2D(l[0]);
      if (l[1]) { c.fillStyle = paint(l[1], tint, shade); c.fill(p); }
      if (l[2]) { c.strokeStyle = paint(l[2], tint, shade); c.lineWidth = l[3] || 2; c.stroke(p); }
    });
    spriteCount++;
    return (sprites[key] = cv);
  }

  // Draw centred on x,y at `size` CSS px. Returns false when it could not draw, so the caller can fall back.
  function draw(ctx, name, x, y, size, tint, shade) {
    if (!has(name) || !(size > 0) || typeof Path2D !== 'function') return false;
    var px = Math.max(1, Math.ceil(size * Math.min(3, window.devicePixelRatio || 1)));
    ctx.drawImage(sprite(name, px, tint, shade), x - size / 2, y - size / 2, size, size);
    return true;
  }

  window.GameIcons = { names: Object.keys(ICONS), has: has, svg: svg, nameOf: nameOf, fromEmoji: function (e, cls) { return svg(nameOf(e), cls); }, inHtml: inHtml, draw: draw };
})();
