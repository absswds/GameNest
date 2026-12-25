(function () {
  const FALLBACK_AVATARS = ['😊', '🦊', '🐼', '🐯', '🐸', '🐵', '🦄', '🐙'];

  const COLOUR_META = {
    red: { hex: '#ef4444', sym: '●', zh: '红', en: 'Red' },
    blue: { hex: '#3b82f6', sym: '◆', zh: '蓝', en: 'Blue' },
    green: { hex: '#22c55e', sym: '▲', zh: '绿', en: 'Green' },
    yellow: { hex: '#eab308', sym: '★', zh: '黄', en: 'Yellow' },
    purple: { hex: '#a855f7', sym: '■', zh: '紫', en: 'Purple' },
    orange: { hex: '#f97316', sym: '⬢', zh: '橙', en: 'Orange' },
  };

  const SHAPE_NAMES = {
    circle: { zh: '圆形', en: 'circles' },
    triangle: { zh: '三角形', en: 'triangles' },
    square: { zh: '正方形', en: 'squares' },
    star: { zh: '星星', en: 'stars' },
    diamond: { zh: '菱形', en: 'diamonds' },
  };

  const RPS_META = {
    rock: { zh: '石头', en: 'Rock' },
    scissors: { zh: '剪刀', en: 'Scissors' },
    paper: { zh: '布', en: 'Paper' },
  };

  const DIR_ARROW_SVG = {
    up: '<svg class="rp-arrow-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 8L10 22h9v18h10V22h9z" fill="currentColor"/></svg>',
    down: '<svg class="rp-arrow-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 40L38 26h-9V8H19v18h-9z" fill="currentColor"/></svg>',
    left: '<svg class="rp-arrow-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="M8 24l14-14v9h18v10H22v9z" fill="currentColor"/></svg>',
    right: '<svg class="rp-arrow-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="M40 24L26 38v-9H8V19h18v-9z" fill="currentColor"/></svg>',
  };

  const gi = (name) => (window.GameIcons ? window.GameIcons.svg(name) : '');

  const CHALLENGE_META = {
    tapfrenzy: { icon: 'tap', zh: '狂点', en: 'Tap Frenzy', descZh: '5秒内疯狂点击按钮！', descEn: 'Tap the big button as fast as you can in 5s!' },
    gogreen: { icon: 'light', zh: '变绿就点', en: 'Go Green', descZh: '变绿立刻点击，千万别抢跑！', descEn: 'Wait for green, then tap fast! Early tap fails.' },
    colourmemory: { icon: 'palette', zh: '记颜色', en: 'Colour Memory', descZh: '记住2秒颜色顺序，然后按序点击！', descEn: 'Memorize the 2s colour sequence, then tap in order!' },
    oddout: { icon: 'search', zh: '找不同', en: 'Odd One Out', descZh: '找出唯一细节不同的图案！', descEn: 'Find the one tile with a tiny difference!' },
    quickcount: { icon: 'count', zh: '数一数', en: 'Quick Count', descZh: '闪现后选出目标图形的数量！', descEn: 'Count the target shapes before they vanish!' },
    mentalmaths: { icon: 'calc', zh: '心算', en: 'Mental Maths', descZh: '快速心算并选出正确答案！', descEn: 'Solve the calculation and tap the right option!' },
    numberorder: { icon: 'order', zh: '按顺序', en: 'Number Order', descZh: '按从小到大的顺序依次点击全部数字！', descEn: 'Tap all 9 numbers from smallest to largest!' },
    arrow: { icon: 'arrow', zh: '箭头方向', en: 'Arrow', descZh: '蓝色点同向，红色点反方向！', descEn: 'Blue = same direction, Red = opposite direction!' },
    stroop: { icon: 'eye', zh: '看颜色别看字', en: 'Colour Trap', descZh: '按提示选字的颜色或字的意思！', descEn: 'Follow the prompt: pick ink colour or word meaning!' },
    stopwatch: { icon: 'clock', zh: '掐秒表', en: 'Blind Stopwatch', descZh: '秒表1秒后隐藏，默数到目标时间点击！', descEn: 'Clock hides after 1s — tap right on the target time!' },
    biggest: { icon: 'scales', zh: '谁最大', en: 'Pick the Biggest', descZh: '别被字号骗了，选出数值最大的！', descEn: 'Ignore the font size and tap the largest value!' },
    whack: { icon: 'target', zh: '打地鼠', en: 'Whack-a-Mole', descZh: '点击地鼠 +1 分，别点炸弹（-2）！', descEn: 'Tap moles (+1), avoid bombs (-2)!' },
    twins: { icon: 'cherry', zh: '找双胞胎', en: 'Find the Twins', descZh: '找出唯一一对相同的图案并依次点击！', descEn: 'Find and tap the only matching pair of icons!' },
    missing: { icon: 'eyeoff', zh: '少了谁', en: 'What Vanished', descZh: '记住出现的图案，选出消失的那一个！', descEn: 'Memorize the set, then pick the one that vanished!' },
    rps: { icon: 'sword', zh: '猜拳反着来', en: 'Reverse RPS', descZh: '看清要求（赢 / 输 / 平手）再出拳！', descEn: 'Check the order (Win, Lose, or Draw) and pick!' },
    moredots: { icon: 'dice', zh: '哪边多', en: 'More Dots', descZh: '比较左右两边圆点数量，点较多的一边！', descEn: 'Tap the side that has more dots!' },
  };

  function oddTileSvg(motif, params) {
    const p = params || {};
    let body = '';
    if (motif === 'bee') {
      const wDeg = p.wingDeg || -16;
      const stripes = p.stripes === 3
        ? '<line x1="17" y1="20.5" x2="17" y2="35.5" stroke="#3a2d1c" stroke-width="2.6" stroke-linecap="round"/><line x1="23" y1="19" x2="23" y2="37" stroke="#3a2d1c" stroke-width="2.6" stroke-linecap="round"/><line x1="29" y1="20" x2="29" y2="36" stroke="#3a2d1c" stroke-width="2.6" stroke-linecap="round"/>'
        : '<line x1="20" y1="19.5" x2="20" y2="36.5" stroke="#3a2d1c" stroke-width="2.8" stroke-linecap="round"/><line x1="27.5" y1="19.5" x2="27.5" y2="36.5" stroke="#3a2d1c" stroke-width="2.8" stroke-linecap="round"/>';
      body = `
        <g transform="rotate(${wDeg} 19 19)"><ellipse cx="18" cy="14" rx="6" ry="8.5" fill="#dff3fd" stroke="#486880" stroke-width="2"/></g>
        <g transform="rotate(${-wDeg} 29 19)"><ellipse cx="30" cy="14" rx="6" ry="8.5" fill="#dff3fd" stroke="#486880" stroke-width="2"/></g>
        <path d="M37 28 L43 28" stroke="#3a2d1c" stroke-width="2" stroke-linecap="round"/>
        <ellipse cx="23.5" cy="28" rx="14" ry="10" fill="#ffcb36" stroke="#4f2c12" stroke-width="2"/>
        ${stripes}
        <circle cx="13.5" cy="26" r="2" fill="#1f2633"/>
      `;
    } else if (motif === 'ladybird') {
      const pairCount = Math.max(1, Math.min(4, Math.floor((p.spots || 4) / 2)));
      const spotCoords = [
        [17, 22, 31, 22],
        [16.5, 31, 31.5, 31],
        [20, 36.5, 28, 36.5],
        [20, 17.5, 28, 17.5],
      ];
      let spotsHtml = '';
      for (let i = 0; i < pairCount; i++) {
        const s = spotCoords[i];
        spotsHtml += `<circle cx="${s[0]}" cy="${s[1]}" r="2.2" fill="#1f2633"/><circle cx="${s[2]}" cy="${s[3]}" r="2.2" fill="#1f2633"/>`;
      }
      const splitDeg = p.splitDeg || 0;
      const splitHtml = splitDeg > 0
        ? `<polygon points="24,25 ${24 - splitDeg * 0.35},41 ${24 + splitDeg * 0.35},41" fill="#1f2633"/><line x1="24" y1="14" x2="24" y2="26" stroke="#1f2633" stroke-width="2" stroke-linecap="round"/>`
        : '<line x1="24" y1="14" x2="24" y2="41" stroke="#1f2633" stroke-width="2" stroke-linecap="round"/>';
      body = `
        <path d="M19 9 L15 4 M29 9 L33 4" stroke="#1f2633" stroke-width="2" stroke-linecap="round"/>
        <circle cx="24" cy="12" r="5.5" fill="#3d4759" stroke="#1f2633" stroke-width="2"/>
        <circle cx="24" cy="27.5" r="14" fill="#ef4444" stroke="#7f1d1d" stroke-width="2"/>
        ${splitHtml}
        ${spotsHtml}
      `;
    } else if (motif === 'cat') {
      const wCount = p.whiskers || 2;
      const dir = p.eyeDir || 0;
      const whiskerYs = wCount === 1 ? [29] : (wCount === 2 ? [27, 31.5] : [25, 29, 33]);
      const whiskersHtml = whiskerYs.map((y) =>
        `<line x1="4" y1="${y}" x2="12" y2="${y + 0.5}" stroke="#7d4f22" stroke-width="2" stroke-linecap="round"/>` +
        `<line x1="44" y1="${y}" x2="36" y2="${y + 0.5}" stroke="#7d4f22" stroke-width="2" stroke-linecap="round"/>`
      ).join('');
      body = `
        <polygon points="11,22 12,7 22,15" fill="#f3bd55" stroke="#7d4f22" stroke-width="2" stroke-linejoin="round"/>
        <polygon points="37,22 36,7 26,15" fill="#f3bd55" stroke="#7d4f22" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="24" cy="27" r="13.5" fill="#f3bd55" stroke="#7d4f22" stroke-width="2"/>
        <circle cx="18" cy="25" r="3.4" fill="#fffdf7" stroke="#7d4f22" stroke-width="1.4"/>
        <circle cx="30" cy="25" r="3.4" fill="#fffdf7" stroke="#7d4f22" stroke-width="1.4"/>
        <circle cx="${18 + dir}" cy="25" r="1.7" fill="#1f2633"/>
        <circle cx="${30 + dir}" cy="25" r="1.7" fill="#1f2633"/>
        <polygon points="22.5,30 25.5,30 24,32.2" fill="#e5484d"/>
        <path d="M20 34 Q22 36.5 24 34 Q26 36.5 28 34" fill="none" stroke="#7d4f22" stroke-width="2" stroke-linecap="round"/>
        ${whiskersHtml}
      `;
    } else if (motif === 'clock') {
      const hDeg = p.hourDeg || 0;
      const mDeg = p.minDeg || 90;
      body = `
        <circle cx="24" cy="24" r="17" fill="#fffdf7" stroke="#3d4759" stroke-width="2"/>
        <line x1="24" y1="9" x2="24" y2="12" stroke="#3d4759" stroke-width="2" stroke-linecap="round"/>
        <line x1="24" y1="36" x2="24" y2="39" stroke="#3d4759" stroke-width="2" stroke-linecap="round"/>
        <line x1="9" y1="24" x2="12" y2="24" stroke="#3d4759" stroke-width="2" stroke-linecap="round"/>
        <line x1="36" y1="24" x2="39" y2="24" stroke="#3d4759" stroke-width="2" stroke-linecap="round"/>
        <g transform="rotate(${hDeg} 24 24)"><line x1="24" y1="24" x2="24" y2="15.5" stroke="#1f2633" stroke-width="2.8" stroke-linecap="round"/></g>
        <g transform="rotate(${mDeg} 24 24)"><line x1="24" y1="24" x2="24" y2="11.5" stroke="#e5484d" stroke-width="2.2" stroke-linecap="round"/></g>
        <circle cx="24" cy="24" r="2.2" fill="#1f2633"/>
      `;
    } else if (motif === 'leaf') {
      const flip = p.flip === -1 ? 'transform="translate(48 0) scale(-1 1)"' : '';
      const vCount = p.veins || 2;
      const veinsList = [
        'M21 29 L18 22 M21 29 L28 30',
        'M26 23 L23 16 M26 23 L33 24',
        'M31 17 L28 11 M31 17 L36 18',
        'M18 32 L15 27 M18 32 L24 33',
      ];
      let veinsHtml = '';
      for (let i = 0; i < Math.min(vCount, veinsList.length); i++) {
        veinsHtml += `<path d="${veinsList[i]}" fill="none" stroke="#c3ebb7" stroke-width="2" stroke-linecap="round"/>`;
      }
      body = `
        <g ${flip}>
          <path d="M9 41 Q14 36 18 32" fill="none" stroke="#2f7431" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M17 34 C10 21 19 7 39 8 C40 28 29 38 17 34 Z" fill="#5aae4a" stroke="#2f7431" stroke-width="2" stroke-linejoin="round"/>
          <path d="M17 34 Q27 21 37 10" fill="none" stroke="#c3ebb7" stroke-width="2" stroke-linecap="round"/>
          ${veinsHtml}
        </g>
      `;
    } else if (motif === 'dice') {
      const pips = p.pips || 2;
      const diag = p.diag === -1 ? -1 : 1;
      const coords = [];
      if (pips === 2 || pips === 3) {
        if (diag === 1) coords.push([15, 15], [33, 33]);
        else coords.push([33, 15], [15, 33]);
        if (pips === 3) coords.push([24, 24]);
      } else {
        coords.push([15, 15], [33, 15], [15, 33], [33, 33]);
      }
      const pipsHtml = coords.map((c) => `<circle cx="${c[0]}" cy="${c[1]}" r="3.4" fill="#1f2633"/>`).join('');
      body = `
        <rect x="7" y="7" width="34" height="34" rx="7" fill="#fffdf7" stroke="#3d4759" stroke-width="2"/>
        ${pipsHtml}
      `;
    } else if (motif === 'smiley') {
      const leftEye = p.wink === 'left'
        ? '<path d="M14 20 Q17.5 16 21 20" fill="none" stroke="#1f2633" stroke-width="2.2" stroke-linecap="round"/>'
        : '<circle cx="17.5" cy="19.5" r="2.4" fill="#1f2633"/>';
      const rightEye = p.wink === 'right'
        ? '<path d="M27 20 Q30.5 16 34 20" fill="none" stroke="#1f2633" stroke-width="2.2" stroke-linecap="round"/>'
        : '<circle cx="30.5" cy="19.5" r="2.4" fill="#1f2633"/>';
      let mouth = '<path d="M14.5 27 Q24 37.5 33.5 27" fill="none" stroke="#1f2633" stroke-width="2.4" stroke-linecap="round"/>';
      if (p.smile === 'slight') {
        mouth = '<path d="M15 29.5 Q24 33 33 29.5" fill="none" stroke="#1f2633" stroke-width="2.4" stroke-linecap="round"/>';
      } else if (p.smile === 'flat') {
        mouth = '<line x1="15" y1="30.5" x2="33" y2="30.5" stroke="#1f2633" stroke-width="2.4" stroke-linecap="round"/>';
      }
      body = `
        <circle cx="24" cy="24" r="17" fill="#ffd84f" stroke="#98690e" stroke-width="2"/>
        ${leftEye}${rightEye}${mouth}
      `;
    } else if (motif === 'gear') {
      const teeth = p.teeth || 6;
      let teethHtml = '';
      for (let i = 0; i < teeth; i++) {
        const deg = (i * 360) / teeth;
        teethHtml += `<rect x="21" y="5" width="6" height="8" rx="1.5" fill="#9aa5b3" stroke="#3d4759" stroke-width="2" transform="rotate(${deg} 24 24)"/>`;
      }
      let holeHtml = '<circle cx="24" cy="24" r="5.5" fill="#fffdf7" stroke="#3d4759" stroke-width="2"/>';
      if (p.hole === 'square') {
        holeHtml = '<rect x="19" y="19" width="10" height="10" rx="1.5" fill="#fffdf7" stroke="#3d4759" stroke-width="2"/>';
      } else if (p.hole === 'hex') {
        holeHtml = '<polygon points="24,18 29.2,21 29.2,27 24,30 18.8,27 18.8,21" fill="#fffdf7" stroke="#3d4759" stroke-width="2" stroke-linejoin="round"/>';
      }
      body = `
        ${teethHtml}
        <circle cx="24" cy="24" r="13" fill="#9aa5b3" stroke="#3d4759" stroke-width="2"/>
        ${holeHtml}
      `;
    } else if (motif === 'key') {
      let bowHtml = '<circle cx="14" cy="22" r="8" fill="#fbbf24" stroke="#85590a" stroke-width="2"/><circle cx="14" cy="22" r="2.8" fill="#fffdf7" stroke="#85590a" stroke-width="1.8"/>';
      if (p.bow === 'square') {
        bowHtml = '<rect x="6" y="14" width="16" height="16" rx="3" fill="#fbbf24" stroke="#85590a" stroke-width="2"/><rect x="11" y="19" width="6" height="6" rx="1" fill="#fffdf7" stroke="#85590a" stroke-width="1.8"/>';
      } else if (p.bow === 'hex') {
        bowHtml = '<polygon points="14,13.5 21.5,17.8 21.5,26.2 14,30.5 6.5,26.2 6.5,17.8" fill="#fbbf24" stroke="#85590a" stroke-width="2" stroke-linejoin="round"/><circle cx="14" cy="22" r="2.8" fill="#fffdf7" stroke="#85590a" stroke-width="1.8"/>';
      }
      const bits = p.bits || 2;
      const bitXs = bits === 1 ? [37] : (bits === 2 ? [31, 37] : [26, 32, 38]);
      const bitsHtml = bitXs.map((bx) =>
        `<rect x="${bx}" y="24" width="3.5" height="8" rx="1.2" fill="#fbbf24" stroke="#85590a" stroke-width="2"/>`
      ).join('');
      body = `
        ${bitsHtml}
        <rect x="20" y="19.5" width="22" height="5" rx="2" fill="#fbbf24" stroke="#85590a" stroke-width="2"/>
        ${bowHtml}
      `;
    } else {
      // fish (facing left)
      let topFin = '<path d="M18 16 Q24 6 31 16 Z" fill="#60a5fa" stroke="#1f4f90" stroke-width="2" stroke-linejoin="round"/>';
      if (p.topFin === 'small') {
        topFin = '<path d="M21 16 Q25 10.5 29 16 Z" fill="#60a5fa" stroke="#1f4f90" stroke-width="2" stroke-linejoin="round"/>';
      } else if (p.topFin === 'none') {
        topFin = '';
      }
      const stripeCount = p.stripes || 0;
      const stripeXs = [21, 25.5, 30];
      let stripesHtml = '';
      for (let i = 0; i < Math.min(stripeCount, stripeXs.length); i++) {
        stripesHtml += `<path d="M${stripeXs[i]} 17 Q${stripeXs[i] + 2} 24 ${stripeXs[i]} 31" fill="none" stroke="#1f4f90" stroke-width="2" stroke-linecap="round"/>`;
      }
      body = `
        ${topFin}
        <polygon points="33,24 43,15 43,33" fill="#3b82f6" stroke="#1f4f90" stroke-width="2" stroke-linejoin="round"/>
        <ellipse cx="21" cy="24" rx="13.5" ry="9" fill="#60a5fa" stroke="#1f4f90" stroke-width="2"/>
        ${stripesHtml}
        <circle cx="13" cy="22" r="2.6" fill="#fffdf7"/>
        <circle cx="12.5" cy="22" r="1.4" fill="#1f2633"/>
      `;
    }
    return `<svg class="rp-odd-svg" viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
  }

  function renderRpsHandSvg(move) {
    if (move === 'rock') {
      return '<svg class="rp-rps-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="M12 22 C12 14 16 12 24 12 C32 12 37 15 37 23 L37 31 C37 37 32 41 24 41 C16 41 12 36 12 30 Z" fill="#ffdcae" stroke="#9c6631" stroke-width="2.2" stroke-linejoin="round"/><path d="M16 14 V22 M22 12.5 V22 M28 13 V22 M33 15 V22 M13 24 C17 21 24 22 28 25" fill="none" stroke="#9c6631" stroke-width="2" stroke-linecap="round"/></svg>';
    }
    if (move === 'scissors') {
      return '<svg class="rp-rps-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="M18 24 L13 8 C12.2 5 16.8 4 18 7 L23 22 L29 7 C30.2 4 34.8 5 34 8 L29 24 L34 25 C37 26 38 30 36 34 L34 39 C32 42 29 43 24 43 C18 43 14 39 14 33 L14 27 C14 24.5 16 23.5 18 24 Z" fill="#ffdcae" stroke="#9c6631" stroke-width="2.2" stroke-linejoin="round"/><path d="M23 26 C26 26 28 28 28 31 M29 26 C31 27 32 29 31 32" fill="none" stroke="#9c6631" stroke-width="2" stroke-linecap="round"/></svg>';
    }
    return '<svg class="rp-rps-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="M13 26 V13 C13 10.5 17 10.5 17 13 V22 V8 C17 5.5 21.5 5.5 21.5 8 V21 V7 C21.5 4.5 26 4.5 26 7 V21 V10 C26 7.5 30.5 7.5 30.5 10 V24 L35 20 C37.5 18 40.5 21 38 24 L33 34 C31 39 27 42 22 42 C16 42 13 38 13 32 Z" fill="#ffdcae" stroke="#9c6631" stroke-width="2.2" stroke-linejoin="round"/></svg>';
  }

  function renderMoleSvg() {
    return '<svg class="rp-mole-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="M10 42 C10 22 14 11 24 11 C34 11 38 22 38 42 Z" fill="#9a6538" stroke="#5b3618" stroke-width="2.2" stroke-linejoin="round"/><ellipse cx="24" cy="31" rx="8.5" ry="6" fill="#f3d2b3"/><circle cx="18.5" cy="21" r="2.3" fill="#1f2633"/><circle cx="29.5" cy="21" r="2.3" fill="#1f2633"/><ellipse cx="24" cy="27.5" rx="3.4" ry="2.4" fill="#ec4899" stroke="#5b3618" stroke-width="1.4"/><path d="M11 29 L17 30 M11 33 L17 32 M37 29 L31 30 M37 33 L31 32" stroke="#5b3618" stroke-width="1.6" stroke-linecap="round"/></svg>';
  }

  const CSS = `
    #gameStage:has(.rp-wrap) .board-wrap,
    #gameStage:has(.rp-wrap) #boardArea {
      width: 100%;
    }
    .rp-wrap {
      position: relative;
      width: 100%;
      max-width: 860px;
      margin: 0 auto;
      padding: 8px 10px 14px;
      box-sizing: border-box;
      color: var(--ge-ink, #1c1b19);
      user-select: none;
      -webkit-user-select: none;
      min-width: 0;
    }
    .rp-wrap *, .rp-wrap *::before, .rp-wrap *::after {
      box-sizing: border-box;
    }
    .rp-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
      width: min(100%, 520px);
      margin: 0 auto;
      min-width: 0;
      align-items: start;
    }
    .rp-wrap[data-view="waiting"] .rp-arena-card,
    .rp-wrap[data-view="over"] .rp-over-card {
      width: min(100%, 520px);
      margin: 0 auto;
    }
    .rp-main-col {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
      min-width: 0;
    }
    .rp-chips-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .rp-chips-left, .rp-chips-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .rp-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 800;
      background: var(--ge-paper, #fffdf8);
      color: var(--ge-ink, #1c1b19);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.12));
      box-shadow: var(--ge-shadow-rest, 0 1px 2px rgba(0,0,0,0.06));
      white-space: nowrap;
    }
    .rp-chip-round {
      background: var(--ge-ink, #1c1b19);
      color: #ffffff;
      border-color: transparent;
    }
    .rp-chip-double {
      background: linear-gradient(135deg, #fbbf24, #d97706);
      color: #ffffff;
      border-color: transparent;
    }
    .rp-chip-rank {
      display: none;
      background: rgba(59, 130, 246, 0.14);
      color: #1d4ed8;
      border-color: rgba(59, 130, 246, 0.35);
    }
    .rp-chip[hidden] { display: none !important; }

    .rp-timer-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .rp-timer-track {
      flex: 1;
      min-width: 0;
      height: 10px;
      border-radius: 999px;
      background: rgba(28, 27, 25, 0.12);
      overflow: hidden;
    }
    .rp-timer-fill {
      height: 100%;
      width: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #f5a524, #22a06b);
      transition: width 90ms linear, background-color 120ms ease;
    }
    .rp-timer-fill.is-urgent {
      background: #e5484d;
    }
    .rp-timer-fill.is-masked {
      background: rgba(28, 27, 25, 0.22);
    }
    .rp-timer-text {
      min-width: 44px;
      text-align: right;
      font-weight: 900;
      font-size: 1.2rem;
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .rp-timer-text.is-urgent {
      color: #e5484d;
    }

    .rp-arena-card {
      background: var(--ge-paper, #fffdf8);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.12));
      border-radius: 18px;
      padding: 14px;
      box-shadow: var(--ge-shadow-rest, 0 2px 8px rgba(0,0,0,0.07));
      width: 100%;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    /* Intro screen */
    .rp-intro-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 10px;
      padding: 22px 12px;
      min-height: 200px;
    }
    .rp-intro-double {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 14px;
      border-radius: 999px;
      background: linear-gradient(135deg, #fbbf24, #ea580c);
      color: #ffffff;
      font-weight: 900;
      font-size: 0.92rem;
      box-shadow: 0 4px 12px rgba(234, 88, 12, 0.35);
    }
    .rp-intro-icon {
      font-size: 48px;
      line-height: 1.1;
    }
    .rp-intro-title {
      font-size: 1.55rem;
      font-weight: 900;
      margin: 0;
    }
    .rp-intro-desc {
      font-size: 1rem;
      color: var(--ge-ink-soft, #5d5850);
      font-weight: 700;
      margin: 0;
      max-width: 360px;
    }

    /* Tap frenzy */
    .rp-tap-btn {
      width: 100%;
      min-height: max(260px, 46vh);
      border-radius: 20px;
      border: none;
      background: linear-gradient(135deg, #f97316, #e5484d);
      color: #ffffff;
      font-family: inherit;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      box-shadow: 0 6px 0 #b91c1c, 0 10px 24px rgba(229, 72, 77, 0.28);
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      transition: transform 60ms ease, box-shadow 60ms ease;
    }
    .rp-tap-btn:active:not(:disabled) {
      transform: translateY(4px);
      box-shadow: 0 2px 0 #b91c1c;
    }
    .rp-tap-btn:disabled {
      opacity: 0.72;
      cursor: default;
    }
    .rp-tap-count {
      font-size: 3.4rem;
      font-weight: 900;
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .rp-tap-sub {
      font-size: 1.05rem;
      font-weight: 800;
      opacity: 0.95;
    }

    /* Go green */
    .rp-green-pad {
      width: 100%;
      min-height: 185px;
      border-radius: 20px;
      border: none;
      color: #ffffff;
      font-family: inherit;
      font-size: 1.35rem;
      font-weight: 900;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 16px;
      text-align: center;
      touch-action: manipulation;
      transition: background-color 80ms ease, transform 80ms ease;
    }
    .rp-green-pad.is-red {
      background: #dc2626;
      box-shadow: 0 6px 0 #991b1b;
    }
    .rp-green-pad.is-green {
      background: #16a34a;
      box-shadow: 0 6px 0 #15803d;
    }
    .rp-green-pad.is-early {
      background: #475569;
      box-shadow: none;
      cursor: default;
    }
    .rp-green-pad.is-done {
      background: #0284c7;
      box-shadow: none;
      cursor: default;
    }
    .rp-green-ms {
      font-size: 2.3rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }

    /* Colour memory */
    .rp-cm-hint {
      text-align: center;
      font-weight: 800;
      font-size: 0.95rem;
      color: var(--ge-ink-soft, #5d5850);
    }
    .rp-cm-seq {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      flex-wrap: wrap;
      min-height: 60px;
    }
    .rp-cm-dot {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-weight: 900;
      font-size: 1rem;
      font-variant-numeric: tabular-nums;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.2);
      border: 2px solid rgba(255, 255, 255, 0.7);
    }
    /* [hidden] alone loses to display:flex: the colours stayed on screen while answering */
    .rp-cm-seq[hidden], .rp-cm-slots[hidden] { display: none; }
    .rp-cm-grid[hidden], .rp-cm-clear-row[hidden] { visibility: hidden; }
    .rp-cm-slots {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rp-cm-slot {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: 2px dashed rgba(28, 27, 25, 0.25);
      background: rgba(28, 27, 25, 0.04);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-weight: 900;
      font-size: 0.9rem;
      font-variant-numeric: tabular-nums;
    }
    .rp-cm-slot.is-filled {
      border-style: solid;
      border-color: rgba(255, 255, 255, 0.85);
    }
    .rp-cm-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    .rp-cm-btn {
      min-height: 54px;
      border-radius: 14px;
      border: none;
      color: #ffffff;
      font-family: inherit;
      font-size: 1rem;
      font-weight: 900;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      box-shadow: 0 3px 0 rgba(0, 0, 0, 0.22);
      touch-action: manipulation;
    }
    .rp-cm-btn:active:not(:disabled) {
      transform: translateY(2px);
      box-shadow: 0 1px 0 rgba(0, 0, 0, 0.22);
    }
    .rp-cm-btn:disabled { opacity: 0.55; cursor: default; }
    .rp-cm-clear-row {
      display: flex;
      justify-content: center;
    }
    .rp-mini-btn {
      min-height: 48px;
      padding: 8px 18px;
      border-radius: 12px;
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.18));
      background: rgba(28, 27, 25, 0.05);
      color: var(--ge-ink, #1c1b19);
      font-family: inherit;
      font-weight: 800;
      font-size: 0.88rem;
      cursor: pointer;
    }

    /* Odd one out 4x4 / 5x5 / 6x6 */
    .rp-odd-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 6px;
      width: 100%;
      max-width: 360px;
      margin: 0 auto;
    }
    .rp-odd-grid.is-size-4 {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      max-width: 320px;
      gap: 8px;
    }
    .rp-odd-grid.is-size-5 {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      max-width: 360px;
      gap: 6px;
    }
    .rp-odd-grid.is-size-6 {
      grid-template-columns: repeat(6, minmax(0, 1fr));
      max-width: 360px;
      gap: 4px;
    }
    .rp-odd-btn {
      min-height: 48px;
      min-width: 0;
      width: 100%;
      aspect-ratio: 1 / 1;
      border-radius: 10px;
      border: 1.5px solid var(--ge-line, rgba(28, 27, 25, 0.12));
      background: rgba(28, 27, 25, 0.04);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 4px;
      touch-action: manipulation;
    }
    .rp-odd-grid.is-size-6 .rp-odd-btn {
      min-height: 40px;
      padding: 3px;
      border-radius: 8px;
    }
    .rp-odd-svg {
      width: 100%;
      height: 100%;
      max-width: 38px;
      max-height: 38px;
      display: block;
      pointer-events: none;
    }
    .rp-odd-btn.is-picked {
      background: rgba(59, 130, 246, 0.18);
      border-color: #3b82f6;
      box-shadow: 0 0 0 2px #3b82f6;
    }
    .rp-odd-btn.is-correct {
      background: rgba(34, 160, 107, 0.22);
      border-color: #22a06b;
      box-shadow: 0 0 0 3px #22a06b;
    }
    .rp-odd-btn:disabled { cursor: default; }

    .rp-odd-reveal-pair {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rp-odd-reveal-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: 10px;
      background: var(--ge-paper, #fffdf8);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.15));
      font-size: 0.85rem;
      font-weight: 800;
    }
    .rp-odd-reveal-chip .rp-odd-svg {
      width: 28px;
      height: 28px;
    }

    /* Quick count */
    .rp-qc-prompt {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      font-weight: 900;
      font-size: 0.96rem;
      color: var(--ge-ink, #1c1b19);
    }
    .rp-qc-prompt svg {
      width: 22px;
      height: 22px;
      display: block;
    }
    .rp-qc-stage {
      position: relative;
      width: 100%;
      height: 168px;
      border-radius: 14px;
      background: rgba(28, 27, 25, 0.04);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.1));
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .rp-qc-item {
      position: absolute;
      width: 24px;
      height: 24px;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }
    .rp-qc-hidden-msg {
      font-weight: 800;
      font-size: 1rem;
      color: var(--ge-ink-soft, #5d5850);
      text-align: center;
      padding: 0 12px;
    }

    /* Mental maths + shared 2x2 options */
    .rp-math-expr {
      text-align: center;
      font-size: clamp(26px, 6.2vw, 40px);
      font-weight: 900;
      padding: 16px 8px;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.02em;
    }
    /* keeps its place while the icons are being memorised, so nothing jumps */
    .rp-opts-2x2[hidden] { visibility: hidden; }
    .rp-opts-2x2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      width: 100%;
    }
    .rp-opt-btn {
      min-height: 58px;
      border-radius: 14px;
      border: none;
      color: #ffffff;
      font-family: inherit;
      font-size: 1.35rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      touch-action: manipulation;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      box-shadow: 0 4px 0 rgba(0, 0, 0, 0.2);
      transition: transform 80ms ease, opacity 140ms ease;
    }
    .rp-opt-btn.opt-0 { background: #e5484d; }
    .rp-opt-btn.opt-1 { background: #3b82f6; }
    .rp-opt-btn.opt-2 { background: #f5a524; }
    .rp-opt-btn.opt-3 { background: #22a06b; }
    .rp-opt-btn:active:not(:disabled) {
      transform: translateY(2px);
      box-shadow: 0 2px 0 rgba(0, 0, 0, 0.2);
    }
    .rp-opt-btn:disabled { cursor: default; }
    .rp-opt-btn.is-dimmed { opacity: 0.45; }
    .rp-opt-btn.is-selected { box-shadow: 0 0 0 3px #1c1b19, 0 4px 0 rgba(0, 0, 0, 0.22); opacity: 1; }
    .rp-opt-btn.is-correct { box-shadow: 0 0 0 3px #16a34a, 0 0 16px rgba(22, 163, 74, 0.5); opacity: 1; }

    /* Number order 3x3 */
    .rp-no-hint {
      text-align: center;
      font-weight: 900;
      font-size: 0.96rem;
      color: var(--ge-ink, #1c1b19);
      font-variant-numeric: tabular-nums;
    }
    .rp-no-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      width: 100%;
      max-width: 340px;
      margin: 0 auto;
    }
    .rp-no-btn {
      min-height: 58px;
      min-width: 48px;
      border-radius: 14px;
      border: 2px solid var(--ge-line, rgba(28, 27, 25, 0.16));
      background: #ffffff;
      color: var(--ge-ink, #1c1b19);
      font-family: inherit;
      font-size: 1.55rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      box-shadow: 0 3px 0 rgba(28, 27, 25, 0.12);
      touch-action: manipulation;
    }
    .rp-no-btn.is-done {
      background: #22a06b;
      color: #ffffff;
      border-color: #22a06b;
      box-shadow: none;
      opacity: 0.6;
      cursor: default;
    }
    .rp-no-btn.is-wrong {
      border-color: #e5484d;
      background: rgba(229, 72, 77, 0.12);
    }

    /* Arrow challenge */
    .rp-arrow-stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 6px 0;
    }
    .rp-arrow-field {
      position: relative;
      width: 100%;
      height: 124px;
      border-radius: 14px;
      background: rgba(28, 27, 25, 0.04);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.08));
      overflow: hidden;
    }
    .rp-arrow-field .rp-arrow-box {
      position: absolute;
      transform: translate(-50%, -50%);
    }
    .rp-arrow-badge {
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 0.85rem;
      font-weight: 900;
      color: #ffffff;
    }
    .rp-arrow-badge.is-normal { background: #2563eb; }
    .rp-arrow-badge.is-reverse { background: #dc2626; }
    .rp-arrow-box {
      width: 72px;
      height: 72px;
      border-radius: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(28, 27, 25, 0.05);
    }
    .rp-arrow-box.is-normal { color: #2563eb; }
    .rp-arrow-box.is-reverse { color: #dc2626; background: rgba(220, 38, 38, 0.1); }
    .rp-arrow-svg { width: 48px; height: 48px; display: block; }
    .rp-dpad {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      max-width: 280px;
      width: 100%;
      margin: 0 auto;
    }
    .rp-dir-btn {
      min-height: 52px;
      min-width: 48px;
      border-radius: 14px;
      border: 1.5px solid var(--ge-line, rgba(28, 27, 25, 0.18));
      background: #ffffff;
      color: var(--ge-ink, #1c1b19);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 3px 0 rgba(28, 27, 25, 0.12);
      touch-action: manipulation;
    }
    .rp-dir-btn .rp-arrow-svg { width: 28px; height: 28px; }
    .rp-dir-btn.is-up { grid-column: 2; grid-row: 1; }
    .rp-dir-btn.is-left { grid-column: 1; grid-row: 2; }
    .rp-dir-btn.is-down { grid-column: 2; grid-row: 2; }
    .rp-dir-btn.is-right { grid-column: 3; grid-row: 2; }
    .rp-dir-btn.is-selected { background: #2563eb; color: #ffffff; border-color: #2563eb; }
    .rp-dir-btn:disabled { cursor: default; }

    /* Stroop */
    .rp-stroop-head {
      text-align: center;
      font-weight: 900;
      font-size: 0.98rem;
      color: var(--ge-ink, #1c1b19);
    }
    .rp-stroop-card {
      text-align: center;
      font-size: clamp(36px, 9vw, 52px);
      font-weight: 900;
      padding: 18px 10px;
      border-radius: 14px;
      background: rgba(28, 27, 25, 0.04);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.1));
      line-height: 1.1;
    }
    .rp-stroop-btn {
      min-height: 58px;
      border-radius: 14px;
      border: none;
      color: #ffffff;
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
      font-family: inherit;
      font-size: 1.15rem;
      font-weight: 900;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      box-shadow: 0 4px 0 rgba(0, 0, 0, 0.22);
      touch-action: manipulation;
    }
    .rp-stroop-btn:active:not(:disabled) {
      transform: translateY(2px);
      box-shadow: 0 2px 0 rgba(0, 0, 0, 0.22);
    }
    .rp-stroop-btn.is-selected { box-shadow: 0 0 0 3px #1c1b19, 0 4px 0 rgba(0, 0, 0, 0.22); }
    .rp-stroop-btn.is-dimmed { opacity: 0.45; }
    .rp-stroop-btn:disabled { cursor: default; }

    /* Stopwatch */
    .rp-sw-target {
      text-align: center;
      font-weight: 900;
      font-size: 1.05rem;
      color: var(--ge-ink, #1c1b19);
      font-variant-numeric: tabular-nums;
    }
    .rp-sw-display {
      text-align: center;
      font-size: clamp(36px, 9vw, 52px);
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      padding: 14px 10px;
      border-radius: 14px;
      background: rgba(28, 27, 25, 0.05);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.1));
      letter-spacing: 0.03em;
    }
    .rp-sw-btn {
      width: 100%;
      min-height: 112px;
      border-radius: 18px;
      border: none;
      background: #2563eb;
      color: #ffffff;
      font-family: inherit;
      font-size: 1.35rem;
      font-weight: 900;
      cursor: pointer;
      box-shadow: 0 5px 0 #1d4ed8;
      touch-action: manipulation;
    }
    .rp-sw-btn:active:not(:disabled) {
      transform: translateY(3px);
      box-shadow: 0 2px 0 #1d4ed8;
    }
    .rp-sw-btn.is-done {
      background: #0284c7;
      box-shadow: none;
      cursor: default;
    }

    /* Biggest */
    .rp-big-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      width: 100%;
    }
    .rp-big-btn {
      min-height: 76px;
      border-radius: 14px;
      border: 2px solid var(--ge-line, rgba(28, 27, 25, 0.16));
      background: #ffffff;
      color: var(--ge-ink, #1c1b19);
      font-family: inherit;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      box-shadow: 0 3px 0 rgba(28, 27, 25, 0.12);
      touch-action: manipulation;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 6px;
    }
    .rp-big-btn.sz-0 { font-size: 0.92rem; }
    .rp-big-btn.sz-1 { font-size: 1.12rem; }
    .rp-big-btn.sz-2 { font-size: 1.35rem; }
    .rp-big-btn.sz-3 { font-size: 1.62rem; }
    .rp-big-btn.sz-4 { font-size: 1.92rem; }
    .rp-big-btn.sz-5 { font-size: 2.25rem; }
    .rp-big-btn.is-selected {
      border-color: #2563eb;
      background: rgba(37, 99, 235, 0.12);
    }
    .rp-big-btn:disabled { cursor: default; }

    /* Whack */
    .rp-whack-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-weight: 900;
      font-size: 0.92rem;
      font-variant-numeric: tabular-nums;
    }
    .rp-whack-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      width: 100%;
      max-width: 340px;
      margin: 0 auto;
    }
    .rp-whack-hole {
      min-height: 74px;
      min-width: 48px;
      border-radius: 16px;
      border: 2px solid var(--ge-line, rgba(28, 27, 25, 0.16));
      background: rgba(154, 101, 56, 0.14);
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      cursor: pointer;
      padding: 6px;
      touch-action: manipulation;
    }
    .rp-whack-hole.has-mole {
      background: rgba(34, 160, 107, 0.16);
      border-color: #22a06b;
    }
    .rp-whack-hole.has-bomb {
      background: rgba(229, 72, 77, 0.16);
      border-color: #e5484d;
    }
    .rp-mole-svg, .rp-whack-hole .gn-icon {
      width: 42px;
      height: 42px;
      display: block;
      pointer-events: none;
    }
    .rp-whack-pop {
      position: absolute;
      top: 4px;
      right: 6px;
      font-size: 0.85rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }
    .rp-whack-pop.is-plus { color: #16a34a; }
    .rp-whack-pop.is-minus { color: #dc2626; }

    /* Twins */
    .rp-twins-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 6px;
      width: 100%;
      max-width: 340px;
      margin: 0 auto;
    }
    .rp-twins-grid.is-20 {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      max-width: 360px;
      gap: 5px;
    }
    .rp-twin-btn {
      min-height: 52px;
      min-width: 48px;
      aspect-ratio: 1 / 1;
      border-radius: 12px;
      border: 1.5px solid var(--ge-line, rgba(28, 27, 25, 0.14));
      background: rgba(28, 27, 25, 0.04);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 28px;
      cursor: pointer;
      padding: 4px;
      touch-action: manipulation;
    }
    .rp-twins-grid.is-20 .rp-twin-btn {
      min-height: 48px;
      min-width: 0;
      font-size: 24px;
    }
    .rp-twin-btn.is-picked {
      background: rgba(59, 130, 246, 0.18);
      border-color: #3b82f6;
      box-shadow: 0 0 0 2px #3b82f6;
    }
    .rp-twin-btn:disabled { cursor: default; }

    /* Missing */
    .rp-miss-stage {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      flex-wrap: wrap;
      min-height: 76px;
      padding: 12px 8px;
      border-radius: 14px;
      background: rgba(28, 27, 25, 0.04);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.1));
    }
    .rp-miss-item {
      width: 42px;
      height: 42px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 32px;
    }
    .rp-miss-opt-btn {
      min-height: 60px;
      border-radius: 14px;
      border: 2px solid var(--ge-line, rgba(28, 27, 25, 0.16));
      background: #ffffff;
      font-size: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 3px 0 rgba(28, 27, 25, 0.12);
      touch-action: manipulation;
    }
    .rp-miss-opt-btn.is-selected {
      border-color: #2563eb;
      background: rgba(37, 99, 235, 0.14);
    }
    .rp-miss-opt-btn.is-dimmed { opacity: 0.45; }
    .rp-miss-opt-btn:disabled { cursor: default; }

    /* RPS */
    .rp-rps-stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .rp-rps-badge {
      padding: 5px 14px;
      border-radius: 999px;
      color: #ffffff;
      font-weight: 900;
      font-size: 0.92rem;
    }
    .rp-rps-badge.is-win { background: #16a34a; }
    .rp-rps-badge.is-lose { background: #dc2626; }
    .rp-rps-badge.is-draw { background: #2563eb; }
    .rp-rps-opp {
      width: 82px;
      height: 82px;
      border-radius: 18px;
      background: rgba(28, 27, 25, 0.05);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.12));
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .rp-rps-svg {
      width: 48px;
      height: 48px;
      display: block;
      pointer-events: none;
    }
    .rp-rps-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      width: 100%;
    }
    .rp-rps-btn {
      min-height: 74px;
      border-radius: 14px;
      border: 2px solid var(--ge-line, rgba(28, 27, 25, 0.16));
      background: #ffffff;
      color: var(--ge-ink, #1c1b19);
      font-family: inherit;
      font-size: 0.92rem;
      font-weight: 900;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 6px 4px;
      cursor: pointer;
      box-shadow: 0 3px 0 rgba(28, 27, 25, 0.12);
      touch-action: manipulation;
    }
    .rp-rps-btn .rp-rps-svg { width: 34px; height: 34px; }
    .rp-rps-btn.is-selected { border-color: #2563eb; background: rgba(37, 99, 235, 0.14); }
    .rp-rps-btn.is-dimmed { opacity: 0.45; }
    .rp-rps-btn:disabled { cursor: default; }

    /* More dots */
    .rp-md-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      width: 100%;
    }
    .rp-md-field {
      min-height: 170px;
      border-radius: 16px;
      border: 2px solid var(--ge-line, rgba(28, 27, 25, 0.16));
      background: #ffffff;
      color: var(--ge-ink, #1c1b19);
      padding: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 3px 0 rgba(28, 27, 25, 0.12);
      touch-action: manipulation;
    }
    .rp-md-svg {
      width: 100%;
      height: 150px;
      display: block;
      pointer-events: none;
    }
    .rp-md-hidden {
      font-weight: 900;
      font-size: 1.5rem;
      color: var(--ge-ink-soft, #5d5850);
    }
    .rp-md-field.is-selected { border-color: #2563eb; background: rgba(37, 99, 235, 0.12); }
    .rp-md-field.is-dimmed { opacity: 0.45; }
    .rp-md-field:disabled { cursor: default; }

    /* Status strip & submitted message */
    .rp-play-status {
      text-align: center;
      font-size: 0.88rem;
      font-weight: 800;
      color: var(--ge-ink-soft, #5d5850);
    }
    .rp-submitted-strip {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rp-sub-bubble {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      width: 50px;
    }
    .rp-sub-circle {
      position: relative;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 2px solid var(--ge-line, rgba(28, 27, 25, 0.14));
      background: var(--ge-paper, #fffdf8);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.05rem;
    }
    .rp-sub-avatar {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
    }
    .rp-sub-bubble.is-done .rp-sub-circle {
      border-color: #22a06b;
      background: rgba(34, 160, 107, 0.14);
    }
    .rp-sub-tick {
      position: absolute;
      right: -3px;
      bottom: -3px;
      width: 15px;
      height: 15px;
      border-radius: 50%;
      background: #22a06b;
      color: #ffffff;
      font-size: 0.62rem;
      font-weight: 900;
      display: none;
      align-items: center;
      justify-content: center;
    }
    .rp-sub-bubble.is-done .rp-sub-tick { display: flex; }
    .rp-sub-name {
      width: 100%;
      font-size: 0.7rem;
      font-weight: 700;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--ge-ink-soft, #5d5850);
    }

    /* Reveal panel */
    .rp-reveal-answer {
      text-align: center;
      font-weight: 900;
      font-size: 1rem;
      padding: 8px 12px;
      border-radius: 12px;
      background: rgba(34, 160, 107, 0.12);
      color: #166534;
    }
    .rp-reveal-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .rp-reveal-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 10px;
      background: rgba(28, 27, 25, 0.04);
      font-size: 0.86rem;
    }
    .rp-reveal-row.is-me {
      background: rgba(245, 165, 36, 0.14);
      border: 1.5px solid rgba(245, 165, 36, 0.55);
    }
    .rp-reveal-left {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      flex: 1;
    }
    .rp-reveal-rank {
      width: 24px;
      font-weight: 900;
      text-align: center;
      flex-shrink: 0;
    }
    .rp-reveal-name {
      font-weight: 800;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rp-reveal-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .rp-reveal-stat {
      font-size: 0.78rem;
      font-weight: 700;
      color: var(--ge-ink-soft, #5d5850);
    }
    .rp-reveal-pts {
      font-weight: 900;
      color: #16a34a;
      min-width: 38px;
      text-align: right;
    }
    .rp-reveal-pts.is-zero { color: #94a3b8; }

    /* Live leaderboard */
    .rp-leaderboard {
      background: var(--ge-paper, #fffdf8);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.12));
      border-radius: 14px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      box-shadow: var(--ge-shadow-rest, 0 1px 2px rgba(0,0,0,0.06));
    }
    .rp-lb-header {
      font-size: 0.76rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ge-ink-soft, #5d5850);
      display: flex;
      justify-content: space-between;
    }
    .rp-lb-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .rp-lb-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 9px;
      border-radius: 10px;
      background: rgba(28, 27, 25, 0.04);
      font-size: 0.84rem;
    }
    .rp-lb-row.is-me {
      border: 1.5px solid rgba(245, 165, 36, 0.55);
      background: rgba(245, 165, 36, 0.12);
    }
    .rp-lb-left {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      flex: 1;
    }
    .rp-lb-rank {
      width: 18px;
      text-align: center;
      font-weight: 900;
      flex-shrink: 0;
    }
    .rp-lb-name {
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rp-lb-score {
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    @media (max-width: 420px) {
      .rp-wrap { padding: 6px; }
      .rp-arena-card { padding: 10px; }
    }

    @media (hover: hover) {
      .rp-tap-btn:hover:not(:disabled) { filter: brightness(1.05); }
      .rp-opt-btn:hover:not(:disabled),
      .rp-cm-btn:hover:not(:disabled),
      .rp-odd-btn:hover:not(:disabled),
      .rp-no-btn:hover:not(:disabled),
      .rp-dir-btn:hover:not(:disabled),
      .rp-stroop-btn:hover:not(:disabled),
      .rp-big-btn:hover:not(:disabled),
      .rp-twin-btn:hover:not(:disabled),
      .rp-miss-opt-btn:hover:not(:disabled),
      .rp-rps-btn:hover:not(:disabled),
      .rp-md-field:hover:not(:disabled) {
        transform: translateY(-2px);
        filter: brightness(1.04);
      }
    }

    @media (max-width: 480px) {
      .rp-lb-row.rp-lb-extra { display: none !important; }
    }

    @media (min-width: 1024px) {
      .rp-wrap:not(.sideways) .rp-layout {
        width: 100%;
        grid-template-columns: minmax(0, 1fr) 250px;
        column-gap: 16px;
      }
    }

    /* Wide-screen scaling (desktop / large tablet, driven by boardFit CSS vars) */
    .rp-wrap.is-wide:not(.sideways) {
      width: min(var(--rp-card-w, 560px), 100%);
      max-width: 100%;
    }
    .rp-wrap.is-wide:not(.sideways) .rp-layout {
      width: 100%;
    }
    @media (min-width: 1024px) {
      .rp-wrap.is-wide:not(.sideways)[data-view="play"] {
        width: min(calc(var(--rp-card-w, 560px) + var(--rp-side-w, 280px) + var(--rp-gap, 20px)), 100%);
      }
      .rp-wrap.is-wide:not(.sideways) .rp-layout {
        grid-template-columns: minmax(0, var(--rp-card-w, 1fr)) minmax(0, var(--rp-side-w, 280px));
        column-gap: var(--rp-gap, 20px);
      }
    }
    .rp-wrap.is-wide:not(.sideways) .rp-main-col {
      gap: calc(10px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-chip {
      padding: calc(4px * var(--rp-scale, 1)) calc(10px * var(--rp-scale, 1));
      font-size: calc(0.8rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-timer-track {
      height: calc(10px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-timer-text {
      min-width: calc(44px * var(--rp-scale, 1));
      font-size: calc(1.2rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-arena-card {
      padding: calc(16px * var(--rp-scale, 1));
      gap: calc(12px * var(--rp-scale, 1));
      border-radius: calc(18px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-intro-box {
      min-height: calc(200px * var(--rp-h-scale, 1));
      gap: calc(10px * var(--rp-scale, 1));
      padding: calc(20px * var(--rp-h-scale, 1)) calc(16px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-intro-double {
      font-size: calc(0.92rem * var(--rp-scale, 1));
      padding: calc(5px * var(--rp-scale, 1)) calc(14px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-intro-icon {
      font-size: calc(48px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-intro-title {
      font-size: calc(1.55rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-intro-desc {
      font-size: calc(1rem * var(--rp-scale, 1));
      max-width: 90%;
    }
    .rp-wrap.is-wide:not(.sideways) .rp-tap-btn {
      min-height: calc(240px * var(--rp-h-scale, 1));
      border-radius: calc(20px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-tap-count {
      font-size: calc(3.2rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-tap-sub {
      font-size: calc(1rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-green-pad {
      min-height: calc(180px * var(--rp-h-scale, 1));
      font-size: calc(1.35rem * var(--rp-scale, 1));
      border-radius: calc(20px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-green-ms {
      font-size: calc(2.3rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-cm-hint,
    .rp-wrap.is-wide:not(.sideways) .rp-no-hint,
    .rp-wrap.is-wide:not(.sideways) .rp-play-status {
      font-size: calc(0.95rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-cm-dot {
      width: calc(48px * var(--rp-scale, 1));
      height: calc(48px * var(--rp-scale, 1));
      font-size: calc(1rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-cm-slot {
      width: calc(38px * var(--rp-scale, 1));
      height: calc(38px * var(--rp-scale, 1));
      font-size: calc(0.9rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-cm-grid {
      gap: calc(8px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-cm-btn {
      min-height: calc(54px * var(--rp-h-scale, 1));
      font-size: calc(1rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-mini-btn {
      min-height: calc(48px * var(--rp-h-scale, 1));
      font-size: calc(0.88rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-odd-grid {
      max-width: min(100%, var(--rp-grid-max, 360px));
      gap: calc(6px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-odd-grid.is-size-6 {
      gap: calc(4px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-qc-stage {
      height: calc(168px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-qc-item {
      width: calc(24px * var(--rp-h-scale, 1));
      height: calc(24px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-qc-item svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .rp-wrap.is-wide:not(.sideways) .rp-qc-hidden-msg {
      font-size: calc(1rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-math-expr {
      font-size: clamp(28px, calc(32px * var(--rp-scale, 1)), 50px);
      padding: calc(16px * var(--rp-h-scale, 1)) 8px;
    }
    .rp-wrap.is-wide:not(.sideways) .rp-opts-2x2 {
      gap: calc(10px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-opt-btn {
      min-height: calc(58px * var(--rp-h-scale, 1));
      font-size: calc(1.35rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-no-grid {
      max-width: min(100%, var(--rp-grid-max, 340px));
      gap: calc(8px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-no-btn {
      min-height: calc(58px * var(--rp-h-scale, 1));
      font-size: calc(1.55rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-arrow-badge {
      font-size: calc(0.85rem * var(--rp-scale, 1));
      padding: calc(4px * var(--rp-scale, 1)) calc(12px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-arrow-box {
      width: calc(74px * var(--rp-h-scale, 1));
      height: calc(74px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-arrow-box .rp-arrow-svg {
      width: calc(48px * var(--rp-h-scale, 1));
      height: calc(48px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-dpad {
      max-width: min(100%, calc(280px * var(--rp-h-scale, 1)));
      gap: calc(8px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-dir-btn {
      min-height: calc(52px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-dir-btn .rp-arrow-svg {
      width: calc(28px * var(--rp-h-scale, 1));
      height: calc(28px * var(--rp-h-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-sub-bubble {
      width: calc(50px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-sub-circle {
      width: calc(34px * var(--rp-scale, 1));
      height: calc(34px * var(--rp-scale, 1));
      font-size: calc(1.05rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-sub-name {
      font-size: calc(0.7rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-reveal-answer {
      font-size: calc(1rem * var(--rp-scale, 1));
      padding: calc(8px * var(--rp-scale, 1)) calc(12px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-reveal-row {
      padding: calc(7px * var(--rp-scale, 1)) calc(10px * var(--rp-scale, 1));
      font-size: calc(0.86rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-reveal-stat {
      font-size: calc(0.78rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-leaderboard {
      padding: calc(12px * var(--rp-scale, 1)) calc(14px * var(--rp-scale, 1));
      gap: calc(7px * var(--rp-scale, 1));
      border-radius: calc(14px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-lb-header {
      font-size: calc(0.76rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-lb-list {
      gap: calc(5px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-lb-row {
      padding: calc(6px * var(--rp-scale, 1)) calc(9px * var(--rp-scale, 1));
      font-size: calc(0.84rem * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-over-card {
      padding: calc(18px * var(--rp-scale, 1)) calc(16px * var(--rp-scale, 1));
      gap: calc(12px * var(--rp-scale, 1));
    }
    .rp-wrap.is-wide:not(.sideways) .rp-over-title {
      font-size: calc(1.25rem * var(--rp-scale, 1));
    }

    /* Sideways phone (812x375) */
    body:has(.rp-wrap.sideways) {
      padding-top: 2px !important;
      padding-bottom: 2px !important;
    }
    body:has(.rp-wrap.sideways) .game-page-shell { gap: 2px !important; }
    body:has(.rp-wrap.sideways) .game-topbar { padding: 0 !important; min-height: 26px !important; }
    body:has(.rp-wrap.sideways) #gameStage.game-stage-panel { padding: 4px 8px !important; gap: 2px !important; }
    body:has(.rp-wrap.sideways) #playerBar,
    body:has(.rp-wrap.sideways) #gameActions { display: none !important; }

    .rp-wrap.sideways {
      max-width: 100%;
      padding: 2px 6px;
    }
    .rp-wrap.sideways .rp-layout {
      width: 100%;
      grid-template-columns: minmax(0, 1fr);
    }
    .rp-wrap.sideways .rp-main-col {
      display: grid;
      grid-template-columns: 230px minmax(0, 1fr);
      grid-template-rows: auto auto auto;
      column-gap: 12px;
      row-gap: 6px;
      align-items: center;
    }
    .rp-wrap.sideways .rp-chips-bar { grid-column: 1; grid-row: 1; }
    .rp-wrap.sideways .rp-chip { padding: 2px 8px; font-size: 0.72rem; }
    .rp-wrap.sideways .rp-chip-rank { display: inline-flex; }
    .rp-wrap.sideways .rp-timer-wrap { grid-column: 1; grid-row: 2; }
    .rp-wrap.sideways .rp-submitted-strip { grid-column: 1; grid-row: 3; gap: 5px; }
    .rp-wrap.sideways .rp-sub-bubble { width: 40px; }
    .rp-wrap.sideways .rp-sub-circle { width: 28px; height: 28px; font-size: 0.9rem; }
    .rp-wrap.sideways .rp-arena-card {
      grid-column: 2;
      grid-row: 1 / span 3;
      align-self: stretch;
      padding: 10px 12px;
      gap: 8px;
      max-height: 310px;
      overflow-y: auto;
    }
    .rp-wrap.sideways .rp-arena-card:has(.rp-tap-btn) {
      height: 100%;
      min-height: 220px;
    }
    .rp-wrap.sideways .rp-leaderboard { display: none !important; }
    .rp-wrap.sideways .rp-tap-btn { flex: 1 1 auto; min-height: 190px; height: 100%; }
    .rp-wrap.sideways .rp-green-pad { min-height: 140px; }
    .rp-wrap.sideways .rp-qc-stage { height: 112px; }
    .rp-wrap.sideways .rp-odd-grid { max-width: 248px; gap: 4px; }
    .rp-wrap.sideways .rp-odd-grid.is-size-6 { max-width: 276px; gap: 3px; }
    .rp-wrap.sideways .rp-odd-btn { min-height: 40px; min-width: 0; padding: 2px; }
    .rp-wrap.sideways .rp-odd-grid.is-size-6 .rp-odd-btn { min-height: 38px; }
    .rp-wrap.sideways .rp-no-grid { max-width: 280px; gap: 6px; }
    .rp-wrap.sideways .rp-no-btn { min-height: 48px; font-size: 1.25rem; }
    .rp-wrap.sideways .rp-math-expr { padding: 4px; font-size: 24px; }
    .rp-wrap.sideways .rp-opt-btn { min-height: 48px; font-size: 1.15rem; }
    .rp-wrap.sideways .rp-arrow-field { height: 90px; }
    .rp-wrap.sideways .rp-arrow-box { width: 56px; height: 56px; }
    .rp-wrap.sideways .rp-arrow-svg { width: 38px; height: 38px; }
    .rp-wrap.sideways .rp-dir-btn { min-height: 48px; }
    .rp-wrap.sideways .rp-stroop-card { padding: 10px 8px; font-size: 32px; }
    .rp-wrap.sideways .rp-stroop-btn { min-height: 48px; }
    .rp-wrap.sideways .rp-sw-display { padding: 8px; font-size: 34px; }
    .rp-wrap.sideways .rp-sw-btn { min-height: 82px; }
    .rp-wrap.sideways .rp-big-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .rp-wrap.sideways .rp-big-btn { min-height: 62px; }
    .rp-wrap.sideways .rp-whack-grid { max-width: 270px; gap: 6px; }
    .rp-wrap.sideways .rp-whack-hole { min-height: 54px; padding: 3px; }
    .rp-wrap.sideways .rp-mole-svg, .rp-wrap.sideways .rp-whack-hole .gn-icon { width: 34px; height: 34px; }
    .rp-wrap.sideways .rp-twins-grid { max-width: 270px; gap: 4px; }
    .rp-wrap.sideways .rp-twins-grid.is-20 { max-width: 280px; gap: 4px; }
    .rp-wrap.sideways .rp-twin-btn { min-height: 44px; font-size: 22px; }
    .rp-wrap.sideways .rp-twins-grid.is-20 .rp-twin-btn { min-height: 42px; font-size: 20px; }
    .rp-wrap.sideways .rp-miss-stage { min-height: 56px; padding: 6px; gap: 6px; }
    .rp-wrap.sideways .rp-miss-item { width: 34px; height: 34px; font-size: 26px; }
    .rp-wrap.sideways .rp-miss-opt-btn { min-height: 48px; font-size: 26px; }
    .rp-wrap.sideways .rp-rps-opp { width: 64px; height: 64px; }
    .rp-wrap.sideways .rp-rps-btn { min-height: 58px; }
    .rp-wrap.sideways .rp-md-field { min-height: 120px; }
    .rp-wrap.sideways .rp-md-svg { height: 112px; }

    /* Game over podium */
    .rp-over-card {
      background: var(--ge-paper, #fffdf8);
      border: 1px solid var(--ge-line, rgba(28, 27, 25, 0.12));
      border-radius: 16px;
      padding: 18px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .rp-over-title {
      font-size: 1.25rem;
      font-weight: 900;
      text-align: center;
      margin: 0;
    }

    @media (prefers-reduced-motion: reduce) {
      .rp-timer-fill, .rp-tap-btn, .rp-opt-btn, .rp-cm-btn, .rp-odd-btn, .rp-no-btn, .rp-dir-btn,
      .rp-stroop-btn, .rp-sw-btn, .rp-big-btn, .rp-twin-btn, .rp-miss-opt-btn, .rp-rps-btn, .rp-md-field {
        transition: none !important;
        animation: none !important;
      }
    }
    :root[data-theme="dark"] .rp-wrap {
      --ge-ink: #f1f1f3;
      --ge-ink-soft: #9da2ac;
      --ge-paper: #1f2228;
      --ge-line: rgba(255, 255, 255, 0.12);
    }
    :root[data-theme="dark"] .rp-reveal-answer { background: rgba(63, 155, 104, 0.2); color: #9fe0b8; }
    :root[data-theme="dark"] .rp-chip-round { background: #3a3f4b; }
    :root[data-theme="dark"] .rp-no-btn,
    :root[data-theme="dark"] .rp-dir-btn,
    :root[data-theme="dark"] .rp-big-btn,
    :root[data-theme="dark"] .rp-miss-opt-btn,
    :root[data-theme="dark"] .rp-rps-btn,
    :root[data-theme="dark"] .rp-md-field { background: #2a2e36; }
    :root[data-theme="dark"] .rp-dir-btn.is-selected { background: #2563eb; }
    :root[data-theme="dark"] .rp-big-btn.is-selected,
    :root[data-theme="dark"] .rp-miss-opt-btn.is-selected,
    :root[data-theme="dark"] .rp-rps-btn.is-selected,
    :root[data-theme="dark"] .rp-md-field.is-selected { background: rgba(37, 99, 235, 0.26); }
    :root[data-theme="dark"] .rp-whack-hole { background: rgba(154, 101, 56, 0.22); }
    :root[data-theme="dark"] .rp-whack-hole.has-mole { background: rgba(34, 160, 107, 0.24); }
    :root[data-theme="dark"] .rp-whack-hole.has-bomb { background: rgba(229, 72, 77, 0.24); }
    :root[data-theme="dark"] .rp-stroop-card,
    :root[data-theme="dark"] .rp-sw-display,
    :root[data-theme="dark"] .rp-miss-stage,
    :root[data-theme="dark"] .rp-rps-opp,
    :root[data-theme="dark"] .rp-arrow-field { background: rgba(255, 255, 255, 0.05); }
    :root[data-theme="dark"] .rp-timer-fill.is-masked { background: rgba(255, 255, 255, 0.2); }
  `;

  let timerInterval = null;
  let activeState = null;
  let activeTotalMs = 5000;
  let activePhase = 'waiting';
  let activeWrap = null;
  let resizeBound = false;

  // Snapshot & local interactive state (reset in init)
  let lastRoundKey = null;
  let lastPhase = null;
  let hasRendered = false;
  let prevSubmitted = [];
  let prevScores = {};
  let prevRanks = {};
  let doubleAnnounced = false;
  let local = null;

  function clearLocalTimers() {
    if (local) {
      if (local.greenTimer) clearTimeout(local.greenTimer);
      if (local.hideTimer) clearTimeout(local.hideTimer);
      if (local.tapTimer) clearTimeout(local.tapTimer);
      if (local.whackTimer) clearInterval(local.whackTimer);
      if (local.rafId) cancelAnimationFrame(local.rafId);
    }
    local = null;
  }

  function clearAllTimers() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    clearLocalTimers();
  }

  function ensureStyles() {
    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce('rp-styles', CSS);
      return;
    }
    if (document.getElementById('rp-styles')) return;
    const s = document.createElement('style');
    s.id = 'rp-styles';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function currentLang() {
    if (window.__ACTIVE_LANG === 'en') return 'en';
    if (window.I18N && window.I18N.lang === 'en') return 'en';
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('lang') === 'en') return 'en';
    } catch (e) {}
    return 'zh';
  }

  function tr(key, fallback) {
    if (typeof window._t === 'function') {
      const val = window._t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function getPlayerObj(p) {
    const gp = window.gamePlayers || window._players;
    if (!Array.isArray(gp)) return null;
    for (let i = 0; i < gp.length; i++) {
      if (gp[i] && gp[i].index === p) return gp[i];
    }
    return gp[p] || null;
  }

  function getPlayerLabel(p) {
    const obj = getPlayerObj(p);
    if (obj && obj.name) return String(obj.name);
    if (typeof window.getPlayerName === 'function') {
      const nm = window.getPlayerName(p);
      if (nm) return String(nm);
    }
    return window._pick('玩家', 'Player ') + (p + 1);
  }

  function setAvatar(el, av, cls, who) {
    if (window.AvatarUI) window.AvatarUI.set(el, av, cls, who);
    else if (el && el.textContent !== av) el.textContent = av;
  }

  function getPlayerAvatar(p) {
    const obj = getPlayerObj(p);
    if (obj && obj.avatar) return String(obj.avatar);
    if (obj && obj.isBot) return '🤖';
    return FALLBACK_AVATARS[p % FALLBACK_AVATARS.length];
  }

  function clearWideVars(wrap) {
    wrap.style.removeProperty('--rp-card-w');
    wrap.style.removeProperty('--rp-side-w');
    wrap.style.removeProperty('--rp-gap');
    wrap.style.removeProperty('--rp-scale');
    wrap.style.removeProperty('--rp-h-scale');
    wrap.style.removeProperty('--rp-grid-max');
  }

  function applyLayout(wrap, container) {
    if (!wrap) return;
    const isSideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    wrap.classList.toggle('sideways', isSideways);
    const fit = typeof window.boardFit === 'function' && container
      ? window.boardFit(container)
      : { w: window.innerWidth - 32, h: window.innerHeight - 200 };
    const arena = wrap.querySelector('.rp-arena-card');

    if (isSideways) {
      wrap.classList.remove('is-wide');
      clearWideVars(wrap);
      if (arena && fit && fit.h > 140) {
        const hPx = Math.max(220, Math.floor(fit.h)) + 'px';
        arena.style.maxHeight = hPx;
        if (activeState && activeState.phase === 'play' && activeState.challengeType === 'tapfrenzy') {
          arena.style.height = hPx;
        } else {
          arena.style.height = '';
        }
      }
      return;
    }

    if (arena) {
      arena.style.maxHeight = '';
      arena.style.height = '';
    }

    const availW = fit && fit.w > 0 ? fit.w : window.innerWidth - 32;
    const availH = fit && fit.h > 0 ? fit.h : window.innerHeight - 200;
    const isWide = availW >= 680 && window.innerWidth >= 768;
    wrap.classList.toggle('is-wide', isWide);

    if (!isWide) {
      clearWideVars(wrap);
      return;
    }

    const twoCol = window.innerWidth >= 1024;
    const cardW = Math.round(Math.max(320, Math.min(560, availW * (twoCol ? 0.5 : 0.72))));
    const sideW = Math.round(Math.max(250, Math.min(340, availW * 0.25)));
    const gap = Math.round(Math.max(16, Math.min(28, availW * 0.02)));
    const wScale = cardW / 380;
    const hScale = Math.max(1, Math.min(1.4, availH / 460));
    const scale = Math.max(1, Math.min(1.45, wScale, Math.max(1.15, hScale)));
    const gridMax = Math.round(Math.max(280, Math.min(cardW - 44, availH - 200, 420)));

    wrap.style.setProperty('--rp-card-w', cardW + 'px');
    wrap.style.setProperty('--rp-side-w', sideW + 'px');
    wrap.style.setProperty('--rp-gap', gap + 'px');
    wrap.style.setProperty('--rp-scale', scale.toFixed(3));
    wrap.style.setProperty('--rp-h-scale', hScale.toFixed(3));
    wrap.style.setProperty('--rp-grid-max', gridMax + 'px');
  }

  function tickCountdown() {
    if (!activeWrap || !document.body.contains(activeWrap)) {
      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
      return;
    }
    const fillEl = activeWrap.querySelector('.rp-timer-fill');
    const textEl = activeWrap.querySelector('.rp-timer-text');
    if (!fillEl || !textEl) return;

    if (!activeState || !activeState.deadline || activePhase === 'over' || activePhase === 'waiting') {
      fillEl.style.width = '0%';
      textEl.textContent = '0.0s';
      fillEl.classList.remove('is-urgent', 'is-masked');
      textEl.classList.remove('is-urgent');
      return;
    }

    if (activePhase === 'play' && activeState.challengeType === 'stopwatch') {
      fillEl.style.width = '100%';
      fillEl.classList.remove('is-urgent');
      fillEl.classList.add('is-masked');
      textEl.textContent = '?.?s';
      textEl.classList.remove('is-urgent');
      return;
    }

    fillEl.classList.remove('is-masked');
    const remMs = window.ServerClock.msLeft(activeState);
    const pct = Math.max(0, Math.min(100, (remMs / Math.max(1, activeTotalMs)) * 100));
    fillEl.style.width = pct.toFixed(1) + '%';
    textEl.textContent = (remMs / 1000).toFixed(1) + 's';

    const urgent = activePhase === 'play' && remMs <= 1500;
    fillEl.classList.toggle('is-urgent', urgent);
    textEl.classList.toggle('is-urgent', urgent);
  }

  function updateCountdown(wrap, state) {
    activeWrap = wrap;
    activePhase = state.phase || 'waiting';
    if (state.phase === 'intro') activeTotalMs = 2000;
    else if (state.phase === 'reveal') activeTotalMs = 2500;
    else activeTotalMs = state.playDurationMs || 5000;
    activeState = state;
    tickCountdown();
    if (!timerInterval) {
      timerInterval = setInterval(tickCountdown, 50);
    }
  }

  function renderShapeSvg(shape, color) {
    if (shape === 'circle') {
      return `<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="9.5" fill="${color}"/></svg>`;
    }
    if (shape === 'square') {
      return `<svg viewBox="0 0 24 24" width="24" height="24"><rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="${color}"/></svg>`;
    }
    if (shape === 'triangle') {
      return `<svg viewBox="0 0 24 24" width="24" height="24"><polygon points="12,2.5 22,21 2,21" fill="${color}"/></svg>`;
    }
    if (shape === 'diamond') {
      return `<svg viewBox="0 0 24 24" width="24" height="24"><polygon points="12,2 22,12 12,22 2,12" fill="${color}"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24" width="24" height="24"><polygon points="12,2 14.9,8.6 22,9.3 16.6,14 18.2,21 12,17.3 5.8,21 7.4,14 2,9.3 9.1,8.6" fill="${color}"/></svg>`;
  }

  function sendMove(move) {
    if (typeof window.makeGameMove === 'function') {
      window.makeGameMove(move);
    }
  }

  function bindInstantPress(el, handler) {
    let lastDownAt = -Infinity;
    el.addEventListener('pointerdown', (e) => {
      if (e && e.pointerType === 'mouse' && e.button != null && e.button !== 0) return;
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      lastDownAt = performance.now();
      handler(e);
    });
    el.addEventListener('click', (e) => {
      if (performance.now() - lastDownAt < 600) return;
      handler(e);
    });
  }

  function playTapFeedback() {
    if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('tap');
    if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
      try { window.GNHaptics.play('tick'); } catch (err) {}
    }
  }

  function buildSkeleton(container) {
    container.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'rp-wrap';
    wrap.dataset.view = 'play';

    wrap.innerHTML = `
      <div class="rp-layout">
        <div class="rp-main-col">
          <div class="rp-chips-bar">
            <div class="rp-chips-left">
              <span class="rp-chip rp-chip-round" data-role="chip-round"></span>
              <span class="rp-chip" data-role="chip-challenge"></span>
              <span class="rp-chip rp-chip-double" data-role="chip-double" hidden></span>
            </div>
            <div class="rp-chips-right">
              <span class="rp-chip rp-chip-rank" data-role="chip-rank"></span>
            </div>
          </div>
          <div class="rp-timer-wrap">
            <div class="rp-timer-track"><div class="rp-timer-fill"></div></div>
            <div class="rp-timer-text">--</div>
          </div>
          <div class="rp-arena-card" data-role="arena"></div>
          <div class="rp-submitted-strip" data-role="submitted-strip"></div>
        </div>
        <div class="rp-leaderboard" data-role="leaderboard">
          <div class="rp-lb-header">
            <span data-role="lb-title"></span>
            <span data-role="lb-total"></span>
          </div>
          <div class="rp-lb-list" data-role="lb-list"></div>
        </div>
      </div>
    `;
    container.appendChild(wrap);
    return wrap;
  }

  function renderIntroArena(arena, state, lang) {
    const type = state.challengeType || (state.challenge && state.challenge.type) || 'tapfrenzy';
    const meta = CHALLENGE_META[type] || CHALLENGE_META.tapfrenzy;
    const name = window._pick(meta.zh, meta.en);
    const desc = window._pick(meta.descZh, meta.descEn);
    const dblHtml = state.isDouble
      ? `<div class="rp-intro-double">${gi('boltpale')} ${tr('rp_double_points', lang === 'en' ? 'Double Points!' : '双倍积分！')}</div>`
      : '';

    arena.innerHTML = `
      <div class="rp-intro-box">
        ${dblHtml}
        <div class="rp-intro-icon">${gi(meta.icon)}</div>
        <h3 class="rp-intro-title">${name}</h3>
        <p class="rp-intro-desc">${desc}</p>
      </div>
    `;
    if (window.Motion && typeof window.Motion.pop === 'function') {
      window.Motion.pop(arena.querySelector('.rp-intro-box'));
    }
  }

  function renderSubmittedBanner(arena, lang, msg) {
    arena.innerHTML = `<div class="rp-play-status">${msg || tr('rp_submitted_wait', lang === 'en' ? 'Submitted! Waiting for others...' : '已提交，等待其他玩家…')}</div>`;
  }

  function renderPlayArena(arena, state, playerIndex, isSpectator, lang) {
    clearLocalTimers();
    const ch = state.challenge || { type: state.challengeType };
    const type = ch.type || state.challengeType;
    const alreadySubmitted = typeof playerIndex === 'number' && playerIndex >= 0 && state.submitted && state.submitted[playerIndex];

    if (isSpectator) {
      arena.innerHTML = `<div class="rp-play-status">${tr('rp_spectating', lang === 'en' ? 'Players are competing...' : '玩家正在挑战中…')}</div>`;
      return;
    }

    if (alreadySubmitted) {
      renderSubmittedBanner(arena, lang);
      return;
    }

    const playDur = state.playDurationMs || 5000;
    const remDeadline = window.ServerClock.msLeft(state);
    const serverElapsedNow = Math.max(0, playDur - remDeadline);

    local = {
      locked: false,
      startPerf: performance.now() - serverElapsedNow, // the round's start, also after a reload in the middle of it
      serverOffsetMs: serverElapsedNow,
    };

    const getElapsedMs = () => Math.max(0, Math.round(performance.now() - local.startPerf));

    if (type === 'tapfrenzy') {
      local.count = 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rp-tap-btn';
      btn.innerHTML = `<span class="rp-tap-count" data-role="tap-num">0 / 60</span><span class="rp-tap-sub">${tr('rp_tap_cta', lang === 'en' ? 'TAP FAST!' : '疯狂点击！')}</span>`;

      const submitTaps = () => {
        if (!local || local.locked) return;
        local.locked = true;
        btn.disabled = true;
        const sub = btn.querySelector('.rp-tap-sub');
        if (sub) sub.textContent = tr('rp_submitted_short', lang === 'en' ? 'Submitted!' : '已提交！');
        sendMove({ type: 'answer', value: local.count, ms: getElapsedMs() });
      };

      btn.addEventListener('pointerdown', (e) => {
        if (e && e.pointerType === 'mouse' && e.button != null && e.button !== 0) return;
        e.preventDefault();
        if (!local || local.locked) return;
        if (local.count < 60) {
          local.count += 1;
          playTapFeedback();
          const numEl = btn.querySelector('[data-role="tap-num"]');
          if (numEl) numEl.textContent = `${local.count} / 60`;
          if (local.count >= 60) {
            submitTaps();
          }
        }
      });

      arena.innerHTML = '';
      arena.appendChild(btn);

      const submitIn = Math.max(60, remDeadline - 240);
      local.tapTimer = setTimeout(submitTaps, submitIn);
      return;
    }

    if (type === 'gogreen') {
      local.isGreen = false;
      local.greenPaintedAt = 0;
      const pad = document.createElement('button');
      pad.type = 'button';
      pad.className = 'rp-green-pad is-red';
      pad.textContent = tr('rp_wait_green', lang === 'en' ? 'Wait for GREEN... Do NOT tap!' : '等待变绿… 不要提前点！');

      const delayMs = typeof ch.delayMs === 'number' ? ch.delayMs : 2000;
      const remToGreen = Math.max(0, delayMs - serverElapsedNow);

      const paintGreen = () => {
        if (!local || local.locked) return;
        local.rafId = requestAnimationFrame(() => {
          if (!local || local.locked) return;
          local.isGreen = true;
          local.greenPaintedAt = performance.now();
          pad.className = 'rp-green-pad is-green';
          pad.textContent = tr('rp_tap_now', lang === 'en' ? 'TAP NOW!' : '变绿了！快点！');
        });
      };

      if (remToGreen <= 0) paintGreen();
      else local.greenTimer = setTimeout(paintGreen, remToGreen);

      pad.addEventListener('pointerdown', (e) => {
        if (e && e.pointerType === 'mouse' && e.button != null && e.button !== 0) return;
        e.preventDefault();
        if (!local || local.locked) return;
        local.locked = true;
        if (!local.isGreen) {
          if (local.greenTimer) clearTimeout(local.greenTimer);
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('wrong');
          if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
            try { window.GNHaptics.play('invalid'); } catch (err) {}
          }
          pad.className = 'rp-green-pad is-early';
          pad.textContent = tr('rp_too_early', lang === 'en' ? 'Too early! 0 pts' : '抢跑了！本轮 0 分');
          sendMove({ type: 'answer', value: false, ms: 0 });
        } else {
          const reactionMs = Math.max(0, Math.round(performance.now() - local.greenPaintedAt));
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('score');
          if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
            try { window.GNHaptics.play('card'); } catch (err) {}
          }
          pad.className = 'rp-green-pad is-done';
          pad.innerHTML = `<span class="rp-green-ms">${reactionMs} ms</span><span>${tr('rp_waiting_others', lang === 'en' ? 'Waiting for others...' : '等待其他玩家…')}</span>`;
          sendMove({ type: 'answer', value: true, ms: reactionMs });
        }
      });

      arena.innerHTML = '';
      arena.appendChild(pad);
      return;
    }

    if (type === 'colourmemory') {
      const length = ch.length || 4;
      const showMs = ch.showMs || 2000;
      const palette = Array.isArray(ch.colours) ? ch.colours : ['red', 'blue', 'green', 'yellow', 'purple', 'orange'];
      local.picked = [];

      const hintEl = document.createElement('div');
      hintEl.className = 'rp-cm-hint';

      const seqEl = document.createElement('div');
      seqEl.className = 'rp-cm-seq';

      const slotsEl = document.createElement('div');
      slotsEl.className = 'rp-cm-slots';

      const gridEl = document.createElement('div');
      gridEl.className = 'rp-cm-grid';

      const clearRow = document.createElement('div');
      clearRow.className = 'rp-cm-clear-row';
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'rp-mini-btn';
      clearBtn.textContent = tr('rp_clear', lang === 'en' ? 'Clear' : '清空重选');
      clearRow.appendChild(clearBtn);

      const syncSlots = () => {
        slotsEl.innerHTML = '';
        for (let i = 0; i < length; i++) {
          const s = document.createElement('span');
          const c = local.picked[i];
          if (c && COLOUR_META[c]) {
            s.className = 'rp-cm-slot is-filled';
            s.style.background = COLOUR_META[c].hex;
            s.textContent = COLOUR_META[c].sym;
          } else {
            s.className = 'rp-cm-slot';
            s.textContent = String(i + 1);
          }
          slotsEl.appendChild(s);
        }
      };

      palette.forEach((c) => {
        const meta = COLOUR_META[c] || { hex: '#64748b', sym: '●', zh: c, en: c };
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-cm-btn';
        b.style.background = meta.hex;
        b.textContent = `${meta.sym} ${window._pick(meta.zh, meta.en)}`;
        bindInstantPress(b, () => {
          if (!local || local.locked || local.picked.length >= length) return;
          playTapFeedback();
          local.picked.push(c);
          syncSlots();
          if (local.picked.length >= length) {
            local.locked = true;
            gridEl.querySelectorAll('button').forEach((btn) => { btn.disabled = true; });
            clearBtn.disabled = true;
            hintEl.textContent = tr('rp_submitted_wait', lang === 'en' ? 'Submitted! Waiting for others...' : '已提交，等待其他玩家…');
            sendMove({ type: 'answer', value: local.picked.slice(), ms: getElapsedMs() });
          }
        });
        gridEl.appendChild(b);
      });

      bindInstantPress(clearBtn, () => {
        if (!local || local.locked) return;
        local.picked = [];
        syncSlots();
      });

      const showInput = () => {
        if (!local) return;
        seqEl.hidden = true;
        seqEl.innerHTML = '';
        slotsEl.hidden = false;
        gridEl.hidden = false;
        clearRow.hidden = false;
        hintEl.textContent = tr('rp_cm_tap_order', lang === 'en' ? 'Tap the colours in order!' : '按刚才的顺序点击颜色！');
        syncSlots();
      };

      const remToHide = Math.max(0, showMs - serverElapsedNow);
      if (Array.isArray(ch.sequence) && remToHide > 0) {
        hintEl.textContent = tr('rp_cm_memorize', lang === 'en' ? 'Memorize the colour order!' : '记住颜色顺序！');
        seqEl.innerHTML = ch.sequence.map((c, idx) => {
          const meta = COLOUR_META[c] || { hex: '#64748b', sym: '●' };
          return `<span class="rp-cm-dot" style="background:${meta.hex}">${idx + 1}</span>`;
        }).join('');
        slotsEl.hidden = true;
        gridEl.hidden = true;
        clearRow.hidden = true;
        local.hideTimer = setTimeout(showInput, remToHide);
      } else {
        showInput();
      }

      arena.innerHTML = '';
      arena.appendChild(hintEl);
      arena.appendChild(seqEl);
      arena.appendChild(slotsEl);
      arena.appendChild(gridEl);
      arena.appendChild(clearRow);
      return;
    }

    if (type === 'oddout') {
      const size = ch.size || 5;
      const grid = Array.isArray(ch.grid) ? ch.grid : [];
      const normalSvg = oddTileSvg(ch.motif, ch.base);
      const oddSvg = oddTileSvg(ch.motif, ch.odd);
      const gridEl = document.createElement('div');
      gridEl.className = `rp-odd-grid is-size-${size}`;
      grid.forEach((cell, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-odd-btn';
        b.innerHTML = cell === 1 ? oddSvg : normalSvg;
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          local.locked = true;
          playTapFeedback();
          b.classList.add('is-picked');
          gridEl.querySelectorAll('button').forEach((btn) => { btn.disabled = true; });
          sendMove({ type: 'answer', value: idx, ms: getElapsedMs() });
        });
        gridEl.appendChild(b);
      });
      arena.innerHTML = '';
      arena.appendChild(gridEl);
      return;
    }

    if (type === 'quickcount') {
      const showMs = ch.showMs || 1500;
      const targetShape = ch.target || ch.shape || 'circle';
      const shapeMeta = SHAPE_NAMES[targetShape] || { zh: '目标图形', en: 'target shapes' };
      const promptEl = document.createElement('div');
      promptEl.className = 'rp-qc-prompt';
      promptEl.innerHTML = `${renderShapeSvg(targetShape, ch.color || '#3b82f6')}<span>${
        window._pick('数一数有几个%s', 'Count the %s').replace('%s', window._pick(shapeMeta.zh, shapeMeta.en))
      }</span>`;

      const stage = document.createElement('div');
      stage.className = 'rp-qc-stage';

      const optsGrid = document.createElement('div');
      optsGrid.className = 'rp-opts-2x2';
      (ch.options || []).forEach((optVal, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `rp-opt-btn opt-${idx}`;
        b.textContent = String(optVal);
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          local.locked = true;
          playTapFeedback();
          optsGrid.querySelectorAll('button').forEach((btn, i) => {
            btn.disabled = true;
            btn.classList.toggle('is-selected', i === idx);
            btn.classList.toggle('is-dimmed', i !== idx);
          });
          sendMove({ type: 'answer', value: idx, ms: getElapsedMs() });
        });
        optsGrid.appendChild(b);
      });

      const hideShapes = () => {
        stage.innerHTML = `<div class="rp-qc-hidden-msg">${
          window._pick('选出刚才有几个%s！', 'Pick how many %s appeared!').replace('%s', window._pick(shapeMeta.zh, shapeMeta.en))
        }</div>`;
      };

      const remToHide = Math.max(0, showMs - serverElapsedNow);
      if (Array.isArray(ch.items) && remToHide > 0) {
        stage.innerHTML = ch.items.map((it) =>
          `<div class="rp-qc-item" style="left:${it.x}%;top:${it.y}%">${renderShapeSvg(it.shape, it.color)}</div>`
        ).join('');
        local.hideTimer = setTimeout(hideShapes, remToHide);
      } else {
        hideShapes();
      }

      arena.innerHTML = '';
      arena.appendChild(promptEl);
      arena.appendChild(stage);
      arena.appendChild(optsGrid);
      return;
    }

    if (type === 'mentalmaths') {
      const expr = document.createElement('div');
      expr.className = 'rp-math-expr';
      expr.textContent = ch.prompt || '';

      const optsGrid = document.createElement('div');
      optsGrid.className = 'rp-opts-2x2';
      (ch.options || []).forEach((optVal, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `rp-opt-btn opt-${idx}`;
        b.textContent = String(optVal);
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          local.locked = true;
          playTapFeedback();
          optsGrid.querySelectorAll('button').forEach((btn, i) => {
            btn.disabled = true;
            btn.classList.toggle('is-selected', i === idx);
            btn.classList.toggle('is-dimmed', i !== idx);
          });
          sendMove({ type: 'answer', value: idx, ms: getElapsedMs() });
        });
        optsGrid.appendChild(b);
      });

      arena.innerHTML = '';
      arena.appendChild(expr);
      arena.appendChild(optsGrid);
      return;
    }

    if (type === 'numberorder') {
      const nums = Array.isArray(ch.numbers) ? ch.numbers : [1, 2, 3, 4, 5, 6, 7, 8, 9];
      const sorted = nums.slice().sort((a, b) => a - b);
      local.step = 0;

      const hint = document.createElement('div');
      hint.className = 'rp-no-hint';
      const nextLabel = tr('rp_no_next', lang === 'en' ? 'Next:' : '下一个:');
      hint.textContent = `${nextLabel} ${sorted[0]}`;

      const gridEl = document.createElement('div');
      gridEl.className = 'rp-no-grid';
      nums.forEach((num) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-no-btn';
        b.textContent = String(num);
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          if (num === sorted[local.step]) {
            if (window.GNSfx && typeof window.GNSfx.play === 'function') {
              window.GNSfx.play('tap', { pitch: 0.85 + (local.step + 1) * 0.06 });
            }
            if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
              try { window.GNHaptics.play('tick'); } catch (err) {}
            }
            b.classList.add('is-done');
            b.disabled = true;
            local.step += 1;
            if (local.step >= sorted.length) {
              local.locked = true;
              hint.textContent = tr('rp_submitted_short', lang === 'en' ? 'Submitted!' : '完成！');
              sendMove({ type: 'answer', value: sorted.slice(), ms: getElapsedMs() });
            } else {
              hint.textContent = `${nextLabel} ${sorted[local.step]}`;
            }
          } else {
            if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('wrong');
            if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
              try { window.GNHaptics.play('invalid'); } catch (err) {}
            }
            b.classList.add('is-wrong');
            setTimeout(() => { b.classList.remove('is-wrong'); }, 220);
          }
        });
        gridEl.appendChild(b);
      });

      arena.innerHTML = '';
      arena.appendChild(hint);
      arena.appendChild(gridEl);
      return;
    }

    if (type === 'arrow') {
      const isRev = Boolean(ch.reverse);
      const dir = ch.dir || 'up';

      const stage = document.createElement('div');
      stage.className = 'rp-arrow-stage';
      const badgeHtml = `
        <span class="rp-arrow-badge ${isRev ? 'is-reverse' : 'is-normal'}">
          ${isRev
            ? tr('rp_arrow_opposite', lang === 'en' ? 'RED = TAP OPPOSITE!' : '红箭头 = 点反方向！')
            : tr('rp_arrow_same', lang === 'en' ? 'Tap matching direction' : '点相同方向')}
        </span>`;
      const arrowBoxHtml = ch.pos
        ? `<div class="rp-arrow-field"><div class="rp-arrow-box ${isRev ? 'is-reverse' : 'is-normal'}" style="left:${ch.pos.x}%;top:${ch.pos.y}%">${DIR_ARROW_SVG[dir] || ''}</div></div>`
        : `<div class="rp-arrow-box ${isRev ? 'is-reverse' : 'is-normal'}">${DIR_ARROW_SVG[dir] || ''}</div>`;
      stage.innerHTML = badgeHtml + arrowBoxHtml;

      const dpad = document.createElement('div');
      dpad.className = 'rp-dpad';
      ['up', 'left', 'down', 'right'].forEach((d) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `rp-dir-btn is-${d}`;
        b.setAttribute('aria-label', d);
        b.innerHTML = DIR_ARROW_SVG[d];
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          local.locked = true;
          playTapFeedback();
          dpad.querySelectorAll('button').forEach((btn) => { btn.disabled = true; });
          b.classList.add('is-selected');
          sendMove({ type: 'answer', value: d, ms: getElapsedMs() });
        });
        dpad.appendChild(b);
      });

      arena.innerHTML = '';
      arena.appendChild(stage);
      arena.appendChild(dpad);
      return;
    }

    if (type === 'stroop') {
      const modeInk = ch.mode !== 'meaning';
      const headEl = document.createElement('div');
      headEl.className = 'rp-stroop-head';
      headEl.textContent = modeInk
        ? tr('rp_stroop_ink', lang === 'en' ? 'Tap the INK colour!' : '选【字的颜色】！')
        : tr('rp_stroop_meaning', lang === 'en' ? 'Tap the WORD meaning!' : '选【字的意思】！');

      const wordMeta = COLOUR_META[ch.word] || { zh: ch.word, en: ch.word };
      const inkMeta = COLOUR_META[ch.ink] || { hex: '#1c1b19' };
      const cardEl = document.createElement('div');
      cardEl.className = 'rp-stroop-card';
      cardEl.style.color = inkMeta.hex;
      cardEl.textContent = window._pick(wordMeta.zh, wordMeta.en).toUpperCase();

      const optsGrid = document.createElement('div');
      optsGrid.className = 'rp-opts-2x2';
      (ch.options || []).forEach((col, idx) => {
        const meta = COLOUR_META[col] || { hex: '#64748b', sym: '●', zh: col, en: col };
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-stroop-btn';
        b.style.background = meta.hex;
        b.textContent = `${meta.sym} ${window._pick(meta.zh, meta.en)}`;
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          local.locked = true;
          playTapFeedback();
          optsGrid.querySelectorAll('button').forEach((btn, i) => {
            btn.disabled = true;
            btn.classList.toggle('is-selected', i === idx);
            btn.classList.toggle('is-dimmed', i !== idx);
          });
          sendMove({ type: 'answer', value: idx, ms: getElapsedMs() });
        });
        optsGrid.appendChild(b);
      });

      arena.innerHTML = '';
      arena.appendChild(headEl);
      arena.appendChild(cardEl);
      arena.appendChild(optsGrid);
      return;
    }

    if (type === 'stopwatch') {
      const targetMs = ch.targetMs || 3000;
      const showMs = ch.showMs || 1000;

      const targetEl = document.createElement('div');
      targetEl.className = 'rp-sw-target';
      targetEl.textContent = `${tr('rp_sw_target', lang === 'en' ? 'Target:' : '目标时间:')} ${(targetMs / 1000).toFixed(2)}s`;

      const dispEl = document.createElement('div');
      dispEl.className = 'rp-sw-display';
      dispEl.textContent = '0.00s';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rp-sw-btn';
      btn.textContent = tr('rp_sw_tap', lang === 'en' ? 'STOP AT TARGET!' : '到了就点！');

      const tickClock = () => {
        if (!local || local.locked) return;
        const elapsed = Math.max(0, Math.round(performance.now() - local.startPerf));
        if (elapsed < showMs) {
          dispEl.textContent = `${(elapsed / 1000).toFixed(2)}s`;
          local.rafId = requestAnimationFrame(tickClock);
        } else {
          dispEl.textContent = '?.??s';
        }
      };
      local.rafId = requestAnimationFrame(tickClock);

      bindInstantPress(btn, () => {
        if (!local || local.locked) return;
        local.locked = true;
        if (local.rafId) cancelAnimationFrame(local.rafId);
        const elapsed = getElapsedMs();
        const diff = Math.abs(elapsed - targetMs);
        playTapFeedback();
        btn.disabled = true;
        btn.classList.add('is-done');
        btn.textContent = tr('rp_waiting_others', lang === 'en' ? 'Waiting for others...' : '等待其他玩家…');
        dispEl.textContent = `${(elapsed / 1000).toFixed(2)}s (±${diff}ms)`;
        sendMove({ type: 'answer', value: elapsed, ms: elapsed });
      });

      arena.innerHTML = '';
      arena.appendChild(targetEl);
      arena.appendChild(dispEl);
      arena.appendChild(btn);
      return;
    }

    if (type === 'biggest') {
      const hintEl = document.createElement('div');
      hintEl.className = 'rp-cm-hint';
      hintEl.textContent = tr('rp_big_hint', lang === 'en' ? 'Tap the largest value!' : '选出数值最大的一项！');

      const gridEl = document.createElement('div');
      gridEl.className = 'rp-big-grid';
      (ch.cards || []).forEach((card, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `rp-big-btn sz-${card.size ?? 2}`;
        b.textContent = card.label;
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          local.locked = true;
          playTapFeedback();
          gridEl.querySelectorAll('button').forEach((btn, i) => {
            btn.disabled = true;
            btn.classList.toggle('is-selected', i === idx);
          });
          sendMove({ type: 'answer', value: idx, ms: getElapsedMs() });
        });
        gridEl.appendChild(b);
      });

      arena.innerHTML = '';
      arena.appendChild(hintEl);
      arena.appendChild(gridEl);
      return;
    }

    if (type === 'whack') {
      const schedule = Array.isArray(ch.schedule) ? ch.schedule : [];
      let totalMoles = 0;
      for (let i = 0; i < schedule.length; i++) {
        if (schedule[i].kind === 'mole') totalMoles += 1;
      }
      local.hits = [];
      local.hitSet = new Set();
      local.score = 0;
      local.molesHit = 0;
      local.holePop = {};

      const barEl = document.createElement('div');
      barEl.className = 'rp-whack-bar';
      const scoreSpan = document.createElement('span');
      scoreSpan.textContent = `${tr('rp_whack_score', lang === 'en' ? 'Score:' : '得分:')} 0`;
      const hintSpan = document.createElement('span');
      hintSpan.textContent = tr('rp_whack_tip', lang === 'en' ? 'Mole +1 · Bomb -2' : '地鼠 +1 · 炸弹 -2');
      barEl.appendChild(scoreSpan);
      barEl.appendChild(hintSpan);

      const gridEl = document.createElement('div');
      gridEl.className = 'rp-whack-grid';
      const holeEls = [];

      const submitWhack = () => {
        if (!local || local.locked) return;
        local.locked = true;
        if (local.whackTimer) clearInterval(local.whackTimer);
        if (local.tapTimer) clearTimeout(local.tapTimer);
        holeEls.forEach((h) => { h.disabled = true; });
        hintSpan.textContent = tr('rp_submitted_short', lang === 'en' ? 'Submitted!' : '已提交！');
        sendMove({ type: 'answer', value: local.hits.slice(), ms: getElapsedMs() });
      };

      const findActiveEvent = (holeIdx, elapsed) => {
        for (let i = 0; i < schedule.length; i++) {
          const ev = schedule[i];
          if (ev.hole === holeIdx && !local.hitSet.has(i) && elapsed >= ev.at - 100 && elapsed <= ev.until + 100) {
            return { idx: i, ev };
          }
        }
        return null;
      };

      const refreshHoles = () => {
        if (!local || local.locked) return;
        const elapsed = getElapsedMs();
        for (let h = 0; h < 9; h++) {
          const btn = holeEls[h];
          let active = null;
          for (let i = 0; i < schedule.length; i++) {
            const ev = schedule[i];
            if (ev.hole === h && !local.hitSet.has(i) && elapsed >= ev.at && elapsed <= ev.until) {
              active = ev;
              break;
            }
          }
          btn.classList.toggle('has-mole', Boolean(active && active.kind === 'mole'));
          btn.classList.toggle('has-bomb', Boolean(active && active.kind === 'bomb'));
          let html = active
            ? (active.kind === 'mole' ? renderMoleSvg() : gi('bomb'))
            : '';
          const pop = local.holePop[h];
          if (pop && elapsed < pop.until) {
            html += `<span class="rp-whack-pop ${pop.plus ? 'is-plus' : 'is-minus'}">${pop.txt}</span>`;
          }
          btn.innerHTML = html;
        }
      };

      for (let h = 0; h < 9; h++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-whack-hole';
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          const elapsed = getElapsedMs();
          const match = findActiveEvent(h, elapsed);
          if (!match) return;
          local.hitSet.add(match.idx);
          local.hits.push([match.idx, elapsed]);
          if (match.ev.kind === 'mole') {
            local.score += 1;
            local.molesHit += 1;
            local.holePop[h] = { txt: '+1', plus: true, until: elapsed + 420 };
            if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('score');
          } else {
            local.score = Math.max(0, local.score - 2);
            local.holePop[h] = { txt: '-2', plus: false, until: elapsed + 480 };
            if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('wrong');
          }
          scoreSpan.textContent = `${tr('rp_whack_score', lang === 'en' ? 'Score:' : '得分:')} ${local.score}`;
          refreshHoles();
          if (totalMoles > 0 && local.molesHit >= totalMoles) {
            submitWhack();
          }
        });
        holeEls.push(b);
        gridEl.appendChild(b);
      }

      refreshHoles();
      local.whackTimer = setInterval(refreshHoles, 45);
      const submitIn = Math.max(80, remDeadline - 240);
      local.tapTimer = setTimeout(submitWhack, submitIn);

      arena.innerHTML = '';
      arena.appendChild(barEl);
      arena.appendChild(gridEl);
      return;
    }

    if (type === 'twins') {
      const items = Array.isArray(ch.items) ? ch.items : [];
      local.firstIdx = null;
      const hintEl = document.createElement('div');
      hintEl.className = 'rp-cm-hint';
      hintEl.textContent = tr('rp_twins_hint', lang === 'en' ? 'Tap the two matching icons!' : '点击两个完全相同的图案！');

      const gridEl = document.createElement('div');
      gridEl.className = 'rp-twins-grid' + (items.length >= 20 ? ' is-20' : '');
      const btns = [];
      items.forEach((iconName, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-twin-btn';
        b.innerHTML = gi(iconName) || iconName;
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          playTapFeedback();
          if (local.firstIdx === idx) {
            local.firstIdx = null;
            b.classList.remove('is-picked');
            return;
          }
          if (local.firstIdx === null) {
            local.firstIdx = idx;
            b.classList.add('is-picked');
            return;
          }
          const pair = [local.firstIdx, idx];
          local.locked = true;
          b.classList.add('is-picked');
          btns.forEach((btn) => { btn.disabled = true; });
          sendMove({ type: 'answer', value: pair, ms: getElapsedMs() });
        });
        btns.push(b);
        gridEl.appendChild(b);
      });

      arena.innerHTML = '';
      arena.appendChild(hintEl);
      arena.appendChild(gridEl);
      return;
    }

    if (type === 'missing') {
      const showMs = ch.showMs || 1800;
      const hintEl = document.createElement('div');
      hintEl.className = 'rp-cm-hint';

      const stageEl = document.createElement('div');
      stageEl.className = 'rp-miss-stage';

      const optsGrid = document.createElement('div');
      optsGrid.className = 'rp-opts-2x2';
      (ch.options || []).forEach((iconName, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-miss-opt-btn';
        b.innerHTML = gi(iconName) || iconName;
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          local.locked = true;
          playTapFeedback();
          optsGrid.querySelectorAll('button').forEach((btn, i) => {
            btn.disabled = true;
            btn.classList.toggle('is-selected', i === idx);
            btn.classList.toggle('is-dimmed', i !== idx);
          });
          sendMove({ type: 'answer', value: idx, ms: getElapsedMs() });
        });
        optsGrid.appendChild(b);
      });

      const showAfter = () => {
        if (!local) return;
        hintEl.textContent = tr('rp_miss_pick', lang === 'en' ? 'Which icon vanished?' : '少了哪一个图案？');
        stageEl.innerHTML = (ch.after || []).map((ic) => `<span class="rp-miss-item">${gi(ic) || ic}</span>`).join('');
        optsGrid.hidden = false;
      };

      const remToHide = Math.max(0, showMs - serverElapsedNow);
      if (Array.isArray(ch.before) && remToHide > 0) {
        hintEl.textContent = tr('rp_miss_memorize', lang === 'en' ? 'Memorize all icons!' : '记住这些图案！');
        stageEl.innerHTML = ch.before.map((ic) => `<span class="rp-miss-item">${gi(ic) || ic}</span>`).join('');
        optsGrid.hidden = true;
        local.hideTimer = setTimeout(showAfter, remToHide);
      } else {
        showAfter();
      }

      arena.innerHTML = '';
      arena.appendChild(hintEl);
      arena.appendChild(stageEl);
      arena.appendChild(optsGrid);
      return;
    }

    if (type === 'rps') {
      const goal = ch.goal || 'win';
      const opp = ch.opp || 'rock';
      const badgeTxt = goal === 'win'
        ? tr('rp_rps_win', lang === 'en' ? 'Play to WIN!' : '出拳：要赢它！')
        : (goal === 'lose'
          ? tr('rp_rps_lose', lang === 'en' ? 'Play to LOSE!' : '出拳：要输给它！')
          : tr('rp_rps_draw', lang === 'en' ? 'Play to DRAW!' : '出拳：要平手！'));

      const stage = document.createElement('div');
      stage.className = 'rp-rps-stage';
      stage.innerHTML = `
        <span class="rp-rps-badge is-${goal}">${badgeTxt}</span>
        <div class="rp-rps-opp">${renderRpsHandSvg(opp)}</div>
      `;

      const row = document.createElement('div');
      row.className = 'rp-rps-row';
      (ch.options || ['rock', 'scissors', 'paper']).forEach((mv, idx) => {
        const m = RPS_META[mv] || { zh: mv, en: mv };
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-rps-btn';
        b.innerHTML = `${renderRpsHandSvg(mv)}<span>${window._pick(m.zh, m.en)}</span>`;
        bindInstantPress(b, () => {
          if (!local || local.locked) return;
          local.locked = true;
          playTapFeedback();
          row.querySelectorAll('button').forEach((btn, i) => {
            btn.disabled = true;
            btn.classList.toggle('is-selected', i === idx);
            btn.classList.toggle('is-dimmed', i !== idx);
          });
          sendMove({ type: 'answer', value: idx, ms: getElapsedMs() });
        });
        row.appendChild(b);
      });

      arena.innerHTML = '';
      arena.appendChild(stage);
      arena.appendChild(row);
      return;
    }

    if (type === 'moredots') {
      const hintEl = document.createElement('div');
      hintEl.className = 'rp-cm-hint';
      hintEl.textContent = tr('rp_md_hint', lang === 'en' ? 'Tap the side with MORE dots!' : '点击圆点更多的一边！');

      const grid = document.createElement('div');
      grid.className = 'rp-md-grid';

      const renderDotsField = (dots, sideColor) => {
        if (!Array.isArray(dots)) return '<span class="rp-md-hidden">?</span>';
        const circles = dots.map((d) =>
          `<circle cx="${d.x}" cy="${d.y}" r="${(d.r * 0.55).toFixed(2)}" fill="${sideColor}"/>`
        ).join('');
        return `<svg class="rp-md-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">${circles}</svg>`;
      };

      const leftBtn = document.createElement('button');
      leftBtn.type = 'button';
      leftBtn.className = 'rp-md-field';
      const rightBtn = document.createElement('button');
      rightBtn.type = 'button';
      rightBtn.className = 'rp-md-field';

      const pickSide = (sideIdx) => {
        if (!local || local.locked) return;
        local.locked = true;
        playTapFeedback();
        leftBtn.disabled = true;
        rightBtn.disabled = true;
        leftBtn.classList.toggle('is-selected', sideIdx === 0);
        leftBtn.classList.toggle('is-dimmed', sideIdx !== 0);
        rightBtn.classList.toggle('is-selected', sideIdx === 1);
        rightBtn.classList.toggle('is-dimmed', sideIdx !== 1);
        sendMove({ type: 'answer', value: sideIdx, ms: getElapsedMs() });
      };

      bindInstantPress(leftBtn, () => pickSide(0));
      bindInstantPress(rightBtn, () => pickSide(1));

      const showMs = ch.showMs;
      const remToHide = showMs ? Math.max(0, showMs - serverElapsedNow) : Infinity;
      if (Array.isArray(ch.left) && Array.isArray(ch.right) && remToHide > 0) {
        leftBtn.innerHTML = renderDotsField(ch.left, '#3b82f6');
        rightBtn.innerHTML = renderDotsField(ch.right, '#e5484d');
        if (showMs && remToHide < Infinity) {
          local.hideTimer = setTimeout(() => {
            if (!local) return;
            leftBtn.innerHTML = '<span class="rp-md-hidden">?</span>';
            rightBtn.innerHTML = '<span class="rp-md-hidden">?</span>';
          }, remToHide);
        }
      } else {
        leftBtn.innerHTML = '<span class="rp-md-hidden">?</span>';
        rightBtn.innerHTML = '<span class="rp-md-hidden">?</span>';
      }

      grid.appendChild(leftBtn);
      grid.appendChild(rightBtn);
      arena.innerHTML = '';
      arena.appendChild(hintEl);
      arena.appendChild(grid);
    }
  }

  function formatRevealAnswerText(state, lang) {
    const ch = state.challenge || {};
    const ans = state.answer || {};
    const type = state.challengeType || ch.type;
    if (type === 'tapfrenzy') return tr('rp_ans_tap', lang === 'en' ? 'Most taps wins the round!' : '点击次数最多者排名第一！');
    if (type === 'gogreen') return `${tr('rp_ans_delay', lang === 'en' ? 'Green delay:' : '变绿延迟:')} ${((ans.delayMs || ch.delayMs || 0) / 1000).toFixed(2)}s`;
    if (type === 'colourmemory' && Array.isArray(ans.sequence)) {
      const dots = ans.sequence.map((c) => (COLOUR_META[c] ? COLOUR_META[c].sym + window._pick(COLOUR_META[c].zh, COLOUR_META[c].en) : c)).join(' → ');
      return `${tr('rp_ans_label', lang === 'en' ? 'Answer:' : '正确答案:')} ${dots}`;
    }
    if (type === 'oddout') return `#${(ans.oddIndex ?? 0) + 1}`;
    if (type === 'quickcount') return `${tr('rp_ans_count', lang === 'en' ? 'Target count:' : '目标数量:')} ${ans.count}`;
    if (type === 'mentalmaths') return `${ch.prompt || ''} → ${ans.answerVal}`;
    if (type === 'numberorder') {
      return Array.isArray(ans.sequence) && ans.sequence.some((x) => x > 9)
        ? `${tr('rp_ans_label', lang === 'en' ? 'Order:' : '正确顺序:')} ${ans.sequence.join(' → ')}`
        : tr('rp_ans_order', lang === 'en' ? 'Fastest 1 to 9 wins!' : '最快完成 1 → 9 获胜！');
    }
    if (type === 'arrow') {
      const dirLabel = { up: '↑', down: '↓', left: '←', right: '→' }[ans.correctDir] || ans.correctDir;
      return `${tr('rp_ans_label', lang === 'en' ? 'Answer:' : '正确答案:')} ${dirLabel}`;
    }
    if (type === 'stroop') {
      const m = COLOUR_META[ans.target] || { sym: '', zh: ans.target, en: ans.target };
      return `${tr('rp_ans_label', lang === 'en' ? 'Answer:' : '正确答案:')} ${m.sym} ${window._pick(m.zh, m.en)}`;
    }
    if (type === 'stopwatch') {
      return `${tr('rp_sw_target', lang === 'en' ? 'Target:' : '目标时间:')} ${((ans.targetMs || ch.targetMs || 0) / 1000).toFixed(2)}s`;
    }
    if (type === 'biggest') {
      return `${tr('rp_ans_label', lang === 'en' ? 'Largest:' : '最大数值:')} ${ans.maxLabel || ''}`;
    }
    if (type === 'whack') {
      return tr('rp_ans_whack', lang === 'en' ? 'Highest mole score wins!' : '打地鼠得分最高者排名第一！');
    }
    if (type === 'twins') {
      const pair = Array.isArray(ans.pair) ? ans.pair : [0, 1];
      return `${tr('rp_ans_twins', lang === 'en' ? 'Twins:' : '双胞胎位置:')} #${pair[0] + 1}, #${pair[1] + 1}`;
    }
    if (type === 'missing') {
      return tr('rp_ans_missing', lang === 'en' ? 'Vanished icon:' : '消失的图案:');
    }
    if (type === 'rps') {
      const m = RPS_META[ans.correctMove] || { zh: ans.correctMove, en: ans.correctMove };
      return `${tr('rp_ans_label', lang === 'en' ? 'Answer:' : '正确答案:')} ${window._pick(m.zh, m.en)}`;
    }
    if (type === 'moredots') {
      const sideTxt = ans.side === 0
        ? tr('rp_side_left', lang === 'en' ? 'Left' : '左边')
        : tr('rp_side_right', lang === 'en' ? 'Right' : '右边');
      return `${sideTxt} (${ans.leftCount} vs ${ans.rightCount})`;
    }
    return '';
  }

  function renderRevealArena(arena, state, playerIndex, lang) {
    const n = state.playerCount || 0;
    const type = state.challengeType;
    const ch = state.challenge || {};
    const ans = state.answer || {};
    const ansBanner = document.createElement('div');
    ansBanner.className = 'rp-reveal-answer';

    if (type === 'oddout' && ch.motif) {
      const normalLabel = tr('rp_odd_normal', lang === 'en' ? 'Normal' : '常规');
      const oddLabel = tr('rp_odd_diff', lang === 'en' ? 'Odd' : '不同');
      ansBanner.innerHTML = `
        <div class="rp-odd-reveal-pair">
          <span class="rp-odd-reveal-chip">${oddTileSvg(ch.motif, ch.base)}<span>${normalLabel}</span></span>
          <span>→</span>
          <span class="rp-odd-reveal-chip">${oddTileSvg(ch.motif, ch.odd)}<span>${oddLabel} #${(ans.oddIndex ?? 0) + 1}</span></span>
        </div>
      `;
    } else if (type === 'twins' && ans.icon) {
      ansBanner.innerHTML = `${gi(ans.icon)} <span>${formatRevealAnswerText(state, lang)}</span>`;
    } else if (type === 'missing' && ans.vanished) {
      ansBanner.innerHTML = `<span>${formatRevealAnswerText(state, lang)}</span> ${gi(ans.vanished)}`;
    } else {
      ansBanner.textContent = formatRevealAnswerText(state, lang);
    }

    const rows = [];
    for (let p = 0; p < n; p++) {
      const res = state.results && state.results[p];
      const pts = (state.roundPoints && state.roundPoints[p]) || 0;
      const rk = state.roundRanks && state.roundRanks[p];
      rows.push({ p, res, pts, rk });
    }
    rows.sort((a, b) => {
      if (a.rk && b.rk) return a.rk - b.rk;
      if (a.rk) return -1;
      if (b.rk) return 1;
      return a.p - b.p;
    });

    const listEl = document.createElement('div');
    listEl.className = 'rp-reveal-list';

    rows.forEach(({ p, res, pts, rk }) => {
      const row = document.createElement('div');
      row.className = 'rp-reveal-row' + (p === playerIndex ? ' is-me' : '');

      let statTxt = '';
      if (!res) {
        statTxt = tr('rp_stat_timeout', lang === 'en' ? 'No answer' : '未完成');
      } else if (res.early) {
        statTxt = tr('rp_stat_early', lang === 'en' ? 'Early!' : '抢跑');
      } else if (!res.correct) {
        statTxt = type === 'stopwatch' && typeof res.diff === 'number'
          ? `${tr('rp_stat_wrong', lang === 'en' ? 'Wrong' : '答错')} (±${res.diff}ms)`
          : tr('rp_stat_wrong', lang === 'en' ? 'Wrong' : '答错');
      } else if (type === 'tapfrenzy') {
        statTxt = `${res.count} ${tr('rp_taps_unit', lang === 'en' ? 'taps' : '次')}`;
      } else if (type === 'whack') {
        statTxt = `${res.count} ${tr('rp_pts_unit', lang === 'en' ? 'pts' : '分')}`;
      } else if (type === 'stopwatch') {
        const sec = ((Number(res.value) || 0) / 1000).toFixed(2);
        statTxt = `${sec}s (±${res.diff}ms)`;
      } else {
        statTxt = `${res.ms} ms`;
      }

      const rankIcon = rk >= 1 && rk <= 3 ? gi('medal' + rk) : rk ? `#${rk}` : '—';
      row.innerHTML = `
        <div class="rp-reveal-left">
          <span class="rp-reveal-rank">${rankIcon}</span>
          <span class="rp-reveal-avatar"></span>
          <span class="rp-reveal-name"></span>
        </div>
        <div class="rp-reveal-right">
          <span class="rp-reveal-stat">${statTxt}</span>
          <span class="rp-reveal-pts ${pts === 0 ? 'is-zero' : ''}">${pts > 0 ? '+' + pts : '+0'}</span>
        </div>
      `;
      setAvatar(row.querySelector('.rp-reveal-avatar'), getPlayerAvatar(p), '', { index: p, name: getPlayerLabel(p) });
      row.querySelector('.rp-reveal-name').textContent = getPlayerLabel(p);
      listEl.appendChild(row);
    });

    arena.innerHTML = '';
    arena.appendChild(ansBanner);
    arena.appendChild(listEl);
  }

  function renderOver(container, state, playerIndex, lang) {
    clearAllTimers();
    const ranking = Array.isArray(state.ranking) ? state.ranking : [];
    const wrap = document.createElement('div');
    wrap.className = 'rp-wrap';
    wrap.dataset.view = 'over';
    applyLayout(wrap, container);

    const card = document.createElement('div');
    card.className = 'rp-over-card';
    card.innerHTML = `<h3 class="rp-over-title">${tr('rp_final_ranking', lang === 'en' ? 'Final Standings' : '最终排行榜')}</h3>`;

    const listEl = document.createElement('div');
    listEl.className = 'rp-reveal-list';
    ranking.forEach((row, idx) => {
      const el = document.createElement('div');
      el.className = 'rp-reveal-row' + (row.player === playerIndex ? ' is-me' : '');
      const icon = idx === 0 ? gi('trophy') : idx <= 2 ? gi('medal' + (idx + 1)) : `#${idx + 1}`;
      const avgTxt = row.avgTimeMs ? `${(row.avgTimeMs / 1000).toFixed(2)}s` : '—';
      el.innerHTML = `
        <div class="rp-reveal-left">
          <span class="rp-reveal-rank">${icon}</span>
          <span class="rp-reveal-avatar"></span>
          <span class="rp-reveal-name"></span>
        </div>
        <div class="rp-reveal-right">
          <span class="rp-reveal-stat">${row.correctCount}/${state.totalRounds || 10} · ${avgTxt}</span>
          <span class="rp-reveal-pts">${row.score}</span>
        </div>
      `;
      setAvatar(el.querySelector('.rp-reveal-avatar'), getPlayerAvatar(row.player), '', { index: row.player, name: getPlayerLabel(row.player) });
      el.querySelector('.rp-reveal-name').textContent = getPlayerLabel(row.player);
      listEl.appendChild(el);
    });
    card.appendChild(listEl);
    wrap.appendChild(card);

    container.innerHTML = '';
    container.appendChild(wrap);
  }

  function render(state, container, playerIndex) {
    ensureStyles();
    const isSpectator = !(typeof playerIndex === 'number' && playerIndex >= 0);

    if (!resizeBound) {
      resizeBound = true;
      window.addEventListener('resize', () => {
        const w = document.querySelector('.rp-wrap');
        if (w) applyLayout(w, w.parentElement);
      });
    }

    const lang = currentLang();
    if (!state || state.phase === 'waiting') {
      clearAllTimers();
      lastRoundKey = null;
      lastPhase = 'waiting';
      hasRendered = false;
      container.innerHTML = `<div class="rp-wrap" data-view="waiting"><div class="rp-arena-card"><div class="rp-play-status">${tr('waiting_start', lang === 'en' ? 'Waiting for game to start...' : '等待开始游戏…')}</div></div></div>`;
      const waitWrap = container.querySelector('.rp-wrap');
      if (waitWrap) applyLayout(waitWrap, container);
      return;
    }

    if (state.phase === 'over' || state.winner != null) {
      lastPhase = 'over';
      hasRendered = true;
      renderOver(container, state, playerIndex, lang);
      return;
    }

    const isFirstRender = !hasRendered;
    hasRendered = true;

    let wrap = container.querySelector('.rp-wrap[data-view="play"]');
    if (!wrap) {
      wrap = buildSkeleton(container);
      prevSubmitted = [];
      prevScores = {};
      prevRanks = {};
    }
    activeState = state;
    applyLayout(wrap, container);

    const curR = state.currentRound || (state.roundIndex || 0) + 1;
    const totalR = state.totalRounds || 10;
    const type = state.challengeType || (state.challenge && state.challenge.type) || 'tapfrenzy';
    const meta = CHALLENGE_META[type] || CHALLENGE_META.tapfrenzy;
    const roundKey = `${curR}:${state.roundIndex || 0}:${type}`;
    const isNewRound = roundKey !== lastRoundKey;
    const isNewPhase = state.phase !== lastPhase || isNewRound;

    if (curR <= 1 && !state.isDouble) doubleAnnounced = false;

    const chipRound = wrap.querySelector('[data-role="chip-round"]');
    if (chipRound) chipRound.textContent = `${curR} / ${totalR}`;

    const chipChallenge = wrap.querySelector('[data-role="chip-challenge"]');
    if (chipChallenge) chipChallenge.innerHTML = `${gi(meta.icon)} ${window._pick(meta.zh, meta.en)}`;

    const chipDouble = wrap.querySelector('[data-role="chip-double"]');
    if (chipDouble) {
      chipDouble.hidden = !state.isDouble;
      if (state.isDouble) chipDouble.innerHTML = `${gi('boltpale')} ${tr('rp_double_short', lang === 'en' ? '2x Double' : '双倍')}`;
    }

    if (state.isDouble && state.phase === 'intro' && !doubleAnnounced) {
      doubleAnnounced = true;
      if (window.Motion && typeof window.Motion.announce === 'function') {
        window.Motion.announce(tr('rp_double_points', lang === 'en' ? 'Double Points!' : '双倍积分！'), { icon: '⚡', tone: 'warn' });
      }
    }

    const ranking = Array.isArray(state.ranking) ? state.ranking : [];
    const myRankIdx = ranking.findIndex((r) => r.player === playerIndex);
    const myScore = typeof playerIndex === 'number' && state.scores ? state.scores[playerIndex] || 0 : 0;
    const chipRank = wrap.querySelector('[data-role="chip-rank"]');
    if (chipRank) chipRank.textContent = `#${myRankIdx >= 0 ? myRankIdx + 1 : 1} · ${myScore}`;

    updateCountdown(wrap, state);

    // Only rebuild arena when round or phase changes (never mid-challenge!)
    const arena = wrap.querySelector('[data-role="arena"]');
    if (arena && isNewPhase) {
      if (state.phase === 'intro') {
        clearLocalTimers();
        renderIntroArena(arena, state, lang);
        if (!isFirstRender) {
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('tick');
          if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
            try { window.GNHaptics.play('tick'); } catch (e) {}
          }
        }
      } else if (state.phase === 'play') {
        renderPlayArena(arena, state, playerIndex, isSpectator, lang);
        if (!isFirstRender) {
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('tick', { pitch: 1.35 });
          if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
            try { window.GNHaptics.play('tick'); } catch (e) {}
          }
        }
      } else if (state.phase === 'reveal') {
        clearLocalTimers();
        renderRevealArena(arena, state, playerIndex, lang);
        if (!isFirstRender && !isSpectator && typeof playerIndex === 'number' && playerIndex >= 0) {
          const myRes = state.results && state.results[playerIndex];
          const myPts = (state.roundPoints && state.roundPoints[playerIndex]) || 0;
          if (myRes && myRes.correct && myPts > 0) {
            if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('score');
            if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
              try { window.GNHaptics.play('card'); } catch (e) {}
            }
          } else {
            if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('wrong');
            if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
              try { window.GNHaptics.play('invalid'); } catch (e) {}
            }
          }
        }
      }
    }

    // Update submitted strip in place
    const strip = wrap.querySelector('[data-role="submitted-strip"]');
    const n = state.playerCount || 0;
    if (strip) {
      while (strip.children.length > n) strip.lastElementChild.remove();
      while (strip.children.length < n) {
        const b = document.createElement('div');
        b.className = 'rp-sub-bubble';
        b.innerHTML = `<div class="rp-sub-circle"><span class="rp-sub-avatar"></span><span class="rp-sub-tick">✓</span></div><span class="rp-sub-name"></span>`;
        strip.appendChild(b);
      }
      for (let p = 0; p < n; p++) {
        const b = strip.children[p];
        const done = Boolean(state.submitted && state.submitted[p]);
        const wasDone = !isNewRound && Boolean(prevSubmitted[p]);
        setAvatar(b.querySelector('.rp-sub-circle > span'), getPlayerAvatar(p), 'fill', { index: p, name: getPlayerLabel(p) });
        b.querySelector('.rp-sub-name').textContent = getPlayerLabel(p);
        b.classList.toggle('is-done', done);
        if (done && !wasDone && !isNewRound && window.Motion && typeof window.Motion.pop === 'function') {
          window.Motion.pop(b);
        }
        prevSubmitted[p] = done;
      }
    }

    // Update live leaderboard in place
    const lbTitle = wrap.querySelector('[data-role="lb-title"]');
    if (lbTitle) lbTitle.textContent = tr('rp_leaderboard', lang === 'en' ? 'Standings' : '实时积分');
    const lbTotal = wrap.querySelector('[data-role="lb-total"]');
    if (lbTotal) lbTotal.textContent = `${totalR} ${tr('rp_rounds_unit', lang === 'en' ? 'rds' : '局')}`;

    const lbList = wrap.querySelector('[data-role="lb-list"]');
    if (lbList) {
      const oldRects = {};
      const rowMap = {};
      Array.from(lbList.children).forEach((el) => {
        const p = Number(el.dataset.player);
        rowMap[p] = el;
        oldRects[p] = el.getBoundingClientRect();
      });

      ranking.forEach((row, rankIdx) => {
        const p = row.player;
        let rowEl = rowMap[p];
        if (!rowEl) {
          rowEl = document.createElement('div');
          rowEl.className = 'rp-lb-row';
          rowEl.dataset.player = String(p);
          rowEl.innerHTML = `
            <div class="rp-lb-left">
              <span class="rp-lb-rank"></span>
              <span class="rp-lb-avatar"></span>
              <span class="rp-lb-name"></span>
            </div>
            <span class="rp-lb-score">0</span>
          `;
          rowMap[p] = rowEl;
        }
        const isMe = p === playerIndex;
        const isExtra = rankIdx >= 3 && !isMe;
        rowEl.className = 'rp-lb-row' + (isMe ? ' is-me' : '') + (isExtra ? ' rp-lb-extra' : '');
        rowEl.querySelector('.rp-lb-rank').textContent = String(rankIdx + 1);
        setAvatar(rowEl.querySelector('.rp-lb-avatar'), getPlayerAvatar(p), '', { index: p, name: getPlayerLabel(p) });
        rowEl.querySelector('.rp-lb-name').textContent = getPlayerLabel(p);

        const scoreEl = rowEl.querySelector('.rp-lb-score');
        const prevScore = prevScores[p];
        if (scoreEl) {
          if (prevScore !== undefined && prevScore !== row.score && window.Motion && typeof window.Motion.countTo === 'function') {
            scoreEl.textContent = String(prevScore);
            window.Motion.countTo(scoreEl, row.score, 320);
          } else if (prevScore !== row.score) {
            scoreEl.textContent = String(row.score);
          }
        }
        prevScores[p] = row.score;
        lbList.appendChild(rowEl);
      });

      ranking.forEach((row, rankIdx) => {
        const p = row.player;
        const prevRank = prevRanks[p];
        const rowEl = rowMap[p];
        if (prevRank !== undefined && prevRank !== rankIdx && oldRects[p] && oldRects[p].height > 0 && rowEl && window.Motion && typeof window.Motion.flyFrom === 'function') {
          window.Motion.flyFrom(rowEl, oldRects[p], 240);
        }
        prevRanks[p] = rankIdx;
      });
    }

    lastRoundKey = roundKey;
    lastPhase = state.phase;
  }

  window.gameRenderers = window.gameRenderers || new Map();
  function resultTable(state, r) {
    var total = state.totalRounds || 10;
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + r.t('rp_tbl_rank') + '</th><th class="pdk-name">' + r.t('rp_tbl_player') + '</th><th class="pdk-num">' + r.t('rp_tbl_score') + '</th><th class="pdk-num">' + r.t('rp_tbl_correct') + '</th><th class="pdk-num">' + r.t('rp_tbl_avg') + '</th></tr></thead><tbody>';
    state.ranking.forEach(function(row, idx) {
      var avg = row.avgTimeMs ? (row.avgTimeMs / 1000).toFixed(2) + 's' : '—';
      h += '<tr' + (row.player === r.me ? ' class="me"' : '') + '><td>' + (r.winners.indexOf(row.player) >= 0 ? '🏆' : idx + 1) + '</td>' + r.nameCell(row.player, r.winners.indexOf(row.player) >= 0) + '<td class="pdk-num pdk-total">' + row.score + '</td><td class="pdk-num">' + (row.correctCount || 0) + '/' + total + '</td><td class="pdk-num">' + avg + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  // Ties share the win; when everyone ties it is a draw
  function result(state, r) {
    if (Array.isArray(state.ranking)) return { outcome: r.outcome(state.ranking.length), html: r.tieLine('rp_result_tie', state.ranking.length) + resultTable(state, r) };
  }

  window.gameRenderers.set('reflexparty', {
    result: result,
    init: function (container) {
      clearAllTimers();
      lastRoundKey = null;
      lastPhase = null;
      hasRendered = false;
      prevSubmitted = [];
      prevScores = {};
      prevRanks = {};
      doubleAnnounced = false;
      ensureStyles();
      if (container) container.innerHTML = '';
    },
    render: function (state, container, playerIndex) {
      render(state, container, playerIndex);
    },
  });
})();
