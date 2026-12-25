// public/js/ui/rule-demo.js
// Animated step-by-step rule demonstration card component.
(function() {
  var STYLE_ID = 'rd-styles';
  var EASE = 'cubic-bezier(.2,.8,.2,1)';
  var STEP_MS = 3200;

  var CSS = [
    '.rd-card {',
    '  margin-bottom: 16px;',
    '}',
    '.rd-stage {',
    '  position: relative;',
    '  width: 100%;',
    '  height: 168px;',
    '  border-radius: 12px;',
    '  overflow: hidden;',
    '  user-select: none;',
    '  border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.12));',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-stage { height: 120px; }',
    '}',
    '.rd-stage-felt { background: #2f6b52; }',
    '.rd-stage-wood { background: #e3c08a; }',
    '.rd-stage-beige { background: #efe6d2; }',
    '.rd-stage-green { background: #184e30; }',
    '.rd-c4-hole {',
    '  position: absolute;',
    '  transform: translate(-50%, -50%);',
    '  width: 20px;',
    '  height: 20px;',
    '  border-radius: 50%;',
    '  background: #efe6d2;',
    '  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.22);',
    '  pointer-events: none;',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-c4-hole { width: 17px; height: 17px; }',
    '}',
    '.rd-grid-bg {',
    '  position: absolute;',
    '  inset: 0;',
    '  pointer-events: none;',
    '}',
    '.rd-grid-svg {',
    '  position: absolute;',
    '  inset: 0;',
    '  width: 100%;',
    '  height: 100%;',
    '  display: block;',
    '}',
    '.rd-river-text {',
    '  position: absolute;',
    '  top: 50%;',
    '  transform: translate(-50%, -50%);',
    '  font-size: 13px;',
    '  font-weight: 700;',
    '  letter-spacing: 0.18em;',
    '  color: rgba(92, 62, 26, 0.68);',
    '  pointer-events: none;',
    '  white-space: nowrap;',
    '}',
    '.rd-items {',
    '  position: absolute;',
    '  inset: 0;',
    '}',
    '.rd-item {',
    '  position: absolute;',
    '  transform: translate(-50%, -50%);',
    '  z-index: 2;',
    '  pointer-events: none;',
    '}',
    '.rd-item.rd-k-line {',
    '  left: 0;',
    '  top: 0;',
    '  width: 100%;',
    '  height: 100%;',
    '  transform: none;',
    '  z-index: 3;',
    '}',
    '.rd-line-svg {',
    '  width: 100%;',
    '  height: 100%;',
    '  display: block;',
    '}',
    '.rd-item.rd-k-label { z-index: 5; }',
    '.rd-item.rd-k-token { z-index: 4; }',

    /* Playing card */
    '.rd-playing-card {',
    '  width: 34px;',
    '  height: 48px;',
    '  border-radius: 6px;',
    '  background: var(--ge-paper, #fffdf8);',
    '  color: var(--ge-ink, #1c1b19);',
    '  border: 1px solid rgba(28, 27, 25, 0.22);',
    '  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.2);',
    '  display: flex;',
    '  flex-direction: column;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-weight: 800;',
    '  font-size: 13px;',
    '  line-height: 1.05;',
    '  text-align: center;',
    '  padding: 2px;',
    '}',
    '.rd-playing-card.is-word { font-size: 9px; letter-spacing: -0.02em; }',
    '.rd-playing-card.is-red { color: var(--ge-red, #c0392b); }',
    '.rd-playing-card.is-back {',
    '  background: #224466;',
    '  border: 2px solid #f7f4ec;',
    '}',
    '.rd-card-suit {',
    '  font-size: 11px;',
    '  line-height: 1;',
    '  margin-top: 2px;',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-playing-card { width: 28px; height: 40px; font-size: 11px; }',
    '}',

    /* UNO card */
    '.rd-uno-card {',
    '  width: 38px;',
    '  height: 54px;',
    '  border-radius: 7px;',
    '  border: 2px solid #ffffff;',
    '  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);',
    '  color: #ffffff;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-weight: 800;',
    '  font-size: 14px;',
    '  text-align: center;',
    '  padding: 2px;',
    '}',
    '.rd-uno-card.is-word { font-size: 7.5px; letter-spacing: -0.03em; }',
    '.rd-uno-red { background: #c93b2b; }',
    '.rd-uno-blue { background: #2463a6; }',
    '.rd-uno-green { background: #2d8a4e; }',
    '.rd-uno-yellow { background: #d69614; color: #1c1b19; }',
    '.rd-uno-black { background: #1d2026; }',
    '.rd-uno-back { background: #1d2026; color: #e0632a; font-size: 11px; letter-spacing: 0.04em; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-uno-card { width: 32px; height: 44px; font-size: 12px; }',
    '}',

    /* Stone */
    '.rd-stone {',
    '  width: 22px;',
    '  height: 22px;',
    '  border-radius: 50%;',
    '  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);',
    '}',
    '.rd-stone-black { background: #1c1b19; border: 1px solid #000000; }',
    '.rd-stone-white { background: #faf8f2; border: 1px solid rgba(28, 27, 25, 0.28); }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-stone { width: 17px; height: 17px; }',
    '}',

    /* Xiangqi piece */
    '.rd-xq {',
    '  width: 24px;',
    '  height: 24px;',
    '  border-radius: 50%;',
    '  background: #f9eed8;',
    '  border: 2px solid currentColor;',
    '  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.24);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-size: 13px;',
    '  font-weight: 800;',
    '  line-height: 1;',
    '}',
    '.rd-xq-red { color: #b8291e; }',
    '.rd-xq-black { color: #1c1b19; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-xq { width: 20px; height: 20px; font-size: 11px; }',
    '}',

    /* Chess piece */
    '.rd-piece {',
    '  width: 24px;',
    '  height: 24px;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-size: 21px;',
    '  line-height: 1;',
    '  font-variant-emoji: text;',
    '}',
    '.rd-piece-white {',
    '  color: #fffdf8;',
    '  text-shadow: -1px 0 #2c2013, 1px 0 #2c2013, 0 -1px #2c2013, 0 1px #2c2013, 0 1px 3px rgba(0, 0, 0, 0.45);',
    '}',
    '.rd-piece-black {',
    '  color: #1c1b19;',
    '  text-shadow: 0 0 2px rgba(255, 255, 255, 0.55), 0 1px 2px rgba(0, 0, 0, 0.25);',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-piece { width: 20px; height: 20px; font-size: 17px; }',
    '}',

    /* Disc (Connect4 / Checkers) */
    '.rd-disc {',
    '  width: 20px;',
    '  height: 20px;',
    '  border-radius: 50%;',
    '  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  color: #fef08a;',
    '}',
    '.rd-disc-red { background: #d6362c; border: 1.5px solid #8f1d16; }',
    '.rd-disc-yellow { background: #f2b705; border: 1.5px solid #a87900; }',
    '.rd-disc-black { background: #22201e; border: 1.5px solid #000000; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-disc { width: 17px; height: 17px; }',
    '}',

    /* Mark (Tic-Tac-Toe X/O) */
    '.rd-mark {',
    '  width: 28px;',
    '  height: 28px;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-size: 24px;',
    '  font-weight: 900;',
    '  line-height: 1;',
    '}',
    '.rd-mark-x { color: #c93b2b; }',
    '.rd-mark-o { color: #2463a6; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-mark { width: 22px; height: 22px; font-size: 19px; }',
    '}',

    /* Rummikub tile */
    '.rd-rtile {',
    '  width: 28px;',
    '  height: 40px;',
    '  border-radius: 5px;',
    '  background: #fffdf8;',
    '  border: 1px solid rgba(28, 27, 25, 0.24);',
    '  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-weight: 800;',
    '  font-size: 15px;',
    '  line-height: 1;',
    '  font-variant-numeric: tabular-nums;',
    '}',
    '.rd-rtile-red { color: #c93b2b; }',
    '.rd-rtile-blue { color: #1d5bbf; }',
    '.rd-rtile-orange { color: #d96b0b; }',
    '.rd-rtile-black { color: #1c1b19; }',
    '.rd-rtile-joker { color: #7c3aed; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-rtile { width: 24px; height: 34px; font-size: 13px; }',
    '}',

    /* Exploding Kittens card */
    '.rd-ek {',
    '  width: 42px;',
    '  height: 56px;',
    '  border-radius: 7px;',
    '  border: 2px solid #ffffff;',
    '  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);',
    '  color: #ffffff;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-weight: 800;',
    '  font-size: 11px;',
    '  line-height: 1.15;',
    '  text-align: center;',
    '  padding: 2px;',
    '}',
    '.rd-ek.is-word { font-size: 9px; letter-spacing: -0.02em; }',
    '.rd-ek-red { background: #c93b2b; }',
    '.rd-ek-green { background: #2d8a4e; }',
    '.rd-ek-blue { background: #2463a6; }',
    '.rd-ek-orange { background: #d96b0b; }',
    '.rd-ek-purple { background: #7c3aed; }',
    '.rd-ek-slate { background: #475569; }',
    '.rd-ek-back { background: #1d2026; color: #f97316; font-size: 13px; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-ek { width: 36px; height: 48px; font-size: 10px; }',
    '}',

    /* Person */
    '.rd-man {',
    '  display: flex;',
    '  flex-direction: column;',
    '  align-items: center;',
    '  gap: 3px;',
    '  transition: opacity 200ms ease, transform 200ms ease;',
    '}',
    '.rd-man-avatar {',
    '  width: 34px;',
    '  height: 34px;',
    '  border-radius: 50%;',
    '  background: var(--ge-paper, #fffdf8);',
    '  color: var(--ge-ink, #1c1b19);',
    '  border: 2px solid rgba(255, 255, 255, 0.85);',
    '  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.2);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '}',
    '.rd-man-name {',
    '  font-size: 11px;',
    '  font-weight: 700;',
    '  line-height: 1.15;',
    '  padding: 1px 6px;',
    '  border-radius: 6px;',
    '  background: rgba(255, 253, 248, 0.92);',
    '  color: #1c1b19;',
    '  white-space: nowrap;',
    '}',
    '.rd-stage-beige .rd-man-name {',
    '  background: rgba(255, 253, 248, 0.95);',
    '  border: 1px solid rgba(28, 27, 25, 0.14);',
    '}',
    '.rd-man.is-out {',
    '  opacity: 0.42;',
    '  filter: grayscale(1);',
    '  transform: translateY(6px);',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-man-avatar { width: 28px; height: 28px; }',
    '  .rd-man-name { font-size: 10px; }',
    '}',

    /* Dice */
    '.rd-dice {',
    '  width: 30px;',
    '  height: 30px;',
    '  border-radius: 7px;',
    '  background: #fffdf8;',
    '  border: 1.5px solid rgba(28, 27, 25, 0.25);',
    '  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.16);',
    '  display: grid;',
    '  grid-template-columns: repeat(3, 1fr);',
    '  grid-template-rows: repeat(3, 1fr);',
    '  padding: 4px;',
    '  gap: 1px;',
    '  place-items: center;',
    '}',
    '.rd-pip {',
    '  width: 5px;',
    '  height: 5px;',
    '  border-radius: 50%;',
    '  background: #1c1b19;',
    '}',
    '.rd-pip.is-red { background: #c0392b; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-dice { width: 24px; height: 24px; padding: 3px; }',
    '  .rd-pip { width: 4px; height: 4px; }',
    '}',

    /* Number / grid cell tile */
    '.rd-num {',
    '  width: 26px;',
    '  height: 26px;',
    '  border-radius: 5px;',
    '  background: #fffdf8;',
    '  color: #1c1b19;',
    '  border: 1.5px solid rgba(28, 27, 25, 0.22);',
    '  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-weight: 800;',
    '  font-size: 13px;',
    '  line-height: 1;',
    '  font-variant-numeric: tabular-nums;',
    '}',
    '.rd-num.is-sm { font-size: 10px; }',
    '.rd-num.is-xs { font-size: 8.5px; }',
    '.rd-num-given { background: #e8e0cf; color: #1c1b19; border-color: rgba(28, 27, 25, 0.25); }',
    '.rd-num-fill { background: #dbeafe; color: #1d4ed8; border-color: #60a5fa; }',
    '.rd-num-good { background: #dcfce7; color: #15803d; border-color: #4ade80; }',
    '.rd-num-bad { background: #fee2e2; color: #b91c1c; border-color: #f87171; }',
    '.rd-num-warn { background: #fef3c7; color: #92400e; border-color: #fbbf24; }',
    '.rd-num-cover { background: #cbd5e1; border-color: #94a3b8; box-shadow: inset 1px 1px 0 rgba(255, 255, 255, 0.7), inset -1px -1px 0 rgba(15, 23, 42, 0.2); }',
    '.rd-num-ms { background: #e5e7eb; border-color: #9ca3af; box-shadow: none; }',
    '.rd-num-ms-1 { color: #1d4ed8; }',
    '.rd-num-ms-2 { color: #15803d; }',
    '.rd-num-ms-3 { color: #b91c1c; }',
    '.rd-num-ms-4 { color: #1e3a8a; }',
    '.rd-num-dv-b { background: #1e293b; color: #f8fafc; border-color: #0f172a; }',
    '.rd-num-dv-w { background: #fffdf8; color: #1c1b19; border-color: #94a3b8; }',
    '.rd-num-dv-b-bad { background: #7f1d1d; color: #fecaca; border-color: #ef4444; }',
    '.rd-num-2048-2 { background: #eee4da; color: #776e65; border-color: #d6cdc4; }',
    '.rd-num-2048-4 { background: #ede0c8; color: #776e65; border-color: #d6c8b0; }',
    '.rd-num-2048-8 { background: #f2b179; color: #ffffff; border-color: #e29b5e; }',
    '.rd-num-2048-16 { background: #f59563; color: #ffffff; border-color: #e07e4b; }',
    '.rd-num-2048-32 { background: #f67c5f; color: #ffffff; border-color: #e06548; }',
    '.rd-num-2048-64 { background: #f65e3b; color: #ffffff; border-color: #dc4626; }',
    '.rd-num-2048-hi { background: #edc22e; color: #ffffff; border-color: #d4a71c; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-num { width: 20px; height: 20px; font-size: 10.5px; border-radius: 4px; }',
    '  .rd-num.is-sm { font-size: 8.5px; }',
    '  .rd-num.is-xs { font-size: 7.5px; }',
    '}',

    /* Battleship & Minesweeper markers */
    '.rd-ship {',
    '  width: 26px;',
    '  height: 26px;',
    '  border-radius: 5px;',
    '  background: #475569;',
    '  border: 1.5px solid #cbd5e1;',
    '  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '}',
    '.rd-ship::after {',
    '  content: "";',
    '  width: 8px;',
    '  height: 8px;',
    '  border-radius: 50%;',
    '  background: #94a3b8;',
    '}',
    '.rd-ship.is-sunk { background: #7f1d1d; border-color: #fca5a5; }',
    '.rd-ship.is-sunk::after { background: #fca5a5; }',
    '.rd-hit, .rd-miss, .rd-flag, .rd-mine {',
    '  width: 22px;',
    '  height: 22px;',
    '  border-radius: 50%;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '}',
    '.rd-hit {',
    '  background: #dc2626;',
    '  color: #ffffff;',
    '  border: 1.5px solid #ffffff;',
    '  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);',
    '}',
    '.rd-miss { background: rgba(255, 255, 255, 0.22); border: 2px solid #e2e8f0; }',
    '.rd-miss::after { content: ""; width: 6px; height: 6px; border-radius: 50%; background: #e2e8f0; }',
    '.rd-flag { background: #fffdf8; border: 1.5px solid rgba(28, 27, 25, 0.24); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.16); }',
    '.rd-mine { background: #f1f5f9; color: #1c1b19; border: 1.5px solid #64748b; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2); }',
    '.rd-mine.is-exploded { background: #dc2626; color: #ffffff; border-color: #7f1d1d; }',
    '.rd-item.rd-k-hit, .rd-item.rd-k-miss, .rd-item.rd-k-flag, .rd-item.rd-k-mine { z-index: 4; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-ship { width: 20px; height: 20px; }',
    '  .rd-ship::after { width: 6px; height: 6px; }',
    '  .rd-hit, .rd-miss, .rd-flag, .rd-mine { width: 17px; height: 17px; }',
    '}',

    /* Mahjong tile */
    '.rd-mj {',
    '  width: 26px;',
    '  height: 36px;',
    '  border-radius: 5px;',
    '  background: #fffdf8;',
    '  color: #1c1b19;',
    '  border: 1px solid rgba(28, 27, 25, 0.28);',
    '  border-bottom: 3px solid #cbd5e1;',
    '  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.22);',
    '  display: flex;',
    '  flex-direction: column;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-weight: 800;',
    '  font-size: 11px;',
    '  line-height: 1.05;',
    '  padding: 1px;',
    '}',
    '.rd-mj.is-en { font-size: 10px; }',
    '.rd-mj-sub-en { font-size: 8px; font-weight: 700; }',
    '.rd-mj.is-back { background: #1f7a4c; border-color: #e8f5ed; border-bottom-color: #14532d; }',
    '.rd-mj-wan { color: #b8291e; }',
    '.rd-mj-tiao { color: #1b6e35; }',
    '.rd-mj-tong { color: #1d4ed8; }',
    '.rd-mj-feng { color: #1c1b19; }',
    '.rd-mj-jian-red { color: #b8291e; }',
    '.rd-mj-jian-green { color: #1b6e35; }',
    '.rd-mj-jian-white { color: #475569; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-mj { width: 21px; height: 29px; font-size: 9px; border-bottom-width: 2px; }',
    '  .rd-mj.is-en { font-size: 8px; }',
    '  .rd-mj-sub-en { font-size: 6.5px; }',
    '}',

    /* Flight Chess plane disc */
    '.rd-plane {',
    '  width: 22px;',
    '  height: 22px;',
    '  border-radius: 50%;',
    '  border: 2px solid #ffffff;',
    '  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.28);',
    '  color: #ffffff;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '}',
    '.rd-plane-blue { background: #2563eb; }',
    '.rd-plane-red { background: #dc2626; }',
    '.rd-plane-green { background: #16a34a; }',
    '.rd-plane-yellow { background: #d97706; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-plane { width: 17px; height: 17px; border-width: 1.5px; }',
    '}',

    /* Monopoly tile */
    '.rd-tile {',
    '  width: 60px;',
    '  min-height: 48px;',
    '  border-radius: 7px;',
    '  background: #fffdf8;',
    '  color: #1c1b19;',
    '  border: 1.5px solid rgba(28, 27, 25, 0.24);',
    '  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.12);',
    '  overflow: hidden;',
    '  display: flex;',
    '  flex-direction: column;',
    '  justify-content: space-between;',
    '  text-align: center;',
    '}',
    '.rd-tile-band {',
    '  height: 9px;',
    '  width: 100%;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  gap: 2px;',
    '}',
    '.rd-tile-house {',
    '  width: 6px;',
    '  height: 6px;',
    '  background: #2d8a4e;',
    '  border: 1px solid #ffffff;',
    '  border-radius: 1px;',
    '}',
    '.rd-tile-body {',
    '  padding: 3px 3px 4px;',
    '  display: flex;',
    '  flex-direction: column;',
    '  gap: 1px;',
    '}',
    '.rd-tile-name { font-size: 11px; font-weight: 700; line-height: 1.15; }',
    '.rd-tile-price { font-size: 10px; color: #5d5850; font-variant-numeric: tabular-nums; }',
    '.rd-tile-owner { height: 4px; width: 100%; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-tile { width: 52px; min-height: 40px; }',
    '  .rd-tile-name { font-size: 10px; }',
    '}',

    /* Token */
    '.rd-token {',
    '  width: 18px;',
    '  height: 18px;',
    '  border-radius: 50%;',
    '  border: 2.5px solid #ffffff;',
    '  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.3);',
    '}',

    /* Ball (airhockey puck/mallet, pool, minigolf, bubblegulp, suikabattle) */
    '.rd-ball {',
    '  width: var(--rd-d, 20px);',
    '  height: var(--rd-d, 20px);',
    '  border-radius: 50%;',
    '  border: 1.5px solid rgba(28, 27, 25, 0.25);',
    '  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.22);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  position: relative;',
    '  overflow: hidden;',
    '  font-weight: 800;',
    '  font-size: 9px;',
    '  line-height: 1;',
    '  color: #1c1b19;',
    '}',
    '.rd-ball.is-dark-text { color: #1c1b19; }',
    '.rd-ball.is-light-text { color: #ffffff; }',
    '.rd-ball.has-shield { box-shadow: 0 0 0 2.5px rgba(56, 189, 248, 0.85), 0 2px 4px rgba(0, 0, 0, 0.2); }',
    '.rd-ball.rd-ball-mallet, .rd-ball.rd-ball-puck { position: relative; border: 0; box-shadow: 1.5px 2px 0 rgba(0, 0, 0, 0.2); }',
    '.rd-ball-mallet::before { content: ""; position: absolute; inset: 11%; border-radius: 50%; border: 1.5px solid var(--rd-ring); }',
    '.rd-ball-mallet::after { content: ""; position: absolute; inset: 30%; border-radius: 50%; background: radial-gradient(circle at 34% 34%, rgba(255, 255, 255, 0.45) 0 22%, transparent 24%), var(--rd-ring); }',
    '.rd-ball-puck::before { content: ""; position: absolute; inset: 22%; border-radius: 50%; border: 1.5px solid #ffb300; }',
    '.rd-ball-band {',
    '  position: absolute;',
    '  left: 0;',
    '  right: 0;',
    '  top: 22%;',
    '  bottom: 22%;',
    '}',
    '.rd-ball-badge {',
    '  position: relative;',
    '  z-index: 1;',
    '  min-width: 11px;',
    '  height: 11px;',
    '  padding: 0 1px;',
    '  border-radius: 999px;',
    '  background: #fffdf8;',
    '  color: #1c1b19;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-size: 8px;',
    '  font-weight: 800;',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-ball { width: calc(var(--rd-d, 20px) * 0.8); height: calc(var(--rd-d, 20px) * 0.8); font-size: 8px; }',
    '  .rd-ball-badge { min-width: 9px; height: 9px; font-size: 7px; }',
    '}',

    /* Prompt / Challenge card */
    '.rd-prompt {',
    '  width: 108px;',
    '  height: 46px;',
    '  border-radius: 8px;',
    '  background: #fffdf8;',
    '  color: #1c1b19;',
    '  border: 1.5px solid rgba(28, 27, 25, 0.2);',
    '  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.16);',
    '  overflow: hidden;',
    '  display: flex;',
    '  flex-direction: column;',
    '}',
    '.rd-prompt.is-wide { width: 164px; height: 42px; }',
    '.rd-prompt-head {',
    '  padding: 2px 6px;',
    '  font-size: 9.5px;',
    '  font-weight: 800;',
    '  line-height: 1.2;',
    '  background: #e2e8f0;',
    '  color: #1e293b;',
    '  white-space: nowrap;',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '}',
    '.rd-prompt-head.rd-tone-good { background: #dcfce7; color: #166534; }',
    '.rd-prompt-head.rd-tone-warn { background: #fef3c7; color: #92400e; }',
    '.rd-prompt-head.rd-tone-bad { background: #fee2e2; color: #991b1b; }',
    '.rd-prompt-head.rd-tone-blue { background: #dbeafe; color: #1e40af; }',
    '.rd-prompt-body {',
    '  flex: 1;',
    '  padding: 2px 6px;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  text-align: center;',
    '  font-size: 11.5px;',
    '  font-weight: 800;',
    '  line-height: 1.15;',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-prompt { width: 90px; height: 38px; }',
    '  .rd-prompt.is-wide { width: 138px; height: 35px; }',
    '  .rd-prompt-head { font-size: 8.5px; }',
    '  .rd-prompt-body { font-size: 10px; }',
    '}',

    /* Snake segment */
    '.rd-snake {',
    '  width: 20px;',
    '  height: 18px;',
    '  border-radius: 5px;',
    '  border: 1.5px solid rgba(255, 255, 255, 0.7);',
    '  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);',
    '  position: relative;',
    '}',
    '.rd-snake-blue { background: #2563eb; }',
    '.rd-snake-red { background: #dc2626; }',
    '.rd-snake-dead { background: #64748b; border-color: #cbd5e1; opacity: 0.78; }',
    '.rd-snake-eye {',
    '  position: absolute;',
    '  width: 3.5px;',
    '  height: 3.5px;',
    '  border-radius: 50%;',
    '  background: #ffffff;',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-snake { width: 16px; height: 14px; border-radius: 4px; }',
    '  .rd-snake-eye { width: 3px; height: 3px; }',
    '}',

    /* Sheep Tile stacked tile */
    '.rd-st {',
    '  width: 28px;',
    '  height: 32px;',
    '  border-radius: 6px;',
    '  background: #fffdf8;',
    '  border: 1.5px solid rgba(28, 27, 25, 0.25);',
    '  border-bottom: 3px solid #cbd5e1;',
    '  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '}',
    '.rd-st.is-covered {',
    '  background: #cbd5e1;',
    '  border-color: #94a3b8;',
    '  border-bottom-color: #64748b;',
    '  opacity: 0.75;',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-st { width: 22px; height: 26px; border-bottom-width: 2px; }',
    '}',

    /* Sketch drawing */
    '.rd-sketch {',
    '  width: 56px;',
    '  height: 42px;',
    '  border-radius: 7px;',
    '  background: #fffdf8;',
    '  border: 1.5px dashed rgba(71, 85, 105, 0.45);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-sketch { width: 46px; height: 35px; }',
    '}',

    /* Turtle Soup bowl */
    '.rd-soup {',
    '  width: 42px;',
    '  height: 34px;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .rd-soup { width: 34px; height: 28px; }',
    '}',

    /* Label */
    '.rd-label {',
    '  font-size: 12px;',
    '  font-weight: 700;',
    '  line-height: 1.2;',
    '  padding: 4px 10px;',
    '  border-radius: 999px;',
    '  background: rgba(255, 253, 248, 0.94);',
    '  color: #1c1b19;',
    '  border: 1px solid rgba(28, 27, 25, 0.16);',
    '  white-space: nowrap;',
    '  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.14);',
    '}',
    '.rd-label.rd-tone-good { background: #e8f5ed; color: #1b5e38; border-color: #6ab587; }',
    '.rd-label.rd-tone-warn { background: #fdf3dc; color: #7a4b0b; border-color: #d9a441; }',
    '.rd-label.rd-tone-bad { background: #fce9e7; color: #8c2318; border-color: #d87a70; }',

    /* Caption */
    '.rd-caption-box { display: grid; margin-top: 10px; }',
    '.rd-caption-box > * { grid-area: 1 / 1; }',
    '.rd-caption-ghost { visibility: hidden; pointer-events: none; }',
    '.rd-caption, .rd-caption-ghost {',
    '  font-size: 15px;',
    '  line-height: 1.45;',
    '  min-height: 44px;',
    '  color: var(--text, #1a1a1a);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  text-align: center;',
    '}',

    /* Controls row */
    '.rd-controls {',
    '  margin-top: 8px;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  gap: 4px;',
    '}',
    '.rd-btn {',
    '  min-width: 40px;',
    '  min-height: 40px;',
    '  padding: 0 10px;',
    '  border-radius: 10px;',
    '  border: 1px solid var(--border, #e2e2e2);',
    '  background: var(--bg, #f8f9fa);',
    '  color: var(--text, #1a1a1a);',
    '  font: inherit;',
    '  font-size: 13px;',
    '  font-weight: 700;',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  cursor: pointer;',
    '  flex-shrink: 0;',
    '  -webkit-tap-highlight-color: transparent;',
    '}',
    '.rd-btn:disabled { opacity: 0.4; cursor: default; }',
    '.rd-btn:active:not(:disabled) { transform: scale(0.96); }',
    '.rd-btn:focus-visible, .rd-dot:focus-visible { outline: 2px solid var(--accent, #c8a45c); outline-offset: 2px; }',
    '.rd-btn-play { width: 40px; padding: 0; }',
    '.rd-dots {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  gap: 2px;',
    '  flex: 1 1 auto;',
    '  min-width: 0;',
    '}',
    '.rd-dot {',
    '  position: relative;',
    '  width: 24px;',
    '  height: 40px;',
    '  min-height: 40px;',
    '  padding: 0;',
    '  border: 0;',
    '  background: transparent;',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  cursor: pointer;',
    '  -webkit-tap-highlight-color: transparent;',
    '}',
    '.rd-dot::after {',
    '  content: "";',
    '  position: absolute;',
    '  inset: 0 -8px;',
    '}',
    '.rd-dot-core {',
    '  width: 8px;',
    '  height: 8px;',
    '  border-radius: 50%;',
    '  border: 1.5px solid var(--text-muted, #888);',
    '  background: transparent;',
    '  transition: background-color 160ms ease, border-color 160ms ease, transform 160ms ease;',
    '}',
    '.rd-dot.is-active .rd-dot-core {',
    '  background: var(--accent, #c8a45c);',
    '  border-color: var(--accent, #c8a45c);',
    '  transform: scale(1.15);',
    '}',

    /* Dark theme readability */
    ':root[data-theme="dark"] .rd-stage { border-color: var(--lb-border, rgba(255,255,255,0.12)); }',
    ':root[data-theme="dark"] .rd-caption { color: var(--lb-text, #f5f5f7); }',
    ':root[data-theme="dark"] .rd-btn {',
    '  background: var(--lb-surface-2, #22252c);',
    '  border-color: var(--lb-border, rgba(255,255,255,0.1));',
    '  color: var(--lb-text, #f5f5f7);',
    '}',
    ':root[data-theme="dark"] .rd-dot-core { border-color: var(--lb-text-3, #6c707a); }',
    ':root[data-theme="dark"] .rd-dot.is-active .rd-dot-core {',
    '  background: var(--lb-accent, #ff7838);',
    '  border-color: var(--lb-accent, #ff7838);',
    '}',

    '@media (prefers-reduced-motion: reduce) {',
    '  .rd-btn:active:not(:disabled) { transform: none; }',
    '  .rd-man, .rd-dot-core { transition: none; }',
    '}'
  ].join('\n');

  function ensureStyles() {
    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce(STYLE_ID, CSS);
      return;
    }
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function isReducedMotion() {
    if (window.Motion && typeof window.Motion.reduced === 'function') {
      return !!window.Motion.reduced();
    }
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function tr(key, fallback) {
    if (typeof window._t === 'function') {
      var val = window._t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function trf(key, fallback) {
    var args = Array.prototype.slice.call(arguments, 2);
    if (typeof window._tf === 'function') {
      var val = window._tf.apply(window, [key].concat(args));
      if (val && val !== key) return val;
    }
    var i = 0;
    return String(fallback).replace(/%s/g, function() {
      return args[i++] !== undefined ? args[i - 1] : '%s';
    });
  }

  var esc = window.escapeHtml;

  function getItemTitle(item, lang) {
    if (lang === 'en' && item.enTitle !== undefined) return window._pick(item.title, item.enTitle);
    if (item.title !== undefined) return window._pick(item.title);
    return '';
  }

  var ST_ICONS = {
    leaf: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 4C11 4 5 9 5 17c4 0 8-1 11-4 2-2 3-5 3-9Z" fill="#22c55e" stroke="#15803d" stroke-width="1.6"/><path d="M5 19c3-3 7-6 11-9" stroke="#15803d" stroke-width="1.6" stroke-linecap="round"/></svg>',
    carrot: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14 5l5 5-9 10-5-5 9-10Z" fill="#f97316" stroke="#c2410c" stroke-width="1.5"/><path d="M16 4l2-2M19 7l2-2" stroke="#16a34a" stroke-width="2" stroke-linecap="round"/></svg>',
    corn: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><ellipse cx="12" cy="11" rx="4.5" ry="7" fill="#facc15" stroke="#ca8a04" stroke-width="1.5"/><path d="M7 13c1 4 3 6 5 7 2-1 4-3 5-7" stroke="#16a34a" stroke-width="1.8" stroke-linecap="round"/></svg>',
    grape: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="9" cy="10" r="2.6" fill="#9333ea"/><circle cx="15" cy="10" r="2.6" fill="#9333ea"/><circle cx="12" cy="14" r="2.6" fill="#7e22ce"/><circle cx="9" cy="17" r="2.4" fill="#7e22ce"/><circle cx="15" cy="17" r="2.4" fill="#7e22ce"/><path d="M12 7V4" stroke="#15803d" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };

  var SKETCH_SVGS = {
    cat: '<svg width="42" height="32" viewBox="0 0 48 36" fill="none" stroke="#1c1b19" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 14l2-7 5 5h6l5-5 2 7c2 3 2 9-1 13-3 3-15 3-18 0-3-4-3-10-1-13Z"/><circle cx="20" cy="18" r="1.3" fill="#1c1b19"/><circle cx="28" cy="18" r="1.3" fill="#1c1b19"/><path d="M22 22l2 1.5 2-1.5"/><path d="M11 19h5M11 22h5M32 19h5M32 22h5"/></svg>',
    tiger: '<svg width="42" height="32" viewBox="0 0 48 36" fill="none" stroke="#d97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="24" cy="19" r="11"/><path d="M14 11l3-4 4 3M34 11l-3-4-4 3"/><path d="M24 10v4M18 14l2 2M30 14l-2 2"/><circle cx="20" cy="18" r="1.3" fill="#1c1b19" stroke="none"/><circle cx="28" cy="18" r="1.3" fill="#1c1b19" stroke="none"/><path d="M21 23h6" stroke="#1c1b19"/></svg>'
  };

  function getItemText(item, lang) {
    if (lang === 'en' && item.enText !== undefined) return window._pick(item.text, item.enText);
    if (item.text !== undefined) return window._pick(item.text);
    if (lang === 'en' && item.enName !== undefined) return window._pick(item.name, item.enName);
    if (item.name !== undefined) return window._pick(item.name);
    return '';
  }

  var SUIT_SYM = { s: '♠', h: '♥', c: '♣', d: '♦' };
  var DICE_PIPS = {
    1: [4],
    2: [2, 6],
    3: [2, 4, 6],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
  };

  function buildGridBg(demo) {
    var wrap = document.createElement('div');
    wrap.className = 'rd-grid-bg';
    var cols = demo.cols || (demo.river ? 9 : 7);
    var rows = demo.rows || (demo.river ? 6 : 5);
    var xMin = demo.xMin != null ? demo.xMin : (demo.river ? 10 : (demo.board ? 10 : 14));
    var xMax = demo.xMax != null ? demo.xMax : (demo.river ? 90 : (demo.board ? 90 : 86));
    var yMin = demo.yMin != null ? demo.yMin : (demo.river ? 14 : (demo.board ? 10 : 16));
    var yMax = demo.yMax != null ? demo.yMax : (demo.river ? 86 : (demo.board ? 90 : 84));
    var stroke = 'rgba(92, 62, 26, 0.58)';
    var lines = '';
    var c, r, x, y, cw, ch;

    if (demo.board === 'checker') {
      cw = (xMax - xMin) / cols;
      ch = (yMax - yMin) / rows;
      var parity = demo.darkParity != null ? demo.darkParity : 1;
      for (r = 0; r < rows; r++) {
        for (c = 0; c < cols; c++) {
          var isDark = (r + c) % 2 === parity;
          lines += '<rect x="' + (xMin + c * cw) + '" y="' + (yMin + r * ch) + '" width="' + cw + '" height="' + ch + '" fill="' + (isDark ? '#b58863' : '#f0d9b5') + '"/>';
        }
      }
      lines += '<rect x="' + xMin + '" y="' + yMin + '" width="' + (xMax - xMin) + '" height="' + (yMax - yMin) + '" fill="none" stroke="rgba(68, 44, 20, 0.65)" stroke-width="0.7"/>';
    } else if (demo.board === 'cells') {
      cw = (xMax - xMin) / cols;
      ch = (yMax - yMin) / rows;
      if (demo.boardStyle === 'connect4') {
        lines += '<rect x="' + xMin + '" y="' + yMin + '" width="' + (xMax - xMin) + '" height="' + (yMax - yMin) + '" rx="2.4" ry="3.2" fill="#2162c4" stroke="#164696" stroke-width="0.8"/>';
      } else if (demo.boardStyle === 'reversi') {
        lines += '<rect x="' + xMin + '" y="' + yMin + '" width="' + (xMax - xMin) + '" height="' + (yMax - yMin) + '" fill="#1f6b42" stroke="#0f3d24" stroke-width="0.8"/>';
        for (r = 1; r < rows; r++) {
          y = yMin + r * ch;
          lines += '<line x1="' + xMin + '" y1="' + y + '" x2="' + xMax + '" y2="' + y + '" stroke="rgba(255, 255, 255, 0.28)" stroke-width="0.5"/>';
        }
        for (c = 1; c < cols; c++) {
          x = xMin + c * cw;
          lines += '<line x1="' + x + '" y1="' + yMin + '" x2="' + x + '" y2="' + yMax + '" stroke="rgba(255, 255, 255, 0.28)" stroke-width="0.5"/>';
        }
      } else if (demo.boardStyle === 'sea') {
        lines += '<rect x="' + xMin + '" y="' + yMin + '" width="' + (xMax - xMin) + '" height="' + (yMax - yMin) + '" fill="#1e4b7a" stroke="#0f2942" stroke-width="0.8"/>';
        for (r = 1; r < rows; r++) {
          y = yMin + r * ch;
          lines += '<line x1="' + xMin + '" y1="' + y + '" x2="' + xMax + '" y2="' + y + '" stroke="rgba(255, 255, 255, 0.24)" stroke-width="0.5"/>';
        }
        for (c = 1; c < cols; c++) {
          x = xMin + c * cw;
          lines += '<line x1="' + x + '" y1="' + yMin + '" x2="' + x + '" y2="' + yMax + '" stroke="rgba(255, 255, 255, 0.24)" stroke-width="0.5"/>';
        }
      } else if (demo.boardStyle === 'meadow') {
        // Jungle: grass, with a stretch of river in the middle of the board
        for (r = 0; r < rows; r++) {
          for (c = 0; c < cols; c++) {
            var wet = c === 2 && r > 0 && r < rows - 1;
            lines += '<rect x="' + (xMin + c * cw) + '" y="' + (yMin + r * ch) + '" width="' + cw + '" height="' + ch + '" fill="' + (wet ? '#5fb2dd' : (r + c) % 2 ? '#a9cf7c' : '#b8d98c') + '" stroke="rgba(60, 40, 15, 0.25)" stroke-width="0.4"/>';
          }
        }
      } else if (demo.boardStyle === 'g2048') {
        lines += '<rect x="' + xMin + '" y="' + yMin + '" width="' + (xMax - xMin) + '" height="' + (yMax - yMin) + '" rx="2" ry="2.8" fill="#bbada0" stroke="#a39487" stroke-width="0.8"/>';
        for (r = 0; r < rows; r++) {
          for (c = 0; c < cols; c++) {
            lines += '<rect x="' + (xMin + c * cw + 1.1) + '" y="' + (yMin + r * ch + 1.6) + '" width="' + (cw - 2.2) + '" height="' + (ch - 3.2) + '" rx="1.2" ry="1.8" fill="#cdc1b4"/>';
          }
        }
      } else {
        lines += '<rect x="' + xMin + '" y="' + yMin + '" width="' + (xMax - xMin) + '" height="' + (yMax - yMin) + '" fill="#fffdf8" fill-opacity="0.55" stroke="rgba(92, 62, 26, 0.45)" stroke-width="0.7"/>';
        for (r = 1; r < rows; r++) {
          y = yMin + r * ch;
          lines += '<line x1="' + xMin + '" y1="' + y + '" x2="' + xMax + '" y2="' + y + '" stroke="rgba(92, 62, 26, 0.52)" stroke-width="0.7"/>';
        }
        for (c = 1; c < cols; c++) {
          x = xMin + c * cw;
          lines += '<line x1="' + x + '" y1="' + yMin + '" x2="' + x + '" y2="' + yMax + '" stroke="rgba(92, 62, 26, 0.52)" stroke-width="0.7"/>';
        }
        if (demo.boxCols) {
          for (c = demo.boxCols; c < cols; c += demo.boxCols) {
            x = xMin + c * cw;
            lines += '<line x1="' + x + '" y1="' + yMin + '" x2="' + x + '" y2="' + yMax + '" stroke="rgba(68, 44, 20, 0.85)" stroke-width="1.3"/>';
          }
        }
      }
    } else if (demo.board === 'flight') {
      lines += '<rect x="6" y="10" width="18" height="28" rx="2" ry="3" fill="#dbeafe" fill-opacity="0.7" stroke="#2563eb" stroke-width="0.7" stroke-dasharray="2 1.5"/>';
      lines += '<rect x="70" y="10" width="24" height="30" rx="2" ry="3" fill="#fef3c7" fill-opacity="0.85" stroke="#d97706" stroke-width="0.8"/>';
      var fcFills = ['#dbeafe', '#dcfce7', '#fee2e2', '#fef3c7'];
      var fcStrokes = ['#60a5fa', '#4ade80', '#f87171', '#fbbf24'];
      var fcW = 88 / 9;
      for (c = 0; c < 9; c++) {
        var ci = c % 4;
        lines += '<rect x="' + (6 + c * fcW) + '" y="48" width="' + fcW + '" height="20" fill="' + fcFills[ci] + '" stroke="' + fcStrokes[ci] + '" stroke-width="0.65"/>';
      }
    } else if (demo.board === 'airhockey') {
      // Same table as the game's canvas (renderers/airhockey.js), laid sideways: you are red, on the left.
      // The SVG is stretched to the stage, so strokes keep their pixel width and dots are zero-length round strokes.
      var ahS = ' fill="none" stroke-linecap="round" vector-effect="non-scaling-stroke"';
      var ahDots = '';
      for (r = 0; r < 6; r++) for (c = 0; c < 15; c++) ahDots += 'M' + (9 + c * 5.86) + ' ' + (16 + r * 13.6) + 'h0';
      lines += '<rect x="0.8" y="1.5" width="98.4" height="97" rx="6" ry="10" fill="#1d2733"/>';
      lines += '<rect x="5" y="8.5" width="90" height="83" rx="3" ry="5" fill="#eef5fa"/>';
      lines += '<path d="' + ahDots + '" stroke="rgba(29,39,51,0.13)" stroke-width="1.8"' + ahS + '/>';
      lines += '<line x1="50" y1="8.5" x2="50" y2="91.5" stroke="rgba(198,40,40,0.55)" stroke-width="2"' + ahS + '/>';
      lines += '<ellipse cx="50" cy="50" rx="8" ry="13.5" stroke="rgba(21,101,192,0.45)" stroke-width="1.6"' + ahS + '/>';
      [['#ef5350', 5, 1, 0.8], ['#42a5f5', 95, 0, 95]].forEach(function(g) {
        lines += '<path d="M' + g[1] + ' 28A13 22 0 0 ' + g[2] + ' ' + g[1] + ' 72" stroke="' + g[0] + '" stroke-opacity="0.6" stroke-width="1.6"' + ahS + '/>';
        lines += '<rect x="' + g[3] + '" y="33" width="4.2" height="34" fill="#0b1118"/>';
        lines += '<line x1="' + g[1] + '" y1="33" x2="' + g[1] + '" y2="67" stroke="' + g[0] + '" stroke-width="2.5" vector-effect="non-scaling-stroke"/>';
      });
    } else if (demo.board === 'pool') {
      lines += '<rect x="4" y="6" width="92" height="88" rx="4" ry="6" fill="#1b6b3a" stroke="#6b3f1d" stroke-width="2.6"/>';
      lines += '<line x1="26" y1="7.5" x2="26" y2="92.5" stroke="rgba(255,255,255,0.28)" stroke-width="0.6" stroke-dasharray="2 1.5"/>';
      var pk = [[6, 9], [50, 7.5], [94, 9], [6, 91], [50, 92.5], [94, 91]];
      for (c = 0; c < pk.length; c++) {
        lines += '<ellipse cx="' + pk[c][0] + '" cy="' + pk[c][1] + '" rx="3" ry="5" fill="#111827"/>';
      }
    } else if (demo.board === 'golf') {
      lines += '<rect x="6" y="10" width="88" height="80" rx="4" ry="6" fill="#2f855a" stroke="#b45309" stroke-width="2"/>';
      lines += '<ellipse cx="46" cy="68" rx="10" ry="11" fill="#38bdf8" stroke="#0284c7" stroke-width="0.8"/>';
      lines += '<ellipse cx="64" cy="28" rx="9" ry="10" fill="#fde68a" stroke="#d97706" stroke-width="0.7"/>';
      lines += '<rect x="13" y="42" width="10" height="16" rx="1.5" fill="#4ade80" fill-opacity="0.4"/>';
      lines += '<ellipse cx="82" cy="50" rx="3.4" ry="5.7" fill="#1c1b19" stroke="#e2e8f0" stroke-width="0.7"/>';
      lines += '<line x1="82" y1="50" x2="82" y2="26" stroke="#fffdf8" stroke-width="0.8"/>';
      lines += '<polygon points="82,26 90,30 82,34" fill="#dc2626"/>';
    } else if (demo.board === 'arena') {
      lines += '<rect x="4" y="6" width="92" height="88" rx="3" ry="5" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.9"/>';
      for (c = 20; c < 92; c += 16) {
        lines += '<line x1="' + c + '" y1="6" x2="' + c + '" y2="94" stroke="#e2e8f0" stroke-width="0.5"/>';
      }
      for (r = 22; r < 92; r += 18) {
        lines += '<line x1="4" y1="' + r + '" x2="96" y2="' + r + '" stroke="#e2e8f0" stroke-width="0.5"/>';
      }
    } else if (demo.board === 'canvas') {
      lines += '<rect x="6" y="6" width="88" height="88" rx="3" ry="5" fill="#fffdf8" stroke="#cbd5e1" stroke-width="1"/>';
    } else if (demo.board === 'suika') {
      lines += '<rect x="10" y="8" width="44" height="84" rx="2" ry="3" fill="#fff8f0" stroke="#94a3b8" stroke-width="1.1"/>';
      lines += '<line x1="10" y1="24" x2="54" y2="24" stroke="#ef4444" stroke-width="0.8" stroke-dasharray="2.5 2"/>';
    } else if (demo.board === 'sheeptile') {
      lines += '<rect x="14" y="69" width="72" height="22" rx="3" ry="5" fill="#f5ead4" stroke="#b58863" stroke-width="1"/>';
      for (c = 25; c <= 75; c += 10) {
        lines += '<line x1="' + c + '" y1="71" x2="' + c + '" y2="89" stroke="rgba(181,136,99,0.45)" stroke-width="0.6"/>';
      }
    } else if (demo.river) {
      var topEnd = 42;
      var botStart = 58;
      var topRows = [14, 28, 42];
      var botRows = [58, 72, 86];
      for (r = 0; r < topRows.length; r++) {
        lines += '<line x1="' + xMin + '" y1="' + topRows[r] + '" x2="' + xMax + '" y2="' + topRows[r] + '" stroke="' + stroke + '" stroke-width="0.6"/>';
      }
      for (r = 0; r < botRows.length; r++) {
        lines += '<line x1="' + xMin + '" y1="' + botRows[r] + '" x2="' + xMax + '" y2="' + botRows[r] + '" stroke="' + stroke + '" stroke-width="0.6"/>';
      }
      for (c = 0; c < cols; c++) {
        x = xMin + (xMax - xMin) * (c / (cols - 1));
        if (c === 0 || c === cols - 1) {
          lines += '<line x1="' + x + '" y1="' + yMin + '" x2="' + x + '" y2="' + yMax + '" stroke="' + stroke + '" stroke-width="0.7"/>';
        } else {
          lines += '<line x1="' + x + '" y1="' + yMin + '" x2="' + x + '" y2="' + topEnd + '" stroke="' + stroke + '" stroke-width="0.6"/>';
          lines += '<line x1="' + x + '" y1="' + botStart + '" x2="' + x + '" y2="' + yMax + '" stroke="' + stroke + '" stroke-width="0.6"/>';
        }
      }
      // Palace diagonals (cols 3..5 -> x=40..60)
      lines += '<line x1="40" y1="14" x2="60" y2="42" stroke="' + stroke + '" stroke-width="0.5"/>';
      lines += '<line x1="60" y1="14" x2="40" y2="42" stroke="' + stroke + '" stroke-width="0.5"/>';
      lines += '<line x1="40" y1="58" x2="60" y2="86" stroke="' + stroke + '" stroke-width="0.5"/>';
      lines += '<line x1="60" y1="58" x2="40" y2="86" stroke="' + stroke + '" stroke-width="0.5"/>';
    } else {
      for (r = 0; r < rows; r++) {
        y = rows > 1 ? yMin + (yMax - yMin) * (r / (rows - 1)) : 50;
        lines += '<line x1="' + xMin + '" y1="' + y + '" x2="' + xMax + '" y2="' + y + '" stroke="' + stroke + '" stroke-width="0.6"/>';
      }
      for (c = 0; c < cols; c++) {
        x = cols > 1 ? xMin + (xMax - xMin) * (c / (cols - 1)) : 50;
        lines += '<line x1="' + x + '" y1="' + yMin + '" x2="' + x + '" y2="' + yMax + '" stroke="' + stroke + '" stroke-width="0.6"/>';
      }
      lines += '<circle cx="50" cy="50" r="1.4" fill="' + stroke + '"/>';
    }

    wrap.innerHTML = '<svg class="rd-grid-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + lines + '</svg>';
    if (demo.board === 'cells' && demo.boardStyle === 'connect4') {
      cw = (xMax - xMin) / cols;
      ch = (yMax - yMin) / rows;
      for (r = 0; r < rows; r++) {
        for (c = 0; c < cols; c++) {
          var hole = document.createElement('div');
          hole.className = 'rd-c4-hole';
          hole.style.left = (xMin + (c + 0.5) * cw) + '%';
          hole.style.top = (yMin + (r + 0.5) * ch) + '%';
          wrap.appendChild(hole);
        }
      }
    }
    if (demo.river) {
      var leftRiver = document.createElement('span');
      leftRiver.className = 'rd-river-text';
      leftRiver.style.left = '28%';
      leftRiver.textContent = window._pick('楚河');
      var rightRiver = document.createElement('span');
      rightRiver.className = 'rd-river-text';
      rightRiver.style.left = '72%';
      rightRiver.textContent = window._pick('汉界');
      wrap.appendChild(leftRiver);
      wrap.appendChild(rightRiver);
    }
    return wrap;
  }

  function renderItemInner(el, item, lang) {
    var k = item.k;
    var text = getItemText(item, lang);
    if (k === 'card') {
      if (item.back) {
        el.innerHTML = '<div class="rd-playing-card is-back"></div>';
      } else {
        var isRed = item.color === 'red' || item.suit === 'h' || item.suit === 'd';
        var sym = item.suit && SUIT_SYM[item.suit] ? '<span class="rd-card-suit">' + SUIT_SYM[item.suit] + '</span>' : '';
        el.innerHTML = '<div class="rd-playing-card' + (isRed ? ' is-red' : '') + (/^[A-Za-z\u00c0-\u024f]{4,}$/.test(text) ? ' is-word' : '') + '"><span>' + esc(text) + '</span>' + sym + '</div>';
      }
    } else if (k === 'uno') {
      if (item.back) {
        el.innerHTML = '<div class="rd-uno-card rd-uno-back">UNO</div>';
      } else {
        var uc = item.color || 'red';
        el.innerHTML = '<div class="rd-uno-card rd-uno-' + esc(uc) + (/^[A-Za-z\u00c0-\u024f]{5,}$/.test(text) ? ' is-word' : '') + '">' + esc(text) + '</div>';
      }
    } else if (k === 'stone') {
      var sc = item.color === 'white' ? 'white' : 'black';
      el.innerHTML = '<div class="rd-stone rd-stone-' + sc + '"></div>';
    } else if (k === 'xq') {
      var xc = item.color === 'red' ? 'red' : 'black';
      // The same characters as on the board (chinesechess.js)
      var xt = window.traditionalPieces && window.traditionalPieces() ? ({ '帅': '帥', '将': '將', '車': xc === 'red' ? '俥' : '車', '车': xc === 'red' ? '俥' : '車', '馬': xc === 'red' ? '傌' : '馬', '马': xc === 'red' ? '傌' : '馬' })[text] || text : text;
      el.innerHTML = '<div class="rd-xq rd-xq-' + xc + '">' + esc(xt) + '</div>';
    } else if (k === 'piece') {
      var pc = item.color === 'white' ? 'white' : 'black';
      el.innerHTML = '<div class="rd-piece rd-piece-' + pc + '">' + esc(text) + '</div>';
    } else if (k === 'disc') {
      var dc = item.color || 'red';
      var crownSvg = item.king
        ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 18h18v2H3v-2zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3z"/></svg>'
        : '';
      el.innerHTML = '<div class="rd-disc rd-disc-' + esc(dc) + '">' + crownSvg + '</div>';
    } else if (k === 'mark') {
      var mkType = (text === 'O' || item.color === 'blue') ? 'o' : 'x';
      el.innerHTML = '<div class="rd-mark rd-mark-' + mkType + '">' + esc(text) + '</div>';
    } else if (k === 'rtile') {
      var rtc = item.color || 'black';
      el.innerHTML = '<div class="rd-rtile rd-rtile-' + esc(rtc) + '">' + esc(text) + '</div>';
    } else if (k === 'ek') {
      if (item.back) {
        el.innerHTML = '<div class="rd-ek rd-ek-back">?</div>';
      } else {
        var ekc = item.color || 'slate';
        el.innerHTML = '<div class="rd-ek rd-ek-' + esc(ekc) + (/^[A-Za-z\u00c0-\u024f]{5,}$/.test(text) ? ' is-word' : '') + '">' + esc(text) + '</div>';
      }
    } else if (k === 'man') {
      var outCls = item.out ? ' is-out' : '';
      var avatarSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/></svg>';
      el.innerHTML = '<div class="rd-man' + outCls + '"><div class="rd-man-avatar">' + avatarSvg + '</div><div class="rd-man-name">' + esc(text) + '</div></div>';
    } else if (k === 'dice') {
      var val = Math.max(1, Math.min(6, Number(item.value) || 1));
      var pips = DICE_PIPS[val] || [4];
      var cells = '';
      for (var i = 0; i < 9; i++) {
        if (pips.indexOf(i) !== -1) {
          cells += '<span class="rd-pip' + (val === 1 || val === 4 ? ' is-red' : '') + '"></span>';
        } else {
          cells += '<span></span>';
        }
      }
      el.innerHTML = '<div class="rd-dice" aria-label="' + esc(val) + '">' + cells + '</div>';
    } else if (k === 'tile') {
      var bandColor = item.color || '#e0632a';
      var housesHtml = '';
      var hCount = Math.max(0, Math.min(4, Number(item.houses) || 0));
      for (var h = 0; h < hCount; h++) housesHtml += '<span class="rd-tile-house"></span>';
      var ownerHtml = item.owner ? '<div class="rd-tile-owner" style="background:' + esc(item.owner) + '"></div>' : '';
      el.innerHTML = '<div class="rd-tile">'
        + '<div class="rd-tile-band" style="background:' + esc(bandColor) + '">' + housesHtml + '</div>'
        + '<div class="rd-tile-body">'
        + '<div class="rd-tile-name">' + esc(text) + '</div>'
        + (item.price ? '<div class="rd-tile-price">' + esc(item.price) + '</div>' : '')
        + '</div>'
        + ownerHtml
        + '</div>';
    } else if (k === 'token') {
      el.innerHTML = '<div class="rd-token" style="background:' + esc(item.color || '#2563eb') + '"></div>';
    } else if (k === 'num') {
      var nTheme = item.theme || 'given';
      var nCls = 'rd-num';
      if (nTheme === '2048') {
        var nVal = Number(text) || 2;
        nCls += nVal <= 64 ? (' rd-num-2048-' + nVal) : ' rd-num-2048-hi';
      } else if (nTheme === 'ms') {
        nCls += ' rd-num-ms' + (text ? (' rd-num-ms-' + esc(text)) : '');
      } else {
        nCls += ' rd-num-' + esc(nTheme);
      }
      if (String(text).length >= 4) nCls += ' is-xs';
      else if (String(text).length === 3) nCls += ' is-sm';
      el.innerHTML = '<div class="' + nCls + '">' + esc(text) + '</div>';
    } else if (k === 'ship') {
      el.innerHTML = '<div class="rd-ship' + (item.sunk ? ' is-sunk' : '') + '"></div>';
    } else if (k === 'hit') {
      el.innerHTML = '<div class="rd-hit"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></div>';
    } else if (k === 'miss') {
      el.innerHTML = '<div class="rd-miss"></div>';
    } else if (k === 'flag') {
      el.innerHTML = '<div class="rd-flag"><svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v18" stroke="#1c1b19" stroke-width="2.4" stroke-linecap="round"/><path d="M7 4l11 4.2L7 12.5z" fill="#dc2626"/></svg></div>';
    } else if (k === 'mine') {
      el.innerHTML = '<div class="rd-mine' + (item.exploded ? ' is-exploded' : '') + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="5.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M19.1 4.9l-2.8 2.8M7.7 16.3l-2.8 2.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></div>';
    } else if (k === 'mj') {
      if (item.back) {
        el.innerHTML = '<div class="rd-mj is-back"></div>';
      } else {
        var mjCls = 'rd-mj';
        if (lang === 'en') mjCls += ' is-en';
        if (item.suit === 'jian') {
          mjCls += ' rd-mj-jian-' + (item.color || 'red');
        } else if (item.suit) {
          mjCls += ' rd-mj-' + esc(item.suit);
        }
        var mjParts;
        if (text.indexOf('\n') !== -1) mjParts = text.split('\n');
        else if (lang === 'en' && text.indexOf(' ') !== -1) mjParts = text.split(' ');
        else if (lang !== 'en' && text.length === 2) mjParts = [text.charAt(0), text.charAt(1)];
        else mjParts = [text];
        var mjInner = mjParts.length >= 2
          ? '<span>' + esc(mjParts[0]) + '</span><span' + (lang === 'en' ? ' class="rd-mj-sub-en"' : '') + '>' + esc(mjParts[1]) + '</span>'
          : '<span>' + esc(mjParts[0]) + '</span>';
        el.innerHTML = '<div class="' + mjCls + '">' + mjInner + '</div>';
      }
    } else if (k === 'plane') {
      var plc = item.color || 'blue';
      el.innerHTML = '<div class="rd-plane rd-plane-' + esc(plc) + '"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg></div>';
    } else if (k === 'ball') {
      var diam = Number(item.d) || 20;
      var bc = item.color || '#2563eb';
      var bCls = 'rd-ball' + (item.shield ? ' has-shield' : '');
      var bStyle = '--rd-d:' + diam + 'px;background:' + (item.stripe ? '#fffdf8' : 'radial-gradient(circle at 32% 30%, rgba(255,255,255,0.45) 0%, transparent 45%),' + esc(bc));
      var bInner = '';
      if (typeof item.fruitType === 'number' && window.FruitArt) {
        bStyle = '--rd-d:' + diam + 'px;border:0;' + window.FruitArt.css(item.fruitType);
      } else if (item.stripe) {
        bInner = '<span class="rd-ball-band" style="background:' + esc(bc) + '"></span>'
          + (text ? '<span class="rd-ball-badge">' + esc(text) + '</span>' : '');
      } else if (item.mallet || item.puck) {
        // the game's own mallet and puck: flat colour, darker inner ring, hub
        bCls += item.mallet ? ' rd-ball-mallet' : ' rd-ball-puck';
        bStyle = '--rd-d:' + diam + 'px;background:' + esc(bc) + (item.mallet ? ';--rd-ring:' + esc(item.ring || 'rgba(0,0,0,.35)') : '');
      } else if (text) {
        bInner = '<span class="rd-ball-badge">' + esc(text) + '</span>';
      }
      el.innerHTML = '<div class="' + bCls + '" style="' + bStyle + '">' + bInner + '</div>';
    } else if (k === 'prompt') {
      var prTitle = getItemTitle(item, lang);
      var prTone = item.tone ? ' rd-tone-' + esc(item.tone) : '';
      var prCls = 'rd-prompt' + (item.wide ? ' is-wide' : '');
      el.innerHTML = '<div class="' + prCls + '">'
        + (prTitle ? '<div class="rd-prompt-head' + prTone + '">' + esc(prTitle) + '</div>' : '')
        + '<div class="rd-prompt-body">' + esc(text) + '</div>'
        + '</div>';
    } else if (k === 'snake') {
      var sCls = 'rd-snake rd-snake-' + (item.dead ? 'dead' : esc(item.color || 'blue'));
      var eyeHtml = '';
      if (item.head) {
        var dir = item.dir || 'right';
        var e1 = dir === 'right' ? 'top:3px;right:3px;' : (dir === 'left' ? 'top:3px;left:3px;' : (dir === 'up' ? 'top:3px;left:3px;' : 'bottom:3px;left:3px;'));
        var e2 = dir === 'right' ? 'bottom:3px;right:3px;' : (dir === 'left' ? 'bottom:3px;left:3px;' : (dir === 'up' ? 'top:3px;right:3px;' : 'bottom:3px;right:3px;'));
        eyeHtml = '<span class="rd-snake-eye" style="' + e1 + '"></span><span class="rd-snake-eye" style="' + e2 + '"></span>';
      }
      el.innerHTML = '<div class="' + sCls + '">' + eyeHtml + '</div>';
    } else if (k === 'st') {
      var stIcon = ST_ICONS[item.pat] || ST_ICONS.leaf;
      el.innerHTML = '<div class="rd-st' + (item.covered ? ' is-covered' : '') + '">' + stIcon + '</div>';
    } else if (k === 'sketch') {
      var skSvg = SKETCH_SVGS[item.shape] || SKETCH_SVGS.cat;
      el.innerHTML = '<div class="rd-sketch">' + skSvg + '</div>';
    } else if (k === 'soup') {
      el.innerHTML = '<div class="rd-soup"><svg width="38" height="30" viewBox="0 0 40 32" fill="none" aria-hidden="true">'
        + '<path d="M13 6c0-2 2-3 2-4M20 5c0-2 2-3 2-4M27 6c0-2 2-3 2-4" stroke="#fffdf8" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>'
        + '<ellipse cx="20" cy="14" rx="14" ry="4" fill="#d97706" stroke="#fffdf8" stroke-width="1.5"/>'
        + '<path d="M6 14c0 9 6 14 14 14s14-5 14-14" fill="#fffdf8" stroke="#cbd5e1" stroke-width="1.4"/>'
        + '<rect x="13" y="28" width="14" height="2.5" rx="1" fill="#cbd5e1"/>'
        + '</svg></div>';
    } else if (k === 'label') {
      var toneCls = item.tone ? ' rd-tone-' + esc(item.tone) : '';
      el.innerHTML = '<div class="rd-label' + toneCls + '">' + esc(text) + '</div>';
    } else if (k === 'line') {
      var x1 = item.x1 != null ? item.x1 : item.x;
      var y1 = item.y1 != null ? item.y1 : item.y;
      var x2 = item.x2 != null ? item.x2 : item.x;
      var y2 = item.y2 != null ? item.y2 : item.y;
      var lc = item.color || '#c93b2b';
      var dashAttr = item.dashed ? ' stroke-dasharray="3 2.5"' : '';
      el.innerHTML = '<svg class="rd-line-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
        + '<line x1="' + esc(x1) + '" y1="' + esc(y1) + '" x2="' + esc(x2) + '" y2="' + esc(y2) + '" stroke="' + esc(lc) + '" stroke-width="2.2" stroke-linecap="round"' + dashAttr + '/>'
        + '</svg>';
    }
  }

  function makePlayIcon(playing) {
    if (playing) {
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
    }
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>';
  }

  function mount(container, demo, opts) {
    if (!container || !demo || !demo.steps || !demo.steps.length) {
      return { go: function() {}, play: function() {}, pause: function() {}, destroy: function() {} };
    }
    ensureStyles();
    opts = opts || {};
    var lang = opts.lang || (window.__ACTIVE_LANG === 'en' ? 'en' : 'zh');
    var steps = demo.steps;

    function captionText(step) {
      return (lang === 'en' ? window._pick(step.zh, step.en) : window._pick(step.zh || step.en)) || '';
    }

    container.innerHTML = '';

    var root = document.createElement('div');
    root.className = 'rd-card';

    var stage = document.createElement('div');
    var bgClass = demo.bg === 'beige'
      ? 'rd-stage-beige'
      : (demo.bg === 'green'
        ? 'rd-stage-green'
        : (demo.scene === 'grid' ? 'rd-stage-wood' : 'rd-stage-felt'));
    stage.className = 'rd-stage ' + bgClass;
    stage.setAttribute('aria-hidden', 'true');

    if (demo.scene === 'grid') {
      stage.appendChild(buildGridBg(demo));
    }

    var itemsLayer = document.createElement('div');
    itemsLayer.className = 'rd-items';
    stage.appendChild(itemsLayer);

    var caption = document.createElement('div');
    caption.className = 'rd-caption';
    caption.setAttribute('aria-live', 'polite');
    // Hidden copies of every step text share the caption's grid cell, so the longest one
    // sets the height and the buttons below never move between steps.
    var captionBox = document.createElement('div');
    captionBox.className = 'rd-caption-box';
    steps.forEach(function(step) {
      var ghost = document.createElement('div');
      ghost.className = 'rd-caption-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.textContent = captionText(step);
      captionBox.appendChild(ghost);
    });
    captionBox.appendChild(caption);

    var controls = document.createElement('div');
    controls.className = 'rd-controls';

    var prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'rd-btn rd-btn-prev';
    prevBtn.textContent = tr('rd_prev', lang === 'en' ? 'Prev' : '上一步');

    var dotsWrap = document.createElement('div');
    dotsWrap.className = 'rd-dots';
    var dotBtns = [];
    for (var d = 0; d < steps.length; d++) {
      (function(idx) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'rd-dot';
        dot.setAttribute('data-rd-step', String(idx));
        dot.setAttribute('aria-label', trf('rd_step_of', lang === 'en' ? 'Step %s of %s' : '第 %s 步，共 %s 步', idx + 1, steps.length));
        dot.innerHTML = '<span class="rd-dot-core"></span>';
        dot.addEventListener('click', function() {
          if (destroyed) return;
          pause();
          renderStep(idx);
        });
        dotsWrap.appendChild(dot);
        dotBtns.push(dot);
      })(d);
    }

    var playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'rd-btn rd-btn-play';

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'rd-btn rd-btn-next';

    controls.appendChild(prevBtn);
    controls.appendChild(dotsWrap);
    controls.appendChild(playBtn);
    controls.appendChild(nextBtn);

    root.appendChild(stage);
    root.appendChild(captionBox);
    root.appendChild(controls);
    container.appendChild(root);

    var curIdx = 0;
    var playing = false;
    var destroyed = false;
    var playTimer = null;
    var activeItems = Object.create(null);
    var exitingEntries = [];

    function clearPlayTimer() {
      if (playTimer !== null) {
        clearTimeout(playTimer);
        playTimer = null;
      }
    }

    function flushExiting() {
      for (var i = 0; i < exitingEntries.length; i++) {
        var entry = exitingEntries[i];
        if (entry.timer !== null) clearTimeout(entry.timer);
        if (entry.anim && typeof entry.anim.cancel === 'function') {
          try { entry.anim.cancel(); } catch (e) {}
        }
        if (entry.el && entry.el.parentNode) {
          entry.el.parentNode.removeChild(entry.el);
        }
      }
      exitingEntries = [];
    }

    function updatePlayBtn() {
      playBtn.innerHTML = makePlayIcon(playing);
      playBtn.setAttribute('aria-label', playing
        ? tr('rd_pause', lang === 'en' ? 'Pause demo' : '暂停演示')
        : tr('rd_play', lang === 'en' ? 'Play demo' : '播放演示'));
      playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    }

    function updateControls() {
      prevBtn.disabled = curIdx <= 0;
      var isLast = curIdx >= steps.length - 1;
      nextBtn.textContent = isLast
        ? tr('rd_replay', lang === 'en' ? 'Replay' : '重播')
        : tr('rd_next', lang === 'en' ? 'Next' : '下一步');
      for (var i = 0; i < dotBtns.length; i++) {
        var active = i === curIdx;
        dotBtns[i].classList.toggle('is-active', active);
        if (active) dotBtns[i].setAttribute('aria-current', 'step');
        else dotBtns[i].removeAttribute('aria-current');
      }
      updatePlayBtn();
    }

    function renderStep(idx) {
      if (destroyed) return;
      curIdx = Math.max(0, Math.min(steps.length - 1, idx));
      var step = steps[curIdx];
      var list = step.items || [];
      var reduced = isReducedMotion();

      flushExiting();

      var nextIds = Object.create(null);
      for (var i = 0; i < list.length; i++) {
        nextIds[list[i].id] = list[i];
      }

      // Remove items no longer present
      var existingKeys = Object.keys(activeItems);
      for (var r = 0; r < existingKeys.length; r++) {
        var oldId = existingKeys[r];
        if (!nextIds[oldId]) {
          var oldRec = activeItems[oldId];
          delete activeItems[oldId];
          if (oldRec.flipTimer !== null && oldRec.flipTimer !== undefined) {
            clearTimeout(oldRec.flipTimer);
            oldRec.flipTimer = null;
          }
          if (oldRec.anim && typeof oldRec.anim.cancel === 'function') {
            try { oldRec.anim.cancel(); } catch (e) {}
          }
          if (!reduced && typeof oldRec.el.animate === 'function') {
            (function(el) {
              el.classList.add('is-exiting');
              var exitAnim = el.animate(
                [{ opacity: 1 }, { opacity: 0 }],
                { duration: 160, easing: EASE, fill: 'forwards' }
              );
              var entry = { el: el, anim: exitAnim, timer: null };
              entry.timer = setTimeout(function() {
                if (el.parentNode) el.parentNode.removeChild(el);
                var idxPos = exitingEntries.indexOf(entry);
                if (idxPos !== -1) exitingEntries.splice(idxPos, 1);
              }, 160);
              exitingEntries.push(entry);
            })(oldRec.el);
          } else if (oldRec.el.parentNode) {
            oldRec.el.parentNode.removeChild(oldRec.el);
          }
        }
      }

      var stageRect = (!reduced && typeof stage.getBoundingClientRect === 'function')
        ? stage.getBoundingClientRect()
        : { width: 0, height: 0 };
      var newIdx = 0;

      for (var j = 0; j < list.length; j++) {
        var item = list[j];
        var rec = activeItems[item.id];
        if (rec && rec.k === item.k) {
          var el = rec.el;
          var oldX = rec.x;
          var oldY = rec.y;
          var isStoneFlip = item.k === 'stone' && rec.color && rec.color !== item.color;
          if (rec.flipTimer !== null && rec.flipTimer !== undefined) {
            clearTimeout(rec.flipTimer);
            rec.flipTimer = null;
          }
          if (rec.anim && typeof rec.anim.cancel === 'function') {
            try { rec.anim.cancel(); } catch (e) {}
            rec.anim = null;
          }
          if (isStoneFlip && !reduced && typeof el.animate === 'function') {
            renderItemInner(el, { k: 'stone', color: rec.color }, lang);
            el.style.left = item.x + '%';
            el.style.top = item.y + '%';
            rec.anim = el.animate([
              { transform: 'translate(-50%, -50%) scaleX(1)' },
              { transform: 'translate(-50%, -50%) scaleX(0)', offset: 0.5 },
              { transform: 'translate(-50%, -50%) scaleX(1)' }
            ], { duration: 280, easing: 'ease-in-out' });
            (function(record, nextItem) {
              record.flipTimer = setTimeout(function() {
                record.flipTimer = null;
                if (destroyed) return;
                renderItemInner(record.el, nextItem, lang);
              }, 140);
            })(rec, item);
          } else {
            var itemText = getItemText(item, lang);
            var numChanged = (item.k === 'num' && (rec.text !== itemText || rec.theme !== item.theme))
              || (item.k === 'ball' && Number(item.d) > Number(rec.d || 0));
            renderItemInner(el, item, lang);
            if (item.k !== 'line') {
              el.style.left = item.x + '%';
              el.style.top = item.y + '%';
            }
            if (!reduced && item.k !== 'line' && typeof el.animate === 'function') {
              var moved = oldX !== item.x || oldY !== item.y;
              var dx = (moved && stageRect.width) ? ((oldX - item.x) / 100) * stageRect.width : 0;
              var dy = (moved && stageRect.height) ? ((oldY - item.y) / 100) * stageRect.height : 0;
              if (dx || dy) {
                var moveFrames = numChanged
                  ? [
                      { transform: 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px)) scale(1)' },
                      { transform: 'translate(-50%, -50%) scale(1.18)', offset: 0.68 },
                      { transform: 'translate(-50%, -50%) scale(1)' }
                    ]
                  : [
                      { transform: 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))' },
                      { transform: 'translate(-50%, -50%)' }
                    ];
                rec.anim = el.animate(moveFrames, { duration: 320, easing: EASE });
              } else if (numChanged) {
                rec.anim = el.animate([
                  { transform: 'translate(-50%, -50%) scale(1)' },
                  { transform: 'translate(-50%, -50%) scale(1.18)', offset: 0.45 },
                  { transform: 'translate(-50%, -50%) scale(1)' }
                ], { duration: 280, easing: EASE });
              }
            }
          }
          rec.x = item.x;
          rec.y = item.y;
          rec.color = item.color;
          rec.text = getItemText(item, lang);
          rec.theme = item.theme;
          rec.d = item.d;
        } else {
          if (rec && rec.el && rec.el.parentNode) {
            if (rec.flipTimer !== null && rec.flipTimer !== undefined) {
              clearTimeout(rec.flipTimer);
              rec.flipTimer = null;
            }
            if (rec.anim && typeof rec.anim.cancel === 'function') {
              try { rec.anim.cancel(); } catch (e) {}
            }
            rec.el.parentNode.removeChild(rec.el);
          }
          var newEl = document.createElement('div');
          newEl.className = 'rd-item rd-k-' + item.k;
          newEl.setAttribute('data-rd-id', String(item.id));
          if (item.k !== 'line') {
            newEl.style.left = item.x + '%';
            newEl.style.top = item.y + '%';
          }
          renderItemInner(newEl, item, lang);
          itemsLayer.appendChild(newEl);

          var enterAnim = null;
          if (!reduced && typeof newEl.animate === 'function') {
            var frames = item.k === 'line'
              ? [{ opacity: 0 }, { opacity: 1 }]
              : [
                  { opacity: 0, transform: 'translate(-50%, -50%) scale(0.92)' },
                  { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' }
                ];
            enterAnim = newEl.animate(frames, {
              duration: 220,
              delay: newIdx * 40,
              easing: EASE,
              fill: 'backwards'
            });
          }
          newIdx += 1;
          activeItems[item.id] = { el: newEl, x: item.x, y: item.y, k: item.k, color: item.color, text: getItemText(item, lang), theme: item.theme, d: item.d, anim: enterAnim, flipTimer: null };
        }
      }

      caption.textContent = captionText(step);
      updateControls();
    }

    function scheduleNext() {
      clearPlayTimer();
      if (destroyed || !playing || isReducedMotion() || curIdx >= steps.length - 1) {
        if (curIdx >= steps.length - 1) {
          playing = false;
          updatePlayBtn();
        }
        return;
      }
      playTimer = setTimeout(function() {
        playTimer = null;
        if (destroyed || !playing) return;
        if (container.isConnected === false) {
          destroy();
          return;
        }
        if (curIdx < steps.length - 1) {
          renderStep(curIdx + 1);
          if (curIdx >= steps.length - 1) {
            playing = false;
            updatePlayBtn();
          } else {
            scheduleNext();
          }
        } else {
          playing = false;
          updatePlayBtn();
        }
      }, STEP_MS);
    }

    function play() {
      if (destroyed || steps.length <= 1 || isReducedMotion()) {
        playing = false;
        updatePlayBtn();
        return;
      }
      if (curIdx >= steps.length - 1) {
        renderStep(0);
      }
      playing = true;
      updatePlayBtn();
      scheduleNext();
    }

    function pause() {
      playing = false;
      clearPlayTimer();
      updatePlayBtn();
    }

    function go(i) {
      if (destroyed) return;
      renderStep(Number(i) || 0);
      if (playing) {
        if (curIdx >= steps.length - 1) {
          pause();
        } else {
          scheduleNext();
        }
      }
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      playing = false;
      clearPlayTimer();
      flushExiting();
      var keys = Object.keys(activeItems);
      for (var i = 0; i < keys.length; i++) {
        var r = activeItems[keys[i]];
        if (r && r.flipTimer !== null && r.flipTimer !== undefined) {
          clearTimeout(r.flipTimer);
          r.flipTimer = null;
        }
        if (r && r.anim && typeof r.anim.cancel === 'function') {
          try { r.anim.cancel(); } catch (e) {}
        }
      }
      activeItems = Object.create(null);
      container.innerHTML = '';
    }

    prevBtn.addEventListener('click', function() {
      if (destroyed || curIdx <= 0) return;
      pause();
      renderStep(curIdx - 1);
    });

    nextBtn.addEventListener('click', function() {
      if (destroyed) return;
      if (curIdx >= steps.length - 1) {
        renderStep(0);
        if (!isReducedMotion() && steps.length > 1) {
          play();
        } else {
          pause();
        }
        return;
      }
      pause();
      renderStep(curIdx + 1);
    });

    playBtn.addEventListener('click', function() {
      if (destroyed) return;
      if (playing) pause();
      else play();
    });

    renderStep(0);
    if (!isReducedMotion() && steps.length > 1) {
      play();
    } else {
      updatePlayBtn();
    }

    return {
      go: go,
      play: play,
      pause: pause,
      destroy: destroy
    };
  }

  window.RuleDemo = { mount: mount };
})();
