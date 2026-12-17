// games/lib/minigolf-courses.js — the 9 original mini golf holes.
// World is 1000 x 600 (x right, y down). Each hole:
//   boundary: closed polygon [[x,y],...] (its edges are walls; may be non-rectangular)
//   walls:    extra wall segments [x1,y1,x2,y2]
//   bumpers:  round bumpers {x,y,r}
//   sand / water: zones, rect {x,y,w,h} or circle {x,y,r}
//   slopes:   rect zones with a constant push {x,y,w,h,ax,ay} (keep |push| below grass friction 170)
//   mover:    one block {w,h,positions:[[cx,cy],...]}; it sits at positions[strokesOnHole % n]
'use strict';

const COURSES = [
  {
    id: 'h1', par: 2,
    boundary: [[100, 210], [860, 170], [920, 300], [860, 430], [100, 390]],
    tee: { x: 180, y: 300 }, cup: { x: 790, y: 300 },
  },
  {
    id: 'h2', par: 3,
    boundary: [[80, 80], [900, 80], [900, 520], [700, 520], [700, 240], [80, 240]],
    bumpers: [{ x: 560, y: 160, r: 22 }],
    tee: { x: 160, y: 160 }, cup: { x: 800, y: 440 },
  },
  {
    id: 'h3', par: 3,
    boundary: [[80, 150], [300, 60], [920, 60], [920, 540], [300, 540], [80, 450]],
    bumpers: [{ x: 420, y: 190, r: 26 }, { x: 420, y: 410, r: 26 }],
    sand: [{ x: 580, y: 230, w: 120, h: 140 }, { x: 770, y: 470, r: 50 }],
    tee: { x: 150, y: 300 }, cup: { x: 830, y: 300 },
  },
  {
    // A narrow bridge without rails across a water channel
    id: 'h4', par: 3,
    boundary: [[80, 80], [920, 80], [920, 520], [80, 520]],
    water: [{ x: 440, y: 80, w: 140, h: 180 }, { x: 440, y: 310, w: 140, h: 210 }],
    tee: { x: 170, y: 430 }, cup: { x: 800, y: 180 },
  },
  {
    id: 'h5', par: 3,
    boundary: [[80, 160], [200, 100], [920, 100], [920, 500], [200, 500], [80, 440]],
    slopes: [{ x: 360, y: 100, w: 280, h: 400, ax: 0, ay: 110 }],
    bumpers: [{ x: 500, y: 300, r: 24 }, { x: 820, y: 400, r: 26 }],
    tee: { x: 160, y: 400 }, cup: { x: 820, y: 200 },
  },
  {
    // Two rooms joined by a walled corridor; a sliding gate moves one notch after every stroke
    id: 'h6', par: 3,
    boundary: [[80, 80], [400, 80], [400, 250], [600, 250], [600, 80], [920, 80], [920, 520], [600, 520],
      [600, 350], [400, 350], [400, 520], [80, 520]],
    mover: { w: 22, h: 50, positions: [[500, 275], [500, 300], [500, 325]] },
    tee: { x: 170, y: 300 }, cup: { x: 820, y: 300 },
  },
  {
    // Island green, open only on its left side
    id: 'h7', par: 4,
    boundary: [[60, 60], [940, 60], [940, 540], [60, 540]],
    walls: [[380, 60, 380, 380]],
    water: [{ x: 560, y: 150, w: 330, h: 80 }, { x: 810, y: 230, w: 80, h: 150 }, { x: 560, y: 380, w: 330, h: 80 }],
    sand: [{ x: 200, y: 400, w: 120, h: 90 }],
    tee: { x: 150, y: 180 }, cup: { x: 700, y: 305 },
  },
  {
    id: 'h8', par: 4,
    boundary: [[200, 60], [800, 60], [940, 200], [940, 400], [800, 540], [200, 540], [60, 400], [60, 200]],
    bumpers: [
      { x: 330, y: 200, r: 30 }, { x: 330, y: 400, r: 30 }, { x: 500, y: 300, r: 30 },
      { x: 670, y: 200, r: 30 }, { x: 670, y: 400, r: 30 }, { x: 760, y: 180, r: 20 }, { x: 760, y: 420, r: 20 },
    ],
    sand: [{ x: 500, y: 120, r: 55 }, { x: 500, y: 480, r: 55 }],
    tee: { x: 130, y: 300 }, cup: { x: 870, y: 300 },
  },
  {
    // S-bend: right along the top, left along the middle (uphill), right along the bottom
    id: 'h9', par: 4,
    boundary: [[60, 60], [940, 60], [940, 540], [60, 540]],
    walls: [[60, 220, 780, 220], [220, 380, 940, 380]],
    water: [{ x: 470, y: 60, w: 90, h: 70 }],
    slopes: [{ x: 300, y: 220, w: 400, h: 160, ax: 90, ay: 0 }],
    sand: [{ x: 560, y: 440, w: 110, h: 100 }],
    tee: { x: 130, y: 140 }, cup: { x: 860, y: 460 },
  },
];

module.exports = { COURSES };
