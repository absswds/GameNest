// Charades (你比我猜) renderer — act (one performs, everyone shouts) & forehead party modes.
// Exposes pure tilt helper window._charadesTilt(angles, opts) and window._charadesFitWord(word, w, h).

(function () {
  function gIcon(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  const FALLBACK_AVATARS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
  const DEFAULT_TRIGGER_DEG = 35;
  const DEFAULT_NEUTRAL_DEG = 18;

  // Pure function: evaluate an angle sequence (degrees, + = nod down / correct, - = tilt up / skip).
  // Must return within [-neutralDeg, +neutralDeg] before triggering another action.
  function evaluateTiltSequence(angles, opts) {
    if (!Array.isArray(angles) || angles.length === 0) return null;
    const trigger = opts && typeof opts.triggerDeg === 'number' ? opts.triggerDeg : DEFAULT_TRIGGER_DEG;
    const neutral = opts && typeof opts.neutralDeg === 'number' ? opts.neutralDeg : DEFAULT_NEUTRAL_DEG;
    let armed = true;
    let lastAction = null;

    for (let i = 0; i < angles.length; i++) {
      const a = Number(angles[i]);
      lastAction = null;
      if (!Number.isFinite(a)) continue;
      if (!armed) {
        if (Math.abs(a) <= neutral) {
          armed = true;
        }
      } else if (a >= trigger) {
        lastAction = 'correct';
        armed = false;
      } else if (a <= -trigger) {
        lastAction = 'skip';
        armed = false;
      }
    }
    return lastAction;
  }

  window._charadesTilt = evaluateTiltSequence;

  const CSS = `
    #boardArea:has(.chd-wrap) { width: 100%; } /* or the card is as wide as what it says */
    .chd-wrap {
      position: relative;
      width: 100%;
      max-width: 760px;
      margin: 0 auto;
      padding: 6px 6px 12px;
      box-sizing: border-box;
      color: var(--ge-ink, var(--text, #1c1b19));
      user-select: none;
      -webkit-user-select: none;
      min-width: 0;
    }
    .chd-wrap.wide {
      max-width: 960px;
    }
    .chd-wrap *, .chd-wrap *::before, .chd-wrap *::after {
      box-sizing: border-box;
    }
    .chd-shell {
      display: flex;
      flex-direction: column;
      gap: 8px;
      width: 100%;
      min-width: 0;
    }
    .chd-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .chd-chips {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .chd-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 800;
      background: var(--ge-paper, var(--surface, #fffdf8));
      color: var(--ge-ink, var(--text, #1c1b19));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.12)));
      box-shadow: var(--ge-shadow-rest, 0 1px 2px rgba(0, 0, 0, 0.06));
      white-space: nowrap;
    }
    .chd-chip-dark {
      background: var(--ge-ink, #1c1b19);
      color: var(--ge-paper, #fffdf8);
      border-color: transparent;
    }
    .chd-chip-score {
      background: rgba(34, 160, 107, 0.14);
      color: #15803d;
      border-color: rgba(34, 160, 107, 0.35);
    }
    .chd-chip-accent {
      background: rgba(200, 164, 92, 0.16);
      color: #8c6419;
      border-color: rgba(200, 164, 92, 0.42);
    }
    :root[data-theme="dark"] .chd-chip-score {
      color: #6ee7b7;
    }
    :root[data-theme="dark"] .chd-chip-accent {
      color: #f3d285;
    }

    .chd-timer-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 66px;
      padding: 5px 14px;
      border-radius: 999px;
      font-size: 1.3rem;
      font-weight: 900;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
      background: var(--ge-paper, var(--surface, #fffdf8));
      color: var(--ge-ink, var(--text, #1c1b19));
      border: 1.5px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.14)));
      box-shadow: var(--ge-shadow-rest, 0 1px 3px rgba(0, 0, 0, 0.08));
    }
    .chd-timer-pill.is-urgent {
      background: #e5484d;
      color: #ffffff;
      border-color: #e5484d;
    }

    .chd-card {
      position: relative;
      background: var(--ge-paper, var(--surface, #fffdf8));
      border: 1.5px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.12)));
      border-radius: 20px;
      padding: 14px 12px;
      box-shadow: var(--ge-shadow-rest, 0 4px 16px rgba(0, 0, 0, 0.08));
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      overflow: hidden;
    }

    /* Ready phase */
    .chd-ready-box {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 12px;
      padding: 6px 4px;
    }
    .chd-lead-avatar {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 26px;
      font-weight: 900;
      background: rgba(200, 164, 92, 0.16);
      border: 2px solid var(--accent, #c8a45c);
      overflow: hidden;
      flex-shrink: 0;
    }
    .chd-ready-title {
      margin: 0;
      font-size: clamp(22px, 5.5vw, 28px);
      font-weight: 900;
      line-height: 1.2;
      word-break: break-word;
      max-width: 100%;
    }
    .chd-ready-sub {
      margin: 0;
      font-size: 0.96rem;
      font-weight: 700;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
      max-width: 440px;
      line-height: 1.5;
    }
    .chd-steps {
      width: 100%;
      max-width: 440px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      text-align: left;
    }
    .chd-step-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 12px;
      border-radius: 14px;
      background: var(--bg, rgba(28, 27, 25, 0.04));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.1)));
    }
    .chd-step-num {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--accent, #c8a45c);
      color: #ffffff;
      font-size: 0.82rem;
      font-weight: 900;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .chd-step-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 1.15rem;
      flex-shrink: 0;
    }
    .chd-step-text {
      font-size: 0.92rem;
      font-weight: 800;
      line-height: 1.35;
      color: var(--ge-ink, var(--text, #1c1b19));
    }
    .chd-start-btn {
      width: 100%;
      max-width: 340px;
      min-height: 56px;
      border: none;
      border-radius: 16px;
      background: #16a34a;
      color: #ffffff;
      font-family: inherit;
      font-size: 1.15rem;
      font-weight: 900;
      cursor: pointer;
      box-shadow: 0 4px 0 #15803d;
      touch-action: manipulation;
      transition: transform 80ms ease;
    }
    .chd-start-btn:active:not(:disabled) {
      transform: translateY(3px);
      box-shadow: 0 1px 0 #15803d;
    }
    .chd-start-btn:disabled {
      opacity: 0.55;
      cursor: default;
    }

    /* 3-2-1 countdown screen */
    .chd-prep-screen {
      width: 100%;
      min-height: 210px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      text-align: center;
      padding: 12px 6px;
    }
    .chd-prep-label {
      font-size: clamp(20px, 5vw, 26px);
      font-weight: 900;
      color: var(--accent, #c8a45c);
    }
    .chd-prep-num {
      font-size: clamp(64px, 16vw, 96px);
      font-weight: 900;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      color: var(--ge-ink, var(--text, #1c1b19));
    }

    /* Act mode — performer play */
    body:has(.chd-wrap.is-act-performer) #playerBar {
      display: none !important;
    }
    @media (max-width: 560px) {
      body:has(.chd-wrap.is-act-performer) #gameStage.game-stage-panel {
        padding: 6px !important;
      }
      .chd-wrap.is-act-performer {
        padding: 2px 2px 6px;
      }
      .chd-wrap.is-act-performer .chd-card {
        padding: 10px 8px;
        gap: 8px;
      }
    }
    .chd-act-play {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      min-width: 0;
    }
    .chd-word-stage {
      width: 100%;
      min-height: 74px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8px 10px;
      border-radius: 16px;
      background: var(--bg, rgba(28, 27, 25, 0.04));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.1)));
      text-align: center;
      overflow: hidden;
    }
    .chd-act-word {
      width: 100%;
      font-size: var(--chd-word-fs, 44px);
      font-weight: 900;
      line-height: 1.14;
      color: var(--ge-ink, var(--text, #1c1b19));
      word-break: keep-all;
      overflow-wrap: break-word;
    }
    .chd-pick-heading {
      font-size: 0.92rem;
      font-weight: 900;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
      text-align: center;
      line-height: 1.2;
    }
    .chd-avatar-grid {
      width: 100%;
      display: grid;
      gap: 6px;
    }
    .chd-avatar-grid.cols-1 { grid-template-columns: 1fr; }
    .chd-avatar-grid.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .chd-avatar-grid.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .chd-avatar-grid.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .chd-avatar-btn {
      min-width: 0;
      min-height: 72px;
      padding: 6px 4px;
      border-radius: 14px;
      border: 1.5px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.14)));
      background: var(--bg, rgba(28, 27, 25, 0.03));
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      touch-action: manipulation;
      transition: transform 80ms ease, background-color 100ms ease;
    }
    .chd-avatar-btn:active:not(:disabled) {
      transform: scale(0.96);
      background: rgba(34, 160, 107, 0.14);
      border-color: #16a34a;
    }
    .chd-avatar-btn:disabled {
      opacity: 0.55;
      cursor: default;
    }
    .chd-avatar-btn.is-single {
      flex-direction: row;
      gap: 12px;
      min-height: 76px;
      padding: 10px 16px;
      background: rgba(34, 160, 107, 0.12);
      border-color: rgba(34, 160, 107, 0.45);
    }
    .chd-av-circle {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      overflow: hidden;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      font-weight: 900;
      background: rgba(200, 164, 92, 0.18);
      flex-shrink: 0;
    }
    .chd-avatar-btn.is-single .chd-av-circle {
      width: 44px;
      height: 44px;
    }
    .chd-av-name {
      max-width: 100%;
      font-size: 0.78rem;
      font-weight: 800;
      line-height: 1.15;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .chd-avatar-btn.is-single .chd-av-name {
      font-size: 1.08rem;
      font-weight: 900;
    }
    .chd-skip-quiet {
      width: 100%;
      min-height: 40px;
      border-radius: 12px;
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.14)));
      background: transparent;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
      font-family: inherit;
      font-size: 0.92rem;
      font-weight: 800;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      touch-action: manipulation;
    }
    .chd-skip-quiet:active:not(:disabled) {
      background: var(--bg, rgba(28, 27, 25, 0.06));
    }
    .chd-skip-quiet:disabled {
      opacity: 0.5;
      cursor: default;
    }

    /* Act mode — non-lead play */
    .chd-other-play {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
    .chd-other-main {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
    }
    .chd-lead-avatar-lg {
      width: 76px;
      height: 76px;
      border-radius: 50%;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 32px;
      font-weight: 900;
      background: rgba(200, 164, 92, 0.16);
      border: 2.5px solid var(--accent, #c8a45c);
    }
    .chd-shout-title {
      margin: 0;
      font-size: clamp(19px, 4.8vw, 24px);
      font-weight: 900;
      line-height: 1.25;
      word-break: break-word;
    }
    .chd-hint-chips {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .chd-point-banner {
      display: none;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 16px;
      border-radius: 999px;
      background: #16a34a;
      color: #ffffff;
      font-size: 1rem;
      font-weight: 900;
      animation: chdPopIn 220ms ease-out;
    }
    .chd-point-banner.is-visible {
      display: inline-flex;
    }
    @keyframes chdPopIn {
      0% { opacity: 0; transform: scale(0.9); }
      100% { opacity: 1; transform: scale(1); }
    }
    .chd-other-feed {
      width: 100%;
      border-radius: 14px;
      background: var(--bg, rgba(28, 27, 25, 0.03));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.1)));
      padding: 10px;
      min-height: 76px;
      max-height: 190px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .chd-guessed-empty {
      text-align: center;
      padding: 14px 6px;
      font-size: 0.88rem;
      font-weight: 700;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
    }
    .chd-guessed-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .chd-guessed-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      border-radius: 10px;
      background: var(--ge-paper, var(--surface, #fffdf8));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.08)));
      font-size: 0.92rem;
      font-weight: 800;
    }
    .chd-guessed-item.is-mine {
      border-color: rgba(34, 160, 107, 0.45);
      background: rgba(34, 160, 107, 0.12);
    }

    /* Forehead play card */
    .chd-forehead-card {
      width: 100%;
      min-height: 290px;
      padding: 14px 12px;
      justify-content: space-between;
      gap: 10px;
    }
    .chd-fh-head {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      z-index: 2;
      pointer-events: none;
    }
    .chd-fh-timer {
      font-size: clamp(32px, 7vw, 46px);
      font-weight: 900;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      color: var(--ge-ink, var(--text, #1c1b19));
    }
    .chd-fh-timer.is-urgent {
      color: #e5484d;
    }
    .chd-fh-score {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(34, 160, 107, 0.16);
      color: #15803d;
      font-size: 1.15rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }
    :root[data-theme="dark"] .chd-fh-score {
      color: #6ee7b7;
    }
    .chd-fh-stage {
      position: relative;
      width: 100%;
      flex: 1;
      min-height: 190px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 16px;
      background: var(--bg, rgba(28, 27, 25, 0.03));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.1)));
      overflow: hidden;
    }
    .chd-fh-zones {
      position: absolute;
      inset: 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      z-index: 1;
    }
    .chd-fh-zone {
      position: relative;
      border: none;
      background: transparent;
      padding: 12px;
      margin: 0;
      cursor: pointer;
      display: flex;
      align-items: flex-end;
      font-family: inherit;
      touch-action: manipulation;
    }
    .chd-fh-zone:disabled {
      cursor: default;
    }
    .chd-fh-zone-skip {
      justify-content: flex-start;
      border-right: 1px dashed var(--ge-line, rgba(28, 27, 25, 0.14));
      background: linear-gradient(90deg, rgba(100, 116, 139, 0.1), transparent 72%);
    }
    .chd-fh-zone-correct {
      justify-content: flex-end;
      background: linear-gradient(270deg, rgba(34, 160, 107, 0.14), transparent 72%);
    }
    .chd-fh-zone-tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 0.92rem;
      font-weight: 900;
      pointer-events: none;
    }
    .chd-fh-zone-skip .chd-fh-zone-tag {
      background: rgba(100, 116, 139, 0.18);
      color: var(--ge-ink, var(--text, #334155));
    }
    .chd-fh-zone-correct .chd-fh-zone-tag {
      background: rgba(34, 160, 107, 0.22);
      color: #15803d;
    }
    :root[data-theme="dark"] .chd-fh-zone-correct .chd-fh-zone-tag {
      color: #6ee7b7;
    }

    .chd-word-display {
      position: relative;
      z-index: 2;
      pointer-events: none;
      width: 100%;
      max-width: 100%;
      padding: 8px 16px 28px;
      text-align: center;
      font-weight: 900;
      line-height: 1.15;
      color: var(--ge-ink, var(--text, #1c1b19));
      overflow-wrap: break-word;
      word-break: break-word;
    }
    .chd-word-display.is-short { font-size: clamp(44px, 13vw, 88px); }
    .chd-word-display.is-med { font-size: clamp(34px, 10vw, 72px); }
    .chd-word-display.is-long {
      font-size: clamp(26px, 7.5vw, 56px);
      word-break: normal;
      overflow-wrap: break-word;
    }
    .chd-word-display.is-xlong {
      font-size: clamp(22px, 6vw, 44px);
      word-break: normal;
      overflow-wrap: break-word;
    }

    .chd-prep-box {
      position: relative;
      z-index: 3;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 12px;
      text-align: center;
    }
    .chd-tilt-hint {
      font-size: 0.85rem;
      font-weight: 800;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
      text-align: center;
      z-index: 2;
    }

    /* Forehead helpers / spectators */
    .chd-play-word-box {
      width: 100%;
      min-height: 150px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 16px 12px;
      border-radius: 16px;
      background: var(--bg, rgba(28, 27, 25, 0.03));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.1)));
      text-align: center;
    }
    .chd-play-word-box .chd-word-display {
      padding: 4px 8px;
    }
    .chd-role-note {
      font-size: 0.9rem;
      font-weight: 800;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
      text-align: center;
    }
    .chd-action-pair {
      width: 100%;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .chd-act-btn {
      min-height: 64px;
      border-radius: 16px;
      border: none;
      font-family: inherit;
      font-size: 1.2rem;
      font-weight: 900;
      cursor: pointer;
      color: #ffffff;
      touch-action: manipulation;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: transform 80ms ease, opacity 100ms ease;
    }
    .chd-act-btn:active:not(:disabled) {
      transform: translateY(3px);
    }
    .chd-act-btn:disabled {
      opacity: 0.55;
      cursor: default;
    }
    .chd-btn-skip {
      background: #64748b;
      box-shadow: 0 4px 0 #475569;
    }
    .chd-btn-correct {
      background: #16a34a;
      box-shadow: 0 4px 0 #15803d;
    }

    /* Review phase */
    .chd-review-head {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .chd-review-title {
      font-size: 1.1rem;
      font-weight: 900;
      margin: 0;
    }
    .chd-review-hint {
      font-size: 0.82rem;
      font-weight: 700;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
    }
    /* [hidden] must win over the display rules below */
    .chd-wrap [hidden] { display: none !important; }
    .chd-word-list {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 7px;
      max-height: clamp(260px, 44vh, 460px);
      overflow-y: auto;
    }
    .chd-word-row {
      width: 100%;
      min-height: 48px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 12px;
      border-radius: 12px;
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.12)));
      background: var(--bg, rgba(28, 27, 25, 0.03));
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      font-size: 1rem;
      font-weight: 800;
      cursor: pointer;
      text-align: left;
      touch-action: manipulation;
    }
    .chd-word-row:disabled {
      cursor: default;
    }
    .chd-word-row.is-correct {
      background: rgba(34, 160, 107, 0.12);
      border-color: rgba(34, 160, 107, 0.38);
    }
    .chd-word-row.is-editing {
      border-color: var(--accent, #c8a45c);
      box-shadow: 0 0 0 1.5px var(--accent, #c8a45c);
    }
    .chd-word-badge {
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 0.82rem;
      font-weight: 900;
      flex-shrink: 0;
    }
    .chd-word-row.is-correct .chd-word-badge {
      background: #16a34a;
      color: #ffffff;
    }
    .chd-word-row.is-skip .chd-word-badge {
      background: #64748b;
      color: #ffffff;
    }
    .chd-fix-picker {
      width: 100%;
      padding: 10px;
      border-radius: 14px;
      background: var(--bg, rgba(28, 27, 25, 0.04));
      border: 1.5px solid var(--accent, #c8a45c);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .chd-fix-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.88rem;
      font-weight: 900;
    }
    .chd-fix-cancel {
      border: none;
      background: transparent;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
      font-family: inherit;
      font-size: 0.82rem;
      font-weight: 800;
      cursor: pointer;
      padding: 4px 8px;
    }
    .chd-fix-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chd-fix-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 40px;
      padding: 5px 12px;
      border-radius: 999px;
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.14)));
      background: var(--ge-paper, var(--surface, #fffdf8));
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      font-size: 0.88rem;
      font-weight: 800;
      cursor: pointer;
      touch-action: manipulation;
    }
    .chd-fix-pill.is-selected {
      border-color: #16a34a;
      background: rgba(34, 160, 107, 0.16);
      color: #15803d;
    }
    :root[data-theme="dark"] .chd-fix-pill.is-selected {
      color: #6ee7b7;
    }
    .chd-fix-pill.is-nobody {
      border-style: dashed;
    }
    .chd-empty-words {
      text-align: center;
      padding: 18px 8px;
      color: var(--ge-ink-soft, var(--text-muted, #5d5850));
      font-weight: 700;
    }
    .chd-next-btn {
      width: 100%;
      min-height: 54px;
      border: none;
      border-radius: 14px;
      background: #b68938;
      color: #ffffff;
      font-family: inherit;
      font-size: 1.08rem;
      font-weight: 900;
      cursor: pointer;
      box-shadow: 0 4px 0 #7c5c21;
      touch-action: manipulation;
    }
    .chd-next-btn:active:not(:disabled) {
      transform: translateY(2px);
      box-shadow: 0 2px 0 #7c5c21;
    }
    .chd-next-btn:disabled {
      opacity: 0.55;
      cursor: default;
    }

    /* Scoreboard strip */
    .chd-scores {
      width: 100%;
      background: var(--ge-paper, var(--surface, #fffdf8));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.12)));
      border-radius: 14px;
      padding: 8px 10px;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      justify-content: center;
    }
    .chd-score-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--bg, rgba(28, 27, 25, 0.05));
      border: 1px solid transparent;
      font-size: 0.84rem;
      font-weight: 800;
      max-width: 180px;
    }
    .chd-score-pill.is-lead {
      border-color: var(--accent, #c8a45c);
      background: rgba(200, 164, 92, 0.15);
    }
    .chd-score-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chd-score-val {
      font-variant-numeric: tabular-nums;
      color: #16a34a;
      font-weight: 900;
    }
    :root[data-theme="dark"] .chd-score-val {
      color: #6ee7b7;
    }

    /* Fullscreen feedback flash (transform + opacity only) */
    .chd-flash {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 999;
      opacity: 0;
      transform: scale(1);
    }
    .chd-flash.is-correct {
      background: rgba(34, 197, 94, 0.38);
      animation: chdFlashAnim 260ms ease-out forwards;
    }
    .chd-flash.is-skip {
      background: rgba(148, 163, 184, 0.36);
      animation: chdFlashAnim 260ms ease-out forwards;
    }
    @keyframes chdFlashAnim {
      0% { opacity: 0.85; transform: scale(1.01); }
      100% { opacity: 0; transform: scale(1); }
    }

    /* Game over summary */
    .chd-over-list {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .chd-over-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 12px;
      background: var(--bg, rgba(28, 27, 25, 0.04));
      font-weight: 800;
    }
    .chd-over-row.is-me {
      border: 1.5px solid var(--accent, #c8a45c);
      background: rgba(200, 164, 92, 0.14);
    }

    /* Wide screens & sideways phones */
    .chd-wrap.wide .chd-act-play,
    .chd-wrap.sideways .chd-act-play {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
      grid-template-rows: auto 1fr auto;
      column-gap: 12px;
      row-gap: 8px;
      align-items: stretch;
    }
    .chd-wrap.wide .chd-word-stage,
    .chd-wrap.sideways .chd-word-stage {
      grid-column: 1;
      grid-row: 1 / span 2;
      min-height: 150px;
    }
    .chd-wrap.wide .chd-skip-quiet,
    .chd-wrap.sideways .chd-skip-quiet {
      grid-column: 1;
      grid-row: 3;
      align-self: end;
    }
    .chd-wrap.wide .chd-pick-heading,
    .chd-wrap.sideways .chd-pick-heading {
      grid-column: 2;
      grid-row: 1;
      align-self: center;
    }
    .chd-wrap.wide .chd-avatar-grid,
    .chd-wrap.sideways .chd-avatar-grid {
      grid-column: 2;
      grid-row: 2 / span 2;
      align-content: start;
    }

    .chd-wrap.wide .chd-other-play,
    .chd-wrap.sideways .chd-other-play {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 12px;
      align-items: stretch;
    }
    .chd-wrap.wide .chd-other-feed,
    .chd-wrap.sideways .chd-other-feed {
      max-height: 220px;
    }

    /* Sideways phone (812x375) */
    body:has(.chd-wrap.sideways) {
      padding-top: 2px !important;
      padding-bottom: 2px !important;
    }
    body:has(.chd-wrap.sideways) .game-page-shell { gap: 2px !important; }
    body:has(.chd-wrap.sideways) .game-topbar { padding: 0 !important; min-height: 26px !important; }
    body:has(.chd-wrap.sideways) #gameStage.game-stage-panel { padding: 4px 8px !important; gap: 2px !important; }
    body:has(.chd-wrap.sideways) #playerBar,
    body:has(.chd-wrap.sideways) #gameActions { display: none !important; }

    .chd-wrap.sideways {
      max-width: 100%;
      padding: 2px 6px;
    }
    .chd-wrap.sideways .chd-shell { gap: 6px; }
    .chd-wrap.sideways .chd-chip { padding: 2px 8px; font-size: 0.72rem; }
    .chd-wrap.sideways .chd-timer-pill { padding: 2px 10px; font-size: 1rem; }
    .chd-wrap.sideways .chd-card {
      padding: 10px 12px;
      gap: 8px;
      max-height: var(--chd-max-h, 310px);
    }
    /* The final standings of a big group are taller than the screen: scroll from the top */
    .chd-wrap.sideways .chd-card:not(.chd-forehead-card) {
      overflow-y: auto;
      justify-content: flex-start;
    }
    /* and the Start button has to fit under the three steps */
    .chd-wrap.sideways .chd-lead-avatar { display: none; }
    .chd-wrap.sideways .chd-ready-box { gap: 8px; }
    .chd-wrap.sideways .chd-steps { gap: 5px; }
    .chd-wrap.sideways .chd-step-item { padding: 5px 12px; }
    .chd-wrap.sideways .chd-prep-screen { min-height: 0; gap: 6px; padding: 4px; }
    .chd-wrap.sideways .chd-prep-num { font-size: 60px; }
    .chd-wrap.sideways .chd-avatar-btn { min-height: 58px; padding: 4px; }
    .chd-wrap.sideways .chd-av-circle { width: 30px; height: 30px; }
    .chd-wrap.sideways .chd-forehead-card {
      min-height: 220px;
      padding: 8px 12px;
      gap: 6px;
    }
    .chd-wrap.sideways .chd-fh-stage { min-height: 140px; }
    .chd-wrap.sideways .chd-fh-timer { font-size: 28px; }
    .chd-wrap.sideways .chd-fh-score { font-size: 0.95rem; padding: 4px 10px; }
    .chd-wrap.sideways .chd-word-display.is-short { font-size: clamp(36px, 13vh, 72px); }
    .chd-wrap.sideways .chd-word-display.is-med { font-size: clamp(28px, 10vh, 56px); }
    .chd-wrap.sideways .chd-word-display.is-long { font-size: clamp(22px, 8vh, 42px); }
    .chd-wrap.sideways .chd-word-display.is-xlong { font-size: clamp(18px, 6.5vh, 34px); }
    .chd-wrap.sideways .chd-play-word-box { min-height: 105px; padding: 8px 10px; }
    .chd-wrap.sideways .chd-act-btn { min-height: 56px; font-size: 1.05rem; }
    .chd-wrap.sideways .chd-word-list { max-height: 145px; }
    .chd-wrap.sideways .chd-scores { padding: 5px 8px; flex-wrap: nowrap; justify-content: flex-start; overflow-x: auto; }
    .chd-wrap.sideways .chd-score-pill { padding: 3px 8px; font-size: 0.76rem; flex-shrink: 0; }

    /* Phone on the forehead: the word fills the whole screen for friends a few metres away.
       The side padding is a dead strip, so the fingers holding the phone do not judge words. */
    .chd-wrap .chd-forehead-card.is-full {
      position: fixed;
      inset: 0;
      z-index: 900;
      max-width: none;
      max-height: none;
      min-height: 0;
      margin: 0;
      border: none;
      border-radius: 0;
      gap: 8px;
      padding: calc(12px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom));
    }
    .chd-wrap.sideways .chd-forehead-card.is-full { padding: 10px 60px 14px; }
    .chd-wrap .chd-forehead-card.is-full .chd-word-display {
      padding: 0 8px 36px;
      font-size: var(--chd-word-fs, 64px);
      line-height: 1.1;
      word-break: keep-all;
      overflow-wrap: normal;
    }

    @media (hover: hover) {
      .chd-start-btn:hover:not(:disabled),
      .chd-next-btn:hover:not(:disabled),
      .chd-act-btn:hover:not(:disabled),
      .chd-avatar-btn:hover:not(:disabled),
      .chd-fix-pill:hover,
      .chd-word-row:hover:not(:disabled) {
        filter: brightness(1.04);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .chd-flash.is-correct,
      .chd-flash.is-skip,
      .chd-point-banner,
      .chd-start-btn,
      .chd-act-btn,
      .chd-avatar-btn,
      .chd-next-btn {
        animation: none !important;
        transition: none !important;
      }
      .chd-flash {
        display: none !important;
      }
    }
    :root[data-theme="dark"] .chd-wrap {
      --ge-ink: #f1f1f3;
      --ge-ink-soft: #9da2ac;
      --ge-paper: #1f2228;
      --ge-line: rgba(255, 255, 255, 0.12);
    }
  `;

  let timerInterval = null;
  let activeState = null;
  let activeTurnTime = 90;
  let activeHoldMode = 'act';
  let activePhase = 'waiting';
  let activeWrap = null;
  let activePrepActive = false;
  let resizeBound = false;

  // Snapshot state (reset in init)
  let prev = null;
  let lastStateRef = null;
  let lastContainerRef = null;
  let lastPlayerIndex = -1;
  let lockedForWord = null;
  let pickingFixIdx = null;
  let flashEl = null;
  let flashTimer = null;
  let pointTimer = null;

  // Tilt sensor state
  let tiltListening = false;
  let tiltAvailable = false;
  let tiltBaseline = null;
  let tiltHistory = [];
  let tiltBusy = false;

  function ensureStyles() {
    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce('chd-styles', CSS);
      return;
    }
    if (document.getElementById('chd-styles')) return;
    const s = document.createElement('style');
    s.id = 'chd-styles';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  var escapeHtml = window.escapeHtml;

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

  function getPlayerAvatar(p) {
    const obj = getPlayerObj(p);
    if (obj && obj.avatar) return String(obj.avatar);
    if (obj && obj.isBot) return '🤖';
    const label = getPlayerLabel(p);
    const first = Array.from(String(label || '').trim())[0];
    return first ? first.toUpperCase() : FALLBACK_AVATARS[p % FALLBACK_AVATARS.length];
  }

  function avatarHtml(p, cls) {
    const av = getPlayerAvatar(p);
    return window.AvatarUI ? window.AvatarUI.html(av, cls, { index: p, name: getPlayerLabel(p) }) : escapeHtml(av);
  }

  var prefersReducedMotion = window.reducedMotion;

  function playSfx(name) {
    if (window.GNSfx && typeof window.GNSfx.play === 'function') {
      try { window.GNSfx.play(name); } catch (e) {}
    }
  }

  function playHaptic(name) {
    if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
      try { window.GNHaptics.play(name); } catch (e) {}
    }
  }

  function triggerFlash(kind) {
    if (prefersReducedMotion()) return;
    if (!document || !document.body) return;
    if (!flashEl || !document.body.contains(flashEl)) {
      flashEl = document.createElement('div');
      document.body.appendChild(flashEl);
    }
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
    flashEl.className = 'chd-flash';
    void flashEl.offsetWidth;
    flashEl.className = 'chd-flash ' + (kind === 'correct' ? 'is-correct' : 'is-skip');
    flashTimer = setTimeout(() => {
      if (flashEl) flashEl.className = 'chd-flash';
      flashTimer = null;
    }, 280);
  }

  function sendMove(move) {
    if (typeof window.makeGameMove === 'function') {
      window.makeGameMove(move);
    }
  }

  function lockPlayButtons() {
    if (!activeWrap) return;
    const btns = activeWrap.querySelectorAll('.chd-act-btn, .chd-fh-zone, .chd-avatar-btn, .chd-skip-quiet');
    for (let i = 0; i < btns.length; i++) {
      btns[i].disabled = true;
    }
  }

  function submitJudgment(kind, wordIndex, by) {
    if (lockedForWord === wordIndex) return;
    lockedForWord = wordIndex;
    triggerFlash(kind);
    playSfx(kind === 'correct' ? 'score' : 'whoosh');
    playHaptic(kind === 'correct' ? 'card' : 'tick');
    lockPlayButtons();
    const move = { type: kind, n: wordIndex };
    if (kind === 'correct' && Number.isInteger(by)) move.by = by;
    sendMove(move);
  }

  // Acts on the press itself; `click` only serves keyboards and screen readers.
  let pressHeld = false;
  let lastPressAt = -Infinity;
  function endPress() {
    if (pressHeld) lastPressAt = performance.now();
    pressHeld = false;
  }

  function bindInstantPress(el, handler) {
    el.addEventListener('pointerdown', (e) => {
      if (e && e.pointerType === 'mouse' && e.button != null && e.button !== 0) return;
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      pressHeld = true;
      lastPressAt = performance.now();
      handler(e);
    });
    el.addEventListener('click', (e) => {
      if (performance.now() - lastPressAt < 600) return;
      handler(e);
    });
  }

  function wordSizeClass(word) {
    const s = String(word || '');
    const len = s.length;
    if (len <= 4) return 'is-short';
    if (len <= 8) return 'is-med';
    if (len <= 14) return 'is-long';
    return 'is-xlong';
  }

  function packLabel(pack, lang) {
    const map = {
      mix: tr('chd_pack_mix', lang === 'en' ? 'Mixed' : '混合词库'),
      animal: tr('chd_pack_animal', lang === 'en' ? 'Animals' : '动物'),
      food: tr('chd_pack_food', lang === 'en' ? 'Food' : '美食'),
      action: tr('chd_pack_action', lang === 'en' ? 'Actions' : '动作'),
      job: tr('chd_pack_job', lang === 'en' ? 'Jobs' : '职业'),
      life: tr('chd_pack_life', lang === 'en' ? 'Everyday' : '生活用品'),
      place: tr('chd_pack_place', lang === 'en' ? 'Places' : '地点'),
    };
    return map[pack] || map.mix;
  }

  function holdLabel(hold, lang) {
    if (hold === 'forehead') {
      return tr('chd_hold_forehead', lang === 'en' ? 'Forehead' : '贴额头猜词');
    }
    return tr('chd_hold_act', lang === 'en' ? 'Act & Shout' : '一人比划大家猜');
  }

  function talkLabel(talk, lang) {
    if (talk === 'mime') {
      return tr('chd_talk_mime', lang === 'en' ? 'Mime Only' : '只能比划');
    }
    return tr('chd_talk_talk', lang === 'en' ? 'Can Speak' : '可以说话');
  }

  function computePrepMs(state) {
    if (!state || state.phase !== 'play') return 0;
    const remMs = window.ServerClock.msLeft(state);
    const baseMs = (state.turnTime || 90) * 1000;
    return Math.max(0, Math.min(3000, remMs - baseMs));
  }

  function applyLayout(wrap, container) {
    if (!wrap) return;
    const isSideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    const fit = typeof window.boardFit === 'function' && container
      ? window.boardFit(container)
      : { w: window.innerWidth - 32, h: window.innerHeight - 180 };
    const isWide = !isSideways && ((fit && fit.w >= 760) || window.innerWidth >= 820);

    wrap.classList.toggle('sideways', isSideways);
    wrap.classList.toggle('wide', isWide);

    if (isSideways) {
      const maxH = fit && fit.h > 140 ? Math.max(220, Math.floor(fit.h)) : 290;
      wrap.style.setProperty('--chd-max-h', maxH + 'px');
    } else {
      wrap.style.removeProperty('--chd-max-h');
    }
  }

  // Biggest font size at which the word fits a w x h box, on one line or one word per line.
  function fitWordSize(word, w, h) {
    const width = (t) => Array.from(t).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2e7f ? 1.02 : 0.64), 0);
    const text = String(word || '');
    const parts = text.split(' ').filter(Boolean);
    if (!parts.length) return 64;
    const oneLine = Math.min(w / width(text), h / 1.15);
    const stacked = Math.min(w / Math.max(...parts.map(width)), h / (1.15 * parts.length));
    return Math.max(28, Math.floor(Math.max(oneLine, stacked)));
  }
  window._charadesFitWord = fitWordSize;

  function layoutActWord(wrap) {
    const wordEl = wrap && wrap.querySelector('[data-role="act-word"]');
    if (!wordEl) return;
    const W = window.innerWidth || 360;
    const isSideways = wrap.classList.contains('sideways');
    const isWide = wrap.classList.contains('wide');
    const w = isSideways
      ? Math.max(200, Math.floor((W - 64) * 0.42))
      : isWide
        ? Math.max(260, Math.floor(Math.min(W, 920) * 0.42))
        : Math.max(240, Math.min(W - 56, 680));
    const h = (isSideways || isWide) ? 140 : 88;
    const fs = Math.min(64, fitWordSize(wordEl.textContent, w, h));
    wordEl.style.setProperty('--chd-word-fs', fs + 'px');
  }

  function layoutForehead(wrap) {
    const card = wrap && wrap.querySelector('.chd-forehead-card');
    if (!card) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const full = Math.min(W, H) < 600;
    card.classList.toggle('is-full', full);
    const wordEl = card.querySelector('.chd-word-display');
    if (!full || !wordEl) return;
    const sideways = W > H;
    const w = W - (sideways ? 120 : 48) - 20;
    const h = H - (sideways ? 120 : 190);
    wordEl.style.setProperty('--chd-word-fs', fitWordSize(wordEl.textContent, w, h) + 'px');
  }

  // ---- Tilt sensor handling (forehead lead only) ----
  function extractTiltDegrees(ev) {
    if (!ev) return null;
    const beta = ev.beta;
    const gamma = ev.gamma;
    if (typeof beta !== 'number' || !Number.isFinite(beta)) {
      if (typeof gamma !== 'number' || !Number.isFinite(gamma)) return null;
    }
    const isLandscape = window.innerWidth > window.innerHeight;
    if (isLandscape && typeof gamma === 'number' && Number.isFinite(gamma)) {
      let tilt = 90 - Math.abs(gamma);
      const faceDown = typeof beta === 'number' && Number.isFinite(beta) && Math.abs(beta) > 90;
      if (!faceDown) tilt = -tilt;
      return tilt;
    }
    if (typeof beta === 'number' && Number.isFinite(beta)) {
      return (beta < -90 ? beta + 360 : beta) - 90;
    }
    return null;
  }

  function onDeviceOrientation(ev) {
    if (!lastStateRef || lastStateRef.phase !== 'play' || lastStateRef.holdMode !== 'forehead') return;
    if (lastPlayerIndex !== lastStateRef.lead) return;
    const deg = extractTiltDegrees(ev);
    if (deg === null) return;

    if (!tiltAvailable) {
      tiltAvailable = true;
      const hintEl = activeWrap && activeWrap.querySelector('[data-role="tilt-hint"]');
      if (hintEl) hintEl.hidden = false;
    }

    if (computePrepMs(lastStateRef) > 0) {
      tiltBaseline = deg;
      tiltHistory = [0];
      return;
    }

    if (tiltBaseline === null) {
      tiltBaseline = deg;
      tiltHistory = [0];
      return;
    }

    const rel = deg - tiltBaseline;
    tiltHistory.push(rel);
    const act = evaluateTiltSequence(tiltHistory);
    if (tiltHistory.length > 60) {
      if (Math.abs(rel) <= DEFAULT_NEUTRAL_DEG) {
        tiltHistory = [0];
      } else {
        tiltHistory = [rel >= 0 ? DEFAULT_TRIGGER_DEG + 5 : -(DEFAULT_TRIGGER_DEG + 5), rel];
      }
    }

    if (act && !tiltBusy && lockedForWord !== lastStateRef.wordIndex) {
      tiltBusy = true;
      submitJudgment(act, lastStateRef.wordIndex || 0);
      setTimeout(() => { tiltBusy = false; }, 120);
    }
  }

  function startTiltListener() {
    if (tiltListening) return;
    tiltListening = true;
    tiltBaseline = null;
    tiltHistory = [];
    tiltBusy = false;
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('deviceorientation', onDeviceOrientation);
    }
  }

  function stopTiltListener() {
    if (tiltListening && typeof window.removeEventListener === 'function') {
      window.removeEventListener('deviceorientation', onDeviceOrientation);
    }
    tiltListening = false;
    tiltAvailable = false;
    tiltBaseline = null;
    tiltHistory = [];
    tiltBusy = false;
  }

  function requestMotionPermissionOnClick() {
    try {
      const DOE = window.DeviceOrientationEvent;
      if (DOE && typeof DOE.requestPermission === 'function') {
        Promise.resolve(DOE.requestPermission()).catch(() => {});
      }
    } catch (e) {}
  }

  function clearTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function tickCountdown() {
    const inDom = document && document.body && typeof document.body.contains === 'function'
      ? document.body.contains(activeWrap)
      : true;
    if (!activeWrap || !inDom) {
      clearTimer();
      return;
    }
    const pillEl = activeWrap.querySelector('[data-role="timer-pill"]');
    const bigTimerEl = activeWrap.querySelector('[data-role="fh-timer"]');
    const prepNumEl = activeWrap.querySelector('[data-role="prep-num"]');

    if (!activeState || !activeState.deadline || activePhase === 'over' || activePhase === 'waiting') {
      if (pillEl) {
        pillEl.textContent = '--';
        pillEl.classList.remove('is-urgent');
      }
      return;
    }

    const remMs = window.ServerClock.msLeft(activeState);
    const baseMs = (activeTurnTime || 90) * 1000;
    const prepMs = activePhase === 'play'
      ? Math.max(0, Math.min(3000, remMs - baseMs))
      : 0;

    if (activePrepActive && prepMs <= 0 && lastStateRef && lastContainerRef) {
      activePrepActive = false;
      render(lastStateRef, lastContainerRef, lastPlayerIndex);
      return;
    }

    if (prepNumEl && prepMs > 0) {
      prepNumEl.textContent = String(Math.ceil(prepMs / 1000));
    }

    const displaySec = activePhase === 'play' && prepMs > 0
      ? activeTurnTime
      : Math.ceil(remMs / 1000);
    const urgent = activePhase === 'play' && prepMs <= 0 && remMs <= 10000;

    if (pillEl) {
      pillEl.textContent = displaySec + 's';
      pillEl.classList.toggle('is-urgent', urgent);
    }
    if (bigTimerEl) {
      bigTimerEl.textContent = displaySec + 's';
      bigTimerEl.classList.toggle('is-urgent', urgent);
    }
  }

  function startCountdown(wrap, state) {
    activeWrap = wrap;
    activePhase = state.phase || 'waiting';
    activeTurnTime = state.turnTime || 90;
    activeHoldMode = state.holdMode || 'act';
    activeState = state;
    activePrepActive = computePrepMs(state) > 0;
    tickCountdown();
    if (!timerInterval) {
      timerInterval = setInterval(tickCountdown, 100);
    }
  }

  function syncScoreboard(scoresEl, state, playerIndex, lang, hideScores) {
    scoresEl.hidden = hideScores;
    if (hideScores) return;
    const n = state.playerCount || 0;
    const scores = Array.isArray(state.scores) ? state.scores : [];
    const lead = state.lead ?? 0;
    const existing = scoresEl.children || [];
    const needRebuild = existing.length !== n || (prev && prev.lang !== lang) || (prev && prev.playerIndex !== playerIndex);
    if (needRebuild) {
      scoresEl.innerHTML = '';
      for (let p = 0; p < n; p++) {
        const pill = document.createElement('div');
        pill.className = 'chd-score-pill' + (p === lead && state.phase !== 'over' ? ' is-lead' : '');
        const av = avatarHtml(p);
        const nm = escapeHtml(getPlayerLabel(p));
        const meTag = p === playerIndex ? ` (${tr('you', lang === 'en' ? 'You' : '你')})` : '';
        const sc = scores[p] || 0;
        pill.innerHTML = `<span>${av}</span><span class="chd-score-name">${nm}${escapeHtml(meTag)}</span><span class="chd-score-val">${sc}</span>`;
        scoresEl.appendChild(pill);
      }
      return;
    }
    for (let p = 0; p < n; p++) {
      const pill = existing[p];
      pill.classList.toggle('is-lead', p === lead && state.phase !== 'over');
      const valEl = pill.querySelector('.chd-score-val');
      if (valEl) valEl.textContent = String(scores[p] || 0);
    }
  }

  function syncTopBar(topBar, state, lang, hideTopBar) {
    topBar.hidden = hideTopBar;
    if (hideTopBar) return;
    const phase = state.phase || 'ready';
    const isAct = state.holdMode !== 'forehead';
    let chips = topBar.querySelector('.chd-chips');
    let pill = topBar.querySelector('[data-role="timer-pill"]');
    if (!chips || !pill) {
      topBar.innerHTML = '';
      chips = document.createElement('div');
      chips.className = 'chd-chips';
      topBar.appendChild(chips);
      pill = document.createElement('span');
      pill.className = 'chd-timer-pill';
      pill.dataset.role = 'timer-pill';
      topBar.appendChild(pill);
    }
    pill.hidden = phase === 'over';

    const roundTxt = tr('chd_round_chip', lang === 'en' ? 'Round %s/%n' : '第 %s/%n 轮')
      .replace('%s', String(state.round || 1))
      .replace('%n', String(state.totalRounds || 1));
    const packTxt = packLabel(state.pack, lang);
    const holdTxt = holdLabel(state.holdMode, lang);
    const talkTxt = talkLabel(state.talkMode, lang);

    const chipsSig = `${phase}|${state.round}|${state.totalRounds}|${state.pack}|${state.holdMode}|${state.talkMode}|${lang}`;
    if (topBar.dataset.chipsSig !== chipsSig) {
      chips.innerHTML = `
        <span class="chd-chip chd-chip-dark">${escapeHtml(roundTxt)}</span>
        <span class="chd-chip">${escapeHtml(packTxt)}</span>
        ${phase === 'play' && isAct ? `<span class="chd-chip chd-chip-accent">${escapeHtml(talkTxt)}</span>` : ''}
        ${phase === 'play' ? '' : `<span class="chd-chip">${escapeHtml(holdTxt)}</span>`}
      `;
      if (phase === 'play') {
        const scoreChip = document.createElement('span');
        scoreChip.className = 'chd-chip chd-chip-score';
        scoreChip.dataset.role = 'turn-score-chip';
        scoreChip.textContent = `✓ ${state.turnCorrect || 0}`;
        chips.appendChild(scoreChip);
      }
      topBar.dataset.chipsSig = chipsSig;
    } else if (phase === 'play') {
      const scoreChip = chips.querySelector('[data-role="turn-score-chip"]');
      if (scoreChip) scoreChip.textContent = `✓ ${state.turnCorrect || 0}`;
    }
  }

  function stepItemHtml(num, iconName, text) {
    return `<div class="chd-step-item">` +
      `<span class="chd-step-num">${num}</span>` +
      `<span class="chd-step-icon">${gIcon(iconName)}</span>` +
      `<span class="chd-step-text">${escapeHtml(text)}</span>` +
    `</div>`;
  }

  function buildReadyCard(card, state, playerIndex, isSpectator, lang) {
    card.className = 'chd-card';
    card.innerHTML = '';
    const lead = state.lead ?? 0;
    const isLead = playerIndex === lead;
    const isForehead = state.holdMode === 'forehead';
    const isTalk = state.talkMode !== 'mime';
    const leadRawName = getPlayerLabel(lead);
    const leadName = escapeHtml(leadRawName);
    const leadAvatar = avatarHtml(lead, 'fill');

    const box = document.createElement('div');
    box.className = 'chd-ready-box';

    if (!isForehead) {
      const title = isLead
        ? tr('chd_act_your_turn', lang === 'en' ? 'Your turn to act' : '轮到你表演')
        : tr('chd_act_other_turn', lang === 'en' ? '%s is up to act' : '%s 要表演了').replace('%s', leadName);

      const firstRound = (state.round || 1) <= 1;
      let bodyHtml = '';
      if (firstRound) {
        if (isLead) {
          const s1 = tr('chd_act_step1_lead', lang === 'en' ? 'Only you see the word; keep it secret' : '词只有你看得到，别给别人看');
          const s2 = isTalk
            ? tr('chd_act_step2_talk', lang === 'en' ? 'Act or describe, never say any part of the word' : '用动作比划，也可以说话，但别说出词里的字')
            : tr('chd_act_step2_mime', lang === 'en' ? 'Act it out silently without speaking' : '用动作比划，不能出声');
          const s3 = tr('chd_act_step3_lead', lang === 'en' ? 'Tap the avatar of whoever shouts it first' : '谁先喊对，就点谁的头像');
          bodyHtml = `<div class="chd-steps">` +
            stepItemHtml(1, 'eyeoff', s1) +
            stepItemHtml(2, isTalk ? 'horn' : 'star', s2) +
            stepItemHtml(3, 'tap', s3) +
          `</div>`;
        } else {
          const s1 = tr('chd_act_step1_other', lang === 'en' ? 'Watch %s act' : '看 %s 比划').replace('%s', leadRawName);
          const s2 = tr('chd_act_step2_other', lang === 'en' ? 'Shout your guess out loud, no typing' : '想到就大声喊出来，不用打字');
          const s3 = tr('chd_act_step3_other', lang === 'en' ? '%s scores a point for both of you' : '喊对了 %s 会给你加分').replace('%s', leadRawName);
          bodyHtml = `<div class="chd-steps">` +
            stepItemHtml(1, 'eye', s1) +
            stepItemHtml(2, 'horn', s2) +
            stepItemHtml(3, 'check', s3) +
          `</div>`;
        }
      } else {
        const shortText = isLead
          ? (isTalk
            ? tr('chd_act_short_lead_talk', lang === 'en' ? 'Act or describe without word parts; tap the winner' : '比划或描述（别说词里的字），谁喊对就点谁')
            : tr('chd_act_short_lead_mime', lang === 'en' ? 'Mime silently; tap whoever shouts it first' : '只能比划不能出声，谁喊对就点谁'))
          : tr('chd_act_short_other', lang === 'en' ? 'Watch %s act and shout the answer!' : '看 %s 比划，大声喊出答案！').replace('%s', leadName);
        bodyHtml = `<p class="chd-ready-sub">${shortText}</p>`;
      }

      box.innerHTML = `
        <div class="chd-lead-avatar">${leadAvatar}</div>
        <h3 class="chd-ready-title">${title}</h3>
        ${bodyHtml}
      `;

      if (isLead && !isSpectator) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chd-start-btn';
        btn.textContent = tr('chd_act_start_btn', lang === 'en' ? 'Ready, Start' : '我准备好了，开始');
        bindInstantPress(btn, () => {
          playSfx('tap');
          playHaptic('tick');
          btn.disabled = true;
          sendMove({ type: 'start' });
        });
        box.appendChild(btn);
      } else {
        const wait = document.createElement('div');
        wait.className = 'chd-role-note';
        wait.innerHTML = tr('chd_wait_lead_start', lang === 'en' ? 'Waiting for %s to start...' : '等待 %s 点击开始…').replace('%s', leadName);
        box.appendChild(wait);
      }
      card.appendChild(box);
      return;
    }

    // Forehead ready
    const fhTitle = isLead
      ? tr('chd_your_turn_guess', lang === 'en' ? 'Your turn to guess!' : '轮到你猜词！')
      : tr('chd_player_turn_guess', lang === 'en' ? '%s is guessing' : '轮到 %s 猜词').replace('%s', leadName);
    const fhSub = isLead
      ? tr('chd_ready_forehead_guesser', lang === 'en' ? 'Tap Start, then hold your phone to your forehead facing outward!' : '点击开始后，把手机举在额头、屏幕朝外！')
      : tr('chd_ready_others', lang === 'en' ? 'Get ready to act or describe without saying any word on screen!' : '准备好比划或描述，不能说出词里的字！');

    box.innerHTML = `
      <div class="chd-lead-avatar">${leadAvatar}</div>
      <h3 class="chd-ready-title">${fhTitle}</h3>
      <p class="chd-ready-sub">${fhSub}</p>
    `;

    if (isLead && !isSpectator) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chd-start-btn';
      btn.textContent = tr('chd_start_btn', lang === 'en' ? 'Start Turn' : '开始计时');
      bindInstantPress(btn, () => {
        requestMotionPermissionOnClick();
        playSfx('tap');
        playHaptic('tick');
        btn.disabled = true;
        sendMove({ type: 'start' });
      });
      box.appendChild(btn);
    } else {
      const wait = document.createElement('div');
      wait.className = 'chd-role-note';
      wait.innerHTML = tr('chd_wait_lead_start', lang === 'en' ? 'Waiting for %s to start...' : '等待 %s 点击开始…').replace('%s', leadName);
      box.appendChild(wait);
    }
    card.appendChild(box);
  }

  function buildActPrepCard(card, state, playerIndex, lang, prepMs) {
    card.className = 'chd-card';
    card.innerHTML = '';
    const lead = state.lead ?? 0;
    const isLead = playerIndex === lead;
    const leadName = escapeHtml(getPlayerLabel(lead));
    const leadAvatar = avatarHtml(lead, 'fill');

    const box = document.createElement('div');
    box.className = 'chd-prep-screen';
    const label = isLead
      ? tr('chd_act_prep_lead', lang === 'en' ? 'Get ready to act!' : '准备表演！')
      : tr('chd_act_prep_other', lang === 'en' ? '%s is starting!' : '%s 即将开始！').replace('%s', leadName);
    box.innerHTML = `
      ${isLead ? '' : `<div class="chd-lead-avatar">${leadAvatar}</div>`}
      <div class="chd-prep-label">${label}</div>
      <div class="chd-prep-num" data-role="prep-num">${Math.max(1, Math.ceil(prepMs / 1000))}</div>
      <div class="chd-chip chd-chip-accent">${escapeHtml(talkLabel(state.talkMode, lang))}</div>
    `;
    card.appendChild(box);
  }

  function buildActPerformerPlay(card, state, lang) {
    card.className = 'chd-card';
    card.innerHTML = '';
    const lead = state.lead ?? 0;
    const n = state.playerCount || 2;
    const others = [];
    for (let p = 0; p < n; p++) {
      if (p !== lead) others.push(p);
    }
    const wordIdx = state.wordIndex || 0;
    const isLocked = lockedForWord === wordIdx;

    const layout = document.createElement('div');
    layout.className = 'chd-act-play';

    const stage = document.createElement('div');
    stage.className = 'chd-word-stage';
    const wordEl = document.createElement('div');
    wordEl.className = 'chd-act-word';
    wordEl.dataset.role = 'act-word';
    wordEl.textContent = state.currentWord || '';
    stage.appendChild(wordEl);

    const heading = document.createElement('div');
    heading.className = 'chd-pick-heading';
    heading.textContent = tr('chd_pick_heading', lang === 'en' ? 'Who guessed it? Tap them' : '谁猜对了？点他');

    const grid = document.createElement('div');
    const colClass = others.length === 1
      ? 'cols-1'
      : (others.length === 2 || others.length === 4)
        ? 'cols-2'
        : others.length <= 6
          ? 'cols-3'
          : 'cols-4';
    grid.className = 'chd-avatar-grid ' + colClass;

    others.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chd-avatar-btn' + (others.length === 1 ? ' is-single' : '');
      btn.dataset.seat = String(p);
      btn.disabled = isLocked;
      const label = others.length === 1
        ? tr('chd_one_other_btn', lang === 'en' ? '%s got it' : '%s 猜对了').replace('%s', getPlayerLabel(p))
        : getPlayerLabel(p);
      btn.innerHTML = `<span class="chd-av-circle">${avatarHtml(p, 'fill')}</span><span class="chd-av-name">${escapeHtml(label)}</span>`;
      bindInstantPress(btn, () => {
        const curIdx = (lastStateRef && lastStateRef.wordIndex) || 0;
        submitJudgment('correct', curIdx, p);
      });
      grid.appendChild(btn);
    });

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'chd-skip-quiet';
    skipBtn.disabled = isLocked;
    skipBtn.innerHTML = `${gIcon('shuffle')}<span>${escapeHtml(tr('chd_skip_word_btn', lang === 'en' ? 'New Word' : '换一个词'))}</span>`;
    bindInstantPress(skipBtn, () => {
      const curIdx = (lastStateRef && lastStateRef.wordIndex) || 0;
      submitJudgment('skip', curIdx);
    });

    layout.appendChild(stage);
    layout.appendChild(heading);
    layout.appendChild(grid);
    layout.appendChild(skipBtn);
    card.appendChild(layout);
  }

  function patchActPerformerPlay(card, state) {
    const wordEl = card.querySelector('[data-role="act-word"]');
    if (wordEl && (!prev || prev.currentWord !== state.currentWord)) {
      wordEl.textContent = state.currentWord || '';
    }
    const wordIdx = state.wordIndex || 0;
    const isLocked = lockedForWord === wordIdx;
    const btns = card.querySelectorAll('.chd-avatar-btn, .chd-skip-quiet');
    for (let i = 0; i < btns.length; i++) {
      btns[i].disabled = isLocked;
    }
  }

  function formatWordLen(len, lang) {
    const n = Number(len) || 0;
    if (lang === 'en') {
      return n === 1 ? '1 letter' : tr('chd_word_len', '%s letters').replace('%s', String(n));
    }
    return tr('chd_word_len', '%s 个字').replace('%s', String(n));
  }

  function formatGuessedLine(entry, lang) {
    const who = getPlayerLabel(entry.by);
    const tpl = tr('chd_guessed_item', lang === 'en' ? '%s got "%w"' : '%s 猜中「%w」');
    return tpl.replace('%s', who).replace('%w', String(entry.word || ''));
  }

  function appendGuessedItems(feedBox, listEl, emptyEl, entries, playerIndex, lang) {
    let added = 0;
    let earnedByMe = false;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || entry.result !== 'correct' || !Number.isInteger(entry.by)) continue;
      const row = document.createElement('div');
      row.className = 'chd-guessed-item' + (entry.by === playerIndex ? ' is-mine' : '');
      row.innerHTML = `<span class="chd-step-icon">${gIcon('check')}</span><span>${escapeHtml(formatGuessedLine(entry, lang))}</span>`;
      listEl.appendChild(row);
      added++;
      if (entry.by === playerIndex) earnedByMe = true;
    }
    if (added > 0 && emptyEl) {
      emptyEl.hidden = true;
    }
    if (added > 0 && feedBox && typeof feedBox.scrollHeight === 'number') {
      feedBox.scrollTop = feedBox.scrollHeight;
    }
    return earnedByMe;
  }

  function triggerPointMoment(card) {
    const banner = card && card.querySelector('[data-role="point-banner"]');
    if (banner) {
      banner.classList.add('is-visible');
      if (pointTimer) clearTimeout(pointTimer);
      pointTimer = setTimeout(() => {
        if (banner) banner.classList.remove('is-visible');
        pointTimer = null;
      }, 1800);
    }
    playHaptic('card');
    playSfx('score');
  }

  function buildActOtherPlay(card, state, playerIndex, lang) {
    card.className = 'chd-card';
    card.innerHTML = '';
    const lead = state.lead ?? 0;
    const leadName = escapeHtml(getPlayerLabel(lead));
    const leadAvatar = avatarHtml(lead, 'fill');

    const layout = document.createElement('div');
    layout.className = 'chd-other-play';

    const main = document.createElement('div');
    main.className = 'chd-other-main';
    main.innerHTML = `
      <div class="chd-lead-avatar-lg">${leadAvatar}</div>
      <h3 class="chd-shout-title">${tr('chd_watch_shout', lang === 'en' ? 'Watch %s act, shout the answer!' : '看 %s 比划，大声喊出答案！').replace('%s', leadName)}</h3>
      <div class="chd-hint-chips">
        <span class="chd-chip">${escapeHtml(packLabel(state.pack, lang))}</span>
        <span class="chd-chip chd-chip-accent" data-role="word-len-chip">${escapeHtml(formatWordLen(state.wordLength, lang))}</span>
      </div>
      <div class="chd-point-banner" data-role="point-banner">${gIcon('check')}<span>${escapeHtml(tr('chd_point_earned', lang === 'en' ? '+1 You got it!' : '+1 你猜中了！'))}</span></div>
    `;

    const feed = document.createElement('div');
    feed.className = 'chd-other-feed';
    const empty = document.createElement('div');
    empty.className = 'chd-guessed-empty';
    empty.dataset.role = 'guessed-empty';
    empty.textContent = tr('chd_no_guesses_yet', lang === 'en' ? 'No guesses yet, shout it out!' : '还没人猜中，快抢答！');
    const list = document.createElement('div');
    list.className = 'chd-guessed-list';
    list.dataset.role = 'guessed-list';

    feed.appendChild(empty);
    feed.appendChild(list);

    const words = Array.isArray(state.turnWords) ? state.turnWords : [];
    appendGuessedItems(feed, list, empty, words, playerIndex, lang);

    layout.appendChild(main);
    layout.appendChild(feed);
    card.appendChild(layout);
  }

  function patchActOtherPlay(card, state, playerIndex, lang) {
    const lenChip = card.querySelector('[data-role="word-len-chip"]');
    if (lenChip && (!prev || prev.wordLength !== state.wordLength)) {
      lenChip.textContent = formatWordLen(state.wordLength, lang);
    }
    const words = Array.isArray(state.turnWords) ? state.turnWords : [];
    const prevCount = prev ? prev.wordCount : 0;
    if (words.length > prevCount) {
      const feed = card.querySelector('.chd-other-feed');
      const list = card.querySelector('[data-role="guessed-list"]');
      const empty = card.querySelector('[data-role="guessed-empty"]');
      if (list) {
        const addedEntries = words.slice(prevCount);
        const earned = appendGuessedItems(feed, list, empty, addedEntries, playerIndex, lang);
        if (earned && prev && prev.hasRendered && playerIndex >= 0) {
          triggerPointMoment(card);
        }
      }
    }
  }

  function buildForeheadPlay(card, state, playerIndex, isSpectator, lang) {
    card.innerHTML = '';
    const lead = state.lead ?? 0;
    const isLead = playerIndex === lead;
    const prepMs = computePrepMs(state);
    const wordIdx = state.wordIndex || 0;
    const isLocked = lockedForWord === wordIdx;
    const word = state.currentWord;

    if (isLead) {
      card.className = 'chd-card chd-forehead-card';
      const head = document.createElement('div');
      head.className = 'chd-fh-head';
      head.innerHTML = `
        <div class="chd-fh-timer" data-role="fh-timer">${state.turnTime || 90}s</div>
        <div class="chd-fh-score" data-role="fh-score">✓ ${state.turnCorrect || 0}</div>
      `;

      const stage = document.createElement('div');
      stage.className = 'chd-fh-stage';

      const zones = document.createElement('div');
      zones.className = 'chd-fh-zones';

      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'chd-fh-zone chd-fh-zone-skip';
      skipBtn.disabled = prepMs > 0 || isLocked;
      skipBtn.innerHTML = `<span class="chd-fh-zone-tag">← ${tr('chd_skip_btn', lang === 'en' ? 'Skip' : '跳过')}</span>`;

      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'chd-fh-zone chd-fh-zone-correct';
      okBtn.disabled = prepMs > 0 || isLocked;
      okBtn.innerHTML = `<span class="chd-fh-zone-tag">${tr('chd_correct_btn', lang === 'en' ? 'Got it' : '猜对')} →</span>`;

      bindInstantPress(skipBtn, () => {
        if (computePrepMs(lastStateRef) > 0) return;
        submitJudgment('skip', (lastStateRef && lastStateRef.wordIndex) || 0);
      });
      bindInstantPress(okBtn, () => {
        if (computePrepMs(lastStateRef) > 0) return;
        submitJudgment('correct', (lastStateRef && lastStateRef.wordIndex) || 0);
      });

      zones.appendChild(skipBtn);
      zones.appendChild(okBtn);
      stage.appendChild(zones);

      if (prepMs > 0) {
        const prep = document.createElement('div');
        prep.className = 'chd-prep-box';
        prep.innerHTML = `
          <div class="chd-prep-label">${tr('chd_hold_forehead_prep', lang === 'en' ? 'Hold to your forehead!' : '举到额头！')}</div>
          <div class="chd-prep-num" data-role="prep-num">${Math.ceil(prepMs / 1000)}</div>
        `;
        stage.appendChild(prep);
      } else {
        const wordEl = document.createElement('div');
        wordEl.className = 'chd-word-display ' + wordSizeClass(word);
        wordEl.dataset.role = 'fh-word';
        wordEl.textContent = word || '';
        stage.appendChild(wordEl);
      }

      const tiltHint = document.createElement('div');
      tiltHint.className = 'chd-tilt-hint';
      tiltHint.dataset.role = 'tilt-hint';
      tiltHint.hidden = !tiltAvailable;
      tiltHint.textContent = tr('chd_tilt_hint', lang === 'en' ? 'Nod down = Got it, Tilt up = Skip' : '低头 = 猜对，抬头 = 跳过');

      card.appendChild(head);
      card.appendChild(stage);
      card.appendChild(tiltHint);
      return;
    }

    // Forehead helpers and spectators
    card.className = 'chd-card';
    const leadName = escapeHtml(getPlayerLabel(lead));
    const roleNote = document.createElement('div');
    roleNote.className = 'chd-role-note';
    roleNote.innerHTML = isSpectator
      ? tr('chd_spectating_word', lang === 'en' ? 'Watching %s guess' : '观战中 · %s 猜词').replace('%s', leadName)
      : (prepMs > 0
        ? tr('chd_prep_wait_others', lang === 'en' ? 'Get ready! %s is lifting the phone...' : '准备比划！%s 正在举起手机…').replace('%s', leadName)
        : tr('chd_describe_prompt', lang === 'en' ? 'Act or describe for %s!' : '快向 %s 比划或描述！').replace('%s', leadName));

    const wordBox = document.createElement('div');
    wordBox.className = 'chd-play-word-box';
    const wordEl = document.createElement('div');
    wordEl.className = 'chd-word-display ' + wordSizeClass(word);
    wordEl.dataset.role = 'fh-word';
    wordEl.textContent = word || '';
    wordBox.appendChild(wordEl);

    card.appendChild(roleNote);
    card.appendChild(wordBox);

    if (!isSpectator) {
      const pair = document.createElement('div');
      pair.className = 'chd-action-pair';

      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'chd-act-btn chd-btn-skip';
      skipBtn.disabled = prepMs > 0 || isLocked;
      skipBtn.textContent = tr('chd_skip_btn', lang === 'en' ? 'Skip' : '跳过');

      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'chd-act-btn chd-btn-correct';
      okBtn.disabled = prepMs > 0 || isLocked;
      okBtn.textContent = tr('chd_correct_btn', lang === 'en' ? 'Got it' : '猜对');

      bindInstantPress(skipBtn, () => {
        if (computePrepMs(lastStateRef) > 0) return;
        submitJudgment('skip', (lastStateRef && lastStateRef.wordIndex) || 0);
      });
      bindInstantPress(okBtn, () => {
        if (computePrepMs(lastStateRef) > 0) return;
        submitJudgment('correct', (lastStateRef && lastStateRef.wordIndex) || 0);
      });

      pair.appendChild(skipBtn);
      pair.appendChild(okBtn);
      card.appendChild(pair);
    }
  }

  function patchForeheadPlay(card, state, playerIndex) {
    const prepMs = computePrepMs(state);
    const wordIdx = state.wordIndex || 0;
    const isLocked = lockedForWord === wordIdx;
    const word = state.currentWord;
    const isLead = playerIndex === (state.lead ?? 0);

    if (isLead) {
      const scoreEl = card.querySelector('[data-role="fh-score"]');
      if (scoreEl) scoreEl.textContent = `✓ ${state.turnCorrect || 0}`;
      const wordEl = card.querySelector('[data-role="fh-word"]');
      if (wordEl && (!prev || prev.currentWord !== word)) {
        wordEl.className = 'chd-word-display ' + wordSizeClass(word);
        wordEl.textContent = word || '';
      }
      const zones = card.querySelectorAll('.chd-fh-zone');
      for (let i = 0; i < zones.length; i++) {
        zones[i].disabled = prepMs > 0 || isLocked;
      }
    } else {
      const wordEl = card.querySelector('[data-role="fh-word"]');
      if (wordEl && (!prev || prev.currentWord !== word)) {
        wordEl.className = 'chd-word-display ' + wordSizeClass(word);
        wordEl.textContent = word || '';
      }
      const btns = card.querySelectorAll('.chd-act-btn');
      for (let i = 0; i < btns.length; i++) {
        btns[i].disabled = prepMs > 0 || isLocked;
      }
    }
  }

  function reviewBadgeText(entry, isForehead, lang) {
    const isCorrect = entry && entry.result === 'correct';
    if (!isForehead) {
      if (isCorrect && Number.isInteger(entry.by)) {
        return '✓ ' + getPlayerLabel(entry.by);
      }
      return tr('chd_nobody_guessed', lang === 'en' ? 'Nobody' : '没人猜中');
    }
    return isCorrect
      ? '✓ ' + tr('chd_correct_btn', lang === 'en' ? 'Got it' : '猜对')
      : tr('chd_skip_btn', lang === 'en' ? 'Skip' : '跳过');
  }

  function renderFixPicker(pickerHost, state, lang) {
    if (!pickerHost) return;
    const words = Array.isArray(state.turnWords) ? state.turnWords : [];
    if (pickingFixIdx === null || pickingFixIdx < 0 || pickingFixIdx >= words.length) {
      pickerHost.innerHTML = '';
      pickerHost.hidden = true;
      return;
    }
    const idx = pickingFixIdx;
    const entry = words[idx];
    const lead = state.lead ?? 0;
    const n = state.playerCount || 2;
    const curBy = entry && entry.result === 'correct' && Number.isInteger(entry.by) ? entry.by : null;

    pickerHost.hidden = false;
    pickerHost.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'chd-fix-picker';

    const head = document.createElement('div');
    head.className = 'chd-fix-head';
    head.innerHTML = `<span>${escapeHtml(tr('chd_fix_who', lang === 'en' ? 'Who guessed "%s"?' : '谁猜中了「%s」？').replace('%s', String(entry && entry.word || '')))}</span>`;
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'chd-fix-cancel';
    cancelBtn.textContent = tr('chd_cancel_btn', lang === 'en' ? 'Cancel' : '取消');
    cancelBtn.addEventListener('click', () => {
      pickingFixIdx = null;
      if (lastStateRef) {
        renderFixPicker(pickerHost, lastStateRef, lang);
        syncReviewRows(pickerHost.parentNode, lastStateRef, true, lang);
      }
    });
    head.appendChild(cancelBtn);
    box.appendChild(head);

    const pills = document.createElement('div');
    pills.className = 'chd-fix-pills';
    for (let p = 0; p < n; p++) {
      if (p === lead) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chd-fix-pill' + (curBy === p ? ' is-selected' : '');
      btn.dataset.fixSeat = String(p);
      btn.innerHTML = `<span>${avatarHtml(p)}</span><span>${escapeHtml(getPlayerLabel(p))}</span>`;
      btn.addEventListener('click', () => {
        playSfx('tap');
        playHaptic('tick');
        pickingFixIdx = null;
        sendMove({ type: 'fix', i: idx, by: p });
      });
      pills.appendChild(btn);
    }

    const nobodyBtn = document.createElement('button');
    nobodyBtn.type = 'button';
    nobodyBtn.className = 'chd-fix-pill is-nobody' + (curBy === null ? ' is-selected' : '');
    nobodyBtn.dataset.fixNobody = '1';
    nobodyBtn.textContent = tr('chd_nobody_guessed', lang === 'en' ? 'Nobody' : '没人猜中');
    nobodyBtn.addEventListener('click', () => {
      playSfx('tap');
      playHaptic('tick');
      pickingFixIdx = null;
      sendMove({ type: 'fix', i: idx, by: null });
    });
    pills.appendChild(nobodyBtn);

    box.appendChild(pills);
    pickerHost.appendChild(box);
  }

  function syncReviewRows(card, state, canEdit, lang) {
    if (!card) return;
    const isForehead = state.holdMode === 'forehead';
    const words = Array.isArray(state.turnWords) ? state.turnWords : [];
    const list = card.querySelector('.chd-word-list');
    if (!list) return;
    const rows = list.children || [];
    for (let idx = 0; idx < words.length && idx < rows.length; idx++) {
      const entry = words[idx];
      const isCorrect = entry && entry.result === 'correct';
      const row = rows[idx];
      row.className = 'chd-word-row ' + (isCorrect ? 'is-correct' : 'is-skip') + (pickingFixIdx === idx ? ' is-editing' : '');
      row.disabled = !canEdit;
      const badge = row.querySelector('.chd-word-badge');
      if (badge) badge.textContent = reviewBadgeText(entry, isForehead, lang);
    }
  }

  function buildReviewCard(card, state, playerIndex, isSpectator, lang) {
    card.className = 'chd-card';
    card.innerHTML = '';
    const lead = state.lead ?? 0;
    const isLead = playerIndex === lead;
    const isForehead = state.holdMode === 'forehead';
    const playerObj = getPlayerObj(playerIndex);
    const isRoomHost = !!(playerObj && playerObj.isHost);
    const canEdit = !isSpectator && (isForehead || isLead || isRoomHost);
    const leadName = escapeHtml(getPlayerLabel(lead));
    const words = Array.isArray(state.turnWords) ? state.turnWords : [];

    const head = document.createElement('div');
    head.className = 'chd-review-head';
    const hintTxt = !canEdit
      ? ''
      : (isForehead
        ? tr('chd_review_tap_toggle', lang === 'en' ? 'Tap a word to adjust' : '点击词条可改判')
        : tr('chd_review_tap_fix', lang === 'en' ? 'Tap a word to reassign' : '点击词条可改判归属'));
    head.innerHTML = `
      <h3 class="chd-review-title" data-role="review-title">${tr('chd_review_title', lang === 'en' ? '%s scored %n' : '%s 本轮猜对 %n 词').replace('%s', leadName).replace('%n', String(state.turnCorrect || 0))}</h3>
      <span class="chd-review-hint">${escapeHtml(hintTxt)}</span>
    `;
    card.appendChild(head);

    if (words.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chd-empty-words';
      empty.textContent = tr('chd_review_empty', lang === 'en' ? 'No words judged this turn' : '本轮没有记录到词语');
      card.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'chd-word-list';
      words.forEach((entry, idx) => {
        const isCorrect = entry && entry.result === 'correct';
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'chd-word-row ' + (isCorrect ? 'is-correct' : 'is-skip') + (pickingFixIdx === idx ? ' is-editing' : '');
        row.disabled = !canEdit;
        row.dataset.wordIdx = String(idx);
        row.innerHTML = `<span>${escapeHtml(entry && entry.word)}</span><span class="chd-word-badge">${escapeHtml(reviewBadgeText(entry, isForehead, lang))}</span>`;
        if (canEdit) {
          // click, not pointerdown: scrolling a long list must not open/flip the word under the finger
          row.addEventListener('click', () => {
            playSfx('tap');
            playHaptic('tick');
            if (isForehead) {
              sendMove({ type: 'toggle', i: idx });
            } else {
              pickingFixIdx = pickingFixIdx === idx ? null : idx;
              const pickerHost = card.querySelector('[data-role="fix-picker-host"]');
              if (lastStateRef) {
                renderFixPicker(pickerHost, lastStateRef, lang);
                syncReviewRows(card, lastStateRef, canEdit, lang);
              }
            }
          });
        }
        list.appendChild(row);
      });
      card.appendChild(list);

      if (!isForehead && canEdit) {
        const pickerHost = document.createElement('div');
        pickerHost.dataset.role = 'fix-picker-host';
        pickerHost.hidden = true;
        card.appendChild(pickerHost);
        renderFixPicker(pickerHost, state, lang);
      }
    }

    if (isLead && !isSpectator) {
      const isLast = (state.turnIndex || 0) + 1 >= (state.totalTurns || 1);
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'chd-next-btn';
      nextBtn.textContent = isLast
        ? tr('chd_finish_btn', lang === 'en' ? 'See Final Scores' : '查看结算')
        : tr('chd_next_btn', lang === 'en' ? 'Next Player' : '下一位');
      bindInstantPress(nextBtn, () => {
        playSfx('tap');
        playHaptic('tick');
        nextBtn.disabled = true;
        sendMove({ type: 'next' });
      });
      card.appendChild(nextBtn);
    } else {
      const wait = document.createElement('div');
      wait.className = 'chd-role-note';
      wait.innerHTML = tr('chd_wait_lead_next', lang === 'en' ? 'Waiting for %s to continue...' : '等待 %s 进入下一位…').replace('%s', leadName);
      card.appendChild(wait);
    }
  }

  function patchReviewCard(card, state, playerIndex, isSpectator, lang) {
    const lead = state.lead ?? 0;
    const isLead = playerIndex === lead;
    const isForehead = state.holdMode === 'forehead';
    const playerObj = getPlayerObj(playerIndex);
    const isRoomHost = !!(playerObj && playerObj.isHost);
    const canEdit = !isSpectator && (isForehead || isLead || isRoomHost);
    const leadName = escapeHtml(getPlayerLabel(lead));

    const titleEl = card.querySelector('[data-role="review-title"]');
    if (titleEl) {
      titleEl.innerHTML = tr('chd_review_title', lang === 'en' ? '%s scored %n' : '%s 本轮猜对 %n 词')
        .replace('%s', leadName)
        .replace('%n', String(state.turnCorrect || 0));
    }
    syncReviewRows(card, state, canEdit, lang);
    if (!isForehead && canEdit) {
      const pickerHost = card.querySelector('[data-role="fix-picker-host"]');
      renderFixPicker(pickerHost, state, lang);
    }
  }

  function buildOverCard(card, state, playerIndex, lang) {
    card.className = 'chd-card';
    card.innerHTML = '';
    const n = state.playerCount || 0;
    const scores = Array.isArray(state.scores) ? state.scores : [];
    const winners = Array.isArray(state.winners) ? state.winners : [];
    const order = [];
    for (let i = 0; i < n; i++) order.push(i);
    order.sort((a, b) => (scores[b] || 0) - (scores[a] || 0) || a - b);

    const title = document.createElement('h3');
    title.className = 'chd-review-title';
    title.textContent = tr('chd_final_standings', lang === 'en' ? 'Final Standings' : '最终排行榜');
    card.appendChild(title);

    const list = document.createElement('div');
    list.className = 'chd-over-list';
    order.forEach((p, rankIdx) => {
      const row = document.createElement('div');
      row.className = 'chd-over-row' + (p === playerIndex ? ' is-me' : '');
      const icon = winners.includes(p) ? gIcon('trophy') : `#${rankIdx + 1}`;
      row.innerHTML = `<span>${icon} ${avatarHtml(p)} ${escapeHtml(getPlayerLabel(p))}</span><span>${scores[p] || 0}</span>`;
      list.appendChild(row);
    });
    card.appendChild(list);
  }

  function render(state, container, playerIndex) {
    ensureStyles();
    lastStateRef = state;
    lastContainerRef = container;
    lastPlayerIndex = playerIndex;

    if (!resizeBound && typeof window.addEventListener === 'function') {
      resizeBound = true;
      window.addEventListener('resize', () => {
        const w = document.querySelector('.chd-wrap');
        if (w) {
          applyLayout(w, w.parentElement);
          layoutForehead(w);
          layoutActWord(w);
        }
      });
      window.addEventListener('pointerup', endPress, true);
      window.addEventListener('pointercancel', endPress, true);
    }

    const lang = currentLang();
    const isSpectator = !(typeof playerIndex === 'number' && playerIndex >= 0);

    if (!state || state.phase === 'waiting') {
      clearTimer();
      stopTiltListener();
      prev = null;
      lockedForWord = null;
      pickingFixIdx = null;
      container.innerHTML = `<div class="chd-wrap"><div class="chd-card"><div class="chd-role-note">${tr('waiting_start', lang === 'en' ? 'Waiting for game to start...' : '等待开始游戏…')}</div></div></div>`;
      const w = container.querySelector('.chd-wrap');
      if (w) applyLayout(w, container);
      return;
    }

    const phase = state.phase || 'ready';
    const holdMode = state.holdMode === 'forehead' ? 'forehead' : 'act';
    const isForehead = holdMode === 'forehead';
    const turnIdx = state.turnIndex || 0;
    const lead = state.lead ?? 0;
    const isLead = playerIndex === lead;
    const prepMs = computePrepMs(state);
    const prepActive = phase === 'play' && prepMs > 0;

    if (phase !== 'play' || !isLead || !isForehead) {
      stopTiltListener();
    } else {
      startTiltListener();
    }

    const isFirstRender = !prev || !prev.hasRendered;
    const turnChanged = !prev || turnIdx !== prev.turnIndex || phase !== prev.phase;
    const curCount = Array.isArray(state.turnWords) ? state.turnWords.length : 0;

    if (turnChanged) {
      lockedForWord = null;
      pickingFixIdx = null;
    } else if (phase === 'play') {
      if (prev && curCount > prev.wordCount) {
        const lastEntry = state.turnWords[curCount - 1];
        const actKind = lastEntry && lastEntry.result === 'correct' ? 'correct' : 'skip';
        if (!isFirstRender && lockedForWord !== (state.wordIndex - 1)) {
          if (isForehead || isLead) {
            triggerFlash(actKind);
            playSfx(actKind === 'correct' ? 'score' : 'whoosh');
          }
        }
        lockedForWord = null;
      }
    }

    if (lockedForWord !== null && state.wordIndex !== lockedForWord) {
      lockedForWord = null;
    }

    const isActPerformerPlay = phase === 'play' && !isForehead && !prepActive && isLead;
    const isForeheadGuesserPlay = phase === 'play' && isForehead && isLead;
    const hideScores = phase === 'over' || isActPerformerPlay || isForeheadGuesserPlay;

    let wrap = activeWrap;
    if (!wrap || !container.contains(wrap)) {
      wrap = document.createElement('div');
      wrap.className = 'chd-wrap';
      const shell = document.createElement('div');
      shell.className = 'chd-shell';
      const topBar = document.createElement('div');
      topBar.className = 'chd-top-bar';
      const card = document.createElement('div');
      card.className = 'chd-card';
      const scoresEl = document.createElement('div');
      scoresEl.className = 'chd-scores';
      shell.appendChild(topBar);
      shell.appendChild(card);
      shell.appendChild(scoresEl);
      wrap.appendChild(shell);
      container.innerHTML = '';
      container.appendChild(wrap);
      activeWrap = wrap;
      prev = null;
    }

    wrap.classList.toggle('is-act-performer', isActPerformerPlay);
    applyLayout(wrap, container);

    const topBar = wrap.querySelector('.chd-top-bar');
    const card = wrap.querySelector('.chd-card');
    const scoresEl = wrap.querySelector('.chd-scores');

    syncTopBar(topBar, state, lang, isForeheadGuesserPlay);

    const viewMode = `${phase}:${holdMode}:${isLead ? 'L' : isSpectator ? 'S' : 'O'}:${prepActive ? 'P' : 'A'}:${state.round || 1}`;
    const needRebuildCard = !prev ||
      prev.viewMode !== viewMode ||
      prev.turnIndex !== turnIdx ||
      prev.playerIndex !== playerIndex ||
      prev.lang !== lang ||
      prev.playerCount !== (state.playerCount || 0) ||
      (phase === 'review' && prev.wordCount !== curCount);

    if (needRebuildCard) {
      if (phase === 'ready') {
        buildReadyCard(card, state, playerIndex, isSpectator, lang);
      } else if (phase === 'play' && !isForehead && prepActive) {
        buildActPrepCard(card, state, playerIndex, lang, prepMs);
      } else if (phase === 'play' && !isForehead && isLead) {
        buildActPerformerPlay(card, state, lang);
      } else if (phase === 'play' && !isForehead) {
        buildActOtherPlay(card, state, playerIndex, lang);
      } else if (phase === 'play' && isForehead) {
        buildForeheadPlay(card, state, playerIndex, isSpectator, lang);
      } else if (phase === 'review') {
        buildReviewCard(card, state, playerIndex, isSpectator, lang);
      } else if (phase === 'over') {
        buildOverCard(card, state, playerIndex, lang);
      }
    } else {
      if (phase === 'play' && !isForehead && !prepActive && isLead) {
        patchActPerformerPlay(card, state);
      } else if (phase === 'play' && !isForehead && !prepActive) {
        patchActOtherPlay(card, state, playerIndex, lang);
      } else if (phase === 'play' && isForehead) {
        patchForeheadPlay(card, state, playerIndex);
      } else if (phase === 'review') {
        patchReviewCard(card, state, playerIndex, isSpectator, lang);
      } else if (phase === 'over') {
        const scoresSig = JSON.stringify(state.scores || []);
        if (!prev || prev.scoresSig !== scoresSig) {
          buildOverCard(card, state, playerIndex, lang);
        }
      }
    }

    syncScoreboard(scoresEl, state, playerIndex, lang, hideScores);
    layoutForehead(wrap);
    layoutActWord(wrap);

    prev = {
      hasRendered: true,
      viewMode,
      phase,
      holdMode,
      turnIndex: turnIdx,
      playerIndex,
      playerCount: state.playerCount || 0,
      lang,
      wordCount: curCount,
      wordLength: state.wordLength || 0,
      currentWord: state.currentWord || null,
      scoresSig: JSON.stringify(state.scores || []),
      chipsSig: prev ? prev.chipsSig : null,
    };

    if (phase === 'over') {
      clearTimer();
    } else {
      startCountdown(wrap, state);
    }
  }

  window.gameRenderers = window.gameRenderers || new Map();
  function result(state, r) {
    if (Array.isArray(state.scores)) return r.points(state.scores);
  }

  window.gameRenderers.set('charades', {
    result: result,
    init: function (container) {
      clearTimer();
      stopTiltListener();
      if (flashTimer) {
        clearTimeout(flashTimer);
        flashTimer = null;
      }
      if (pointTimer) {
        clearTimeout(pointTimer);
        pointTimer = null;
      }
      prev = null;
      activeWrap = null;
      lastStateRef = null;
      lastContainerRef = container || null;
      lastPlayerIndex = -1;
      lockedForWord = null;
      pickingFixIdx = null;
      ensureStyles();
      if (container) container.innerHTML = '';
    },
    render: function (state, container, playerIndex) {
      render(state, container, playerIndex);
    },
  });
})();
