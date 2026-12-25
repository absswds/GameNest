// Mystery Soup (海龟汤) renderer — quiet late-night soup shop theme.
// Supports face-to-face and text-chat modes, host controls, collapsible truth,
// fog-clearing SVG soup bowl, and persistent chat input across broadcasts.

(function () {
  const CSS = `
    .ts-wrap {
      position: relative;
      width: 100%;
      max-width: 780px;
      margin: 0 auto;
      padding: 8px 10px 14px;
      box-sizing: border-box;
      color: var(--ge-ink, var(--text, #1c1b19));
      min-width: 0;
      overflow-x: hidden;
      overflow-x: clip; /* hidden would make this a scroller and break the sticky answer bar */
    }
    .ts-wrap *, .ts-wrap *::before, .ts-wrap *::after {
      box-sizing: border-box;
    }
    .ts-shell {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
      min-width: 0;
    }
    .ts-main {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
      min-width: 0;
    }
    .ts-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .ts-chips {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .ts-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 800;
      background: var(--ge-paper, var(--surface, #fffdf8));
      color: var(--ge-ink, var(--text, #1c1b19));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.12)));
      white-space: nowrap;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ts-chip-night {
      background: #1e2433;
      color: #f4ebd8;
      border-color: rgba(217, 179, 108, 0.35);
    }
    .ts-chip-easy {
      background: rgba(34, 160, 107, 0.14);
      color: #15803d;
      border-color: rgba(34, 160, 107, 0.3);
    }
    .ts-chip-normal {
      background: rgba(37, 99, 235, 0.12);
      color: #1d4ed8;
      border-color: rgba(37, 99, 235, 0.3);
    }
    .ts-chip-hard {
      background: rgba(217, 119, 6, 0.15);
      color: #b45309;
      border-color: rgba(217, 119, 6, 0.32);
    }
    :root[data-theme="dark"] .ts-chip-easy { color: #6ee7b7; }
    :root[data-theme="dark"] .ts-chip-normal { color: #93c5fd; }
    :root[data-theme="dark"] .ts-chip-hard { color: #fcd34d; }

    .ts-timer-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 72px;
      padding: 5px 13px;
      border-radius: 999px;
      font-size: 1.05rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      background: var(--ge-paper, var(--surface, #fffdf8));
      color: var(--ge-ink, var(--text, #1c1b19));
      border: 1.5px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.14)));
      flex-shrink: 0;
    }
    .ts-timer-pill.is-urgent {
      background: #dc2626;
      color: #ffffff;
      border-color: #dc2626;
    }

    /* Soup bowl visual */
    .ts-bowl-stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 6px 8px 2px;
    }
    .ts-bowl-svg {
      width: 164px;
      height: 92px;
      overflow: visible;
      display: block;
    }
    .ts-bowl-progress {
      font-size: 0.78rem;
      font-weight: 800;
      color: var(--ge-ink-soft, var(--text-muted, #6b655c));
      letter-spacing: 0.02em;
    }
    .ts-fog-patch {
      transition: opacity 420ms ease, transform 420ms ease;
      transform-box: fill-box;
      transform-origin: center;
    }
    .ts-fog-patch.is-cleared {
      opacity: 0;
      transform: translateY(-8px) scale(0.82);
    }
    .ts-broth-fill {
      transition: opacity 480ms ease;
    }
    .ts-bowl-svg.is-empty .ts-broth-fill {
      opacity: 0.16;
    }
    .ts-bowl-bottom-mark {
      opacity: 0;
      transition: opacity 480ms ease;
    }
    .ts-bowl-svg.is-empty .ts-bowl-bottom-mark {
      opacity: 0.85;
    }

    /* Story card — quiet late-night paper card */
    .ts-card {
      width: 100%;
      background: var(--ge-paper, var(--surface, #fffdf8));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.12)));
      border-radius: 18px;
      padding: 16px;
      box-shadow: var(--ge-shadow-rest, 0 4px 18px rgba(15, 23, 42, 0.06));
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
    .ts-story-card {
      background: linear-gradient(180deg, rgba(250, 245, 234, 0.92), var(--ge-paper, var(--surface, #fffdf8)));
      border-color: rgba(200, 164, 92, 0.35);
      align-items: center;
      text-align: center;
      padding: 16px 20px 20px;
    }
    :root[data-theme="dark"] .ts-story-card {
      background: linear-gradient(180deg, rgba(28, 33, 46, 0.96), rgba(22, 25, 34, 0.98));
      border-color: rgba(212, 173, 98, 0.28);
    }
    .ts-story-head {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .ts-story-title {
      margin: 0;
      font-size: clamp(18px, 3.6vw, 22px);
      font-weight: 900;
      letter-spacing: 0.02em;
    }
    .ts-soup-text {
      margin: 0;
      max-width: 600px;
      font-size: clamp(17px, 2.8vw, 20px);
      line-height: 1.78;
      font-weight: 600;
      color: var(--ge-ink, var(--text, #1c1b19));
      word-break: break-word;
      user-select: text;
      -webkit-user-select: text;
    }

    /* Pick phase */
    .ts-pick-head {
      text-align: center;
      font-size: 1rem;
      font-weight: 800;
      color: var(--ge-ink-soft, var(--text-muted, #6b655c));
    }
    .ts-pick-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      width: 100%;
    }
    @media (max-width: 600px) {
      .ts-pick-grid { grid-template-columns: 1fr; }
    }
    .ts-pick-btn {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      min-height: 92px;
      padding: 14px 16px;
      border-radius: 16px;
      border: 1.5px solid rgba(200, 164, 92, 0.4);
      background: var(--bg, #f8f7f3);
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      touch-action: manipulation;
      transition: transform 90ms ease, border-color 140ms ease;
    }
    .ts-pick-btn:active { transform: scale(0.98); }
    .ts-pick-title {
      font-size: 1.05rem;
      font-weight: 900;
      line-height: 1.35;
      word-break: break-word;
    }
    .ts-wait-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
      padding: 20px 10px;
    }
    .ts-wait-title {
      margin: 0;
      font-size: 1.15rem;
      font-weight: 900;
    }
    .ts-wait-sub {
      margin: 0;
      font-size: 0.92rem;
      color: var(--ge-ink-soft, var(--text-muted, #6b655c));
    }

    /* Host truth box */
    .ts-truth-card {
      border-color: rgba(200, 164, 92, 0.42);
      background: rgba(200, 164, 92, 0.08);
      border-radius: 16px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    :root[data-theme="dark"] .ts-truth-card {
      background: rgba(200, 164, 92, 0.11);
    }
    .ts-truth-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .ts-section-label {
      font-size: 0.82rem;
      font-weight: 900;
      letter-spacing: 0.04em;
      color: var(--ge-ink-soft, var(--text-muted, #6b655c));
      text-transform: uppercase;
    }
    .ts-toggle-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-height: 36px;
      padding: 5px 12px;
      border-radius: 999px;
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.16)));
      background: var(--ge-paper, var(--surface, #fff));
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      font-size: 0.82rem;
      font-weight: 800;
      cursor: pointer;
      touch-action: manipulation;
    }
    .ts-truth-body {
      margin: 0;
      font-size: 0.98rem;
      line-height: 1.65;
      font-weight: 600;
      word-break: break-word;
      user-select: text;
      -webkit-user-select: text;
    }
    .ts-truth-hidden {
      margin: 0;
      font-size: 0.88rem;
      font-weight: 700;
      color: var(--ge-ink-soft, var(--text-muted, #6b655c));
      font-style: italic;
    }

    /* 4 big answer buttons */
    .ts-ans-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      width: 100%;
    }
    @media (max-width: 480px) {
      .ts-ans-grid { gap: 6px; }
      .ts-ans-btn { font-size: clamp(0.76rem, 3.7vw, 1rem); padding: 0 2px; }
      .ts-ans-btn.is-long { font-size: 0.72rem; }
      .ts-chip-talk { display: none; }
    }
    .ts-ans-btn {
      min-height: 54px;
      border-radius: 14px;
      border: none;
      font-family: inherit;
      font-size: 1.05rem;
      font-weight: 900;
      color: #ffffff;
      cursor: pointer;
      touch-action: manipulation;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 80ms ease, opacity 120ms ease;
    }
    .ts-ans-btn:active:not(:disabled) { transform: translateY(2px); }
    .ts-ans-btn:disabled { opacity: 0.42; cursor: default; }
    .ts-ans-yes { background: #16a34a; box-shadow: 0 3px 0 #15803d; }
    .ts-ans-no { background: #dc2626; box-shadow: 0 3px 0 #b91c1c; }
    .ts-ans-na { background: #64748b; box-shadow: 0 3px 0 #475569; }
    .ts-ans-close { background: #d97706; box-shadow: 0 3px 0 #b45309; }

    /* Host: the answers stay at the bottom of the screen however far the page is scrolled */
    .ts-ans-bar {
      position: sticky;
      bottom: 6px;
      z-index: 5;
      gap: 8px;
      padding: 10px;
      box-shadow: 0 -6px 24px rgba(15, 23, 42, 0.16);
    }
    .ts-story-card.is-host {
      align-items: stretch;
      text-align: left;
      padding: 12px 14px;
      gap: 6px;
    }
    .ts-story-card.is-host .ts-story-head { justify-content: flex-start; }
    .ts-story-card.is-host .ts-soup-text { font-size: 0.96rem; line-height: 1.6; max-width: none; }
    .ts-story-card.is-host .ts-bowl-progress { margin-left: auto; }

    /* Target question banner for host in chat mode */
    .ts-target-q {
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--bg, rgba(28, 27, 25, 0.04));
      border: 1px solid rgba(200, 164, 92, 0.45);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .ts-target-q-who {
      font-size: 0.78rem;
      font-weight: 800;
      color: var(--accent, #c8a45c);
    }
    .ts-target-q-txt {
      font-size: 0.98rem;
      font-weight: 800;
      word-break: break-word;
    }

    /* Key points checklist */
    .ts-keys-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
      width: 100%;
    }
    .ts-key-item {
      border-radius: 12px;
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.12)));
      background: var(--bg, rgba(28, 27, 25, 0.03));
      padding: 9px 11px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .ts-key-item.is-found {
      background: rgba(34, 160, 107, 0.11);
      border-color: rgba(34, 160, 107, 0.35);
    }
    .ts-key-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .ts-key-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }
    .ts-key-check {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      border: 1.5px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.25)));
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-size: 13px;
      font-weight: 900;
    }
    .ts-key-item.is-found .ts-key-check {
      background: #16a34a;
      border-color: #16a34a;
      color: #ffffff;
    }
    .ts-key-text {
      font-size: 0.93rem;
      font-weight: 700;
      line-height: 1.4;
      word-break: break-word;
    }
    .ts-key-action {
      min-height: 36px;
      padding: 4px 11px;
      border-radius: 10px;
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.16)));
      background: var(--ge-paper, var(--surface, #fff));
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      font-size: 0.8rem;
      font-weight: 800;
      cursor: pointer;
      flex-shrink: 0;
      touch-action: manipulation;
    }
    .ts-key-by {
      font-size: 0.78rem;
      font-weight: 800;
      color: #15803d;
      flex-shrink: 0;
    }
    :root[data-theme="dark"] .ts-key-by { color: #6ee7b7; }

    .ts-picker-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 6px;
      border-top: 1px dashed var(--ge-line, rgba(28, 27, 25, 0.14));
    }
    .ts-picker-label {
      font-size: 0.78rem;
      font-weight: 800;
      color: var(--ge-ink-soft, var(--text-muted, #6b655c));
    }
    .ts-picker-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ts-picker-pill {
      min-height: 38px;
      padding: 5px 12px;
      border-radius: 999px;
      border: 1px solid rgba(200, 164, 92, 0.5);
      background: var(--ge-paper, var(--surface, #fff));
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      font-size: 0.84rem;
      font-weight: 800;
      cursor: pointer;
      touch-action: manipulation;
      max-width: 160px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Hints & Host footer buttons */
    .ts-hints-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ts-hint-pill {
      padding: 8px 12px;
      border-radius: 10px;
      background: rgba(200, 164, 92, 0.12);
      border: 1px solid rgba(200, 164, 92, 0.3);
      font-size: 0.88rem;
      font-weight: 700;
      line-height: 1.45;
      word-break: break-word;
    }
    .ts-hint-pill.is-unreleased {
      opacity: 0.62;
      border-style: dashed;
    }
    .ts-host-tools {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      width: 100%;
    }
    .ts-tool-btn {
      min-height: 46px;
      padding: 8px 12px;
      border-radius: 12px;
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.16)));
      background: var(--bg, rgba(28, 27, 25, 0.04));
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      font-size: 0.9rem;
      font-weight: 800;
      cursor: pointer;
      touch-action: manipulation;
    }
    .ts-tool-btn:disabled { opacity: 0.45; cursor: default; }
    .ts-tool-btn.is-danger-confirm {
      background: #dc2626;
      border-color: #dc2626;
      color: #ffffff;
    }

    /* Spoken mode big flash answer */
    .ts-big-answer {
      position: fixed;
      left: 50%;
      top: 42%;
      z-index: 40;
      width: min(78vw, 420px);
      margin-left: calc(min(78vw, 420px) / -2);
      padding: 26px 16px;
      border-radius: 20px;
      box-shadow: 0 18px 50px rgba(15, 23, 42, 0.35);
      pointer-events: none;
      text-align: center;
      font-size: clamp(34px, 10vw, 56px);
      font-weight: 900;
      color: #ffffff;
      letter-spacing: 0.06em;
      animation: tsAnsFade 1.2s ease forwards;
    }
    .ts-big-answer.is-yes { background: #16a34a; }
    .ts-big-answer.is-no { background: #dc2626; }
    .ts-big-answer.is-na { background: #64748b; }
    .ts-big-answer.is-close { background: #d97706; }
    @keyframes tsAnsFade {
      0% { opacity: 0; transform: scale(0.94); }
      14% { opacity: 1; transform: scale(1.02); }
      72% { opacity: 1; transform: scale(1); }
      100% { opacity: 0; transform: scale(0.98); }
    }

    /* Q&A feed (newest on top) */
    .ts-feed-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 220px;
      overflow-y: auto;
      padding-right: 2px;
    }
    .ts-feed-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 10px;
      background: var(--bg, rgba(28, 27, 25, 0.035));
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.08)));
      font-size: 0.88rem;
      min-width: 0;
    }
    .ts-feed-item.is-selectable {
      cursor: pointer;
    }
    .ts-feed-item.is-selected {
      border-color: var(--accent, #c8a45c);
      background: rgba(200, 164, 92, 0.12);
    }
    .ts-feed-body {
      min-width: 0;
      flex: 1;
      line-height: 1.4;
      word-break: break-word;
    }
    .ts-feed-who {
      font-weight: 800;
      margin-right: 6px;
      color: var(--accent, #a67f36);
    }
    .ts-ans-badge {
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 900;
      color: #ffffff;
      flex-shrink: 0;
      white-space: nowrap;
    }
    .ts-ans-badge.is-yes { background: #16a34a; }
    .ts-ans-badge.is-no { background: #dc2626; }
    .ts-ans-badge.is-na { background: #64748b; }
    .ts-ans-badge.is-close { background: #d97706; }
    .ts-ans-badge.is-pending {
      background: transparent;
      color: var(--ge-ink-soft, var(--text-muted, #6b655c));
      border: 1px dashed var(--ge-line, rgba(28, 27, 25, 0.2));
    }
    .ts-empty-note {
      text-align: center;
      font-size: 0.85rem;
      color: var(--ge-ink-soft, var(--text-muted, #6b655c));
      padding: 8px 4px;
    }

    /* Persistent chat dock */
    .ts-chat-dock {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 14px;
      background: var(--ge-paper, var(--surface, #fffdf8));
      border: 1.5px solid rgba(200, 164, 92, 0.48);
      width: 100%;
    }
    .ts-chat-dock[hidden] { display: none; }
    .ts-chat-input {
      flex: 1;
      min-width: 0;
      min-height: 44px;
      padding: 8px 12px;
      border-radius: 10px;
      border: 1px solid var(--ge-line, var(--border, rgba(28, 27, 25, 0.16)));
      background: var(--bg, #f8f7f3);
      color: var(--ge-ink, var(--text, #1c1b19));
      font-family: inherit;
      font-size: 16px;
    }
    .ts-chat-input:disabled { opacity: 0.55; }
    .ts-chat-send {
      min-height: 44px;
      padding: 0 16px;
      border-radius: 10px;
      border: none;
      background: linear-gradient(135deg, #c8a45c, #a67f36);
      color: #ffffff;
      font-family: inherit;
      font-size: 0.92rem;
      font-weight: 900;
      cursor: pointer;
      flex-shrink: 0;
      touch-action: manipulation;
    }
    .ts-chat-send:disabled { opacity: 0.45; cursor: default; }

    /* Reveal & Next */
    .ts-next-btn {
      width: 100%;
      min-height: 52px;
      border: none;
      border-radius: 14px;
      background: linear-gradient(135deg, #c8a45c, #a67f36);
      color: #ffffff;
      font-family: inherit;
      font-size: 1.05rem;
      font-weight: 900;
      cursor: pointer;
      box-shadow: 0 4px 0 #7c5c21;
      touch-action: manipulation;
    }
    .ts-next-btn:active { transform: translateY(2px); box-shadow: 0 2px 0 #7c5c21; }

    /* Scoreboard strip */
    .ts-scores {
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
    .ts-score-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--bg, rgba(28, 27, 25, 0.04));
      border: 1px solid transparent;
      font-size: 0.82rem;
      font-weight: 800;
      max-width: 180px;
    }
    .ts-score-pill.is-host {
      border-color: var(--accent, #c8a45c);
      background: rgba(200, 164, 92, 0.14);
    }
    .ts-score-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ts-score-val {
      font-variant-numeric: tabular-nums;
      color: #16a34a;
      font-weight: 900;
    }
    :root[data-theme="dark"] .ts-score-val { color: #6ee7b7; }

    /* Over list */
    .ts-over-list {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .ts-over-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      border-radius: 12px;
      background: var(--bg, rgba(28, 27, 25, 0.04));
      font-weight: 800;
    }
    .ts-over-row.is-me {
      border: 1.5px solid var(--accent, #c8a45c);
      background: rgba(200, 164, 92, 0.14);
    }

    /* Sideways phone (812x375) */
    body:has(.ts-wrap.sideways) {
      padding-top: 2px !important;
      padding-bottom: 2px !important;
    }
    body:has(.ts-wrap.sideways) .game-page-shell { gap: 2px !important; }
    body:has(.ts-wrap.sideways) .game-topbar { padding: 0 !important; min-height: 26px !important; }
    body:has(.ts-wrap.sideways) #gameStage.game-stage-panel { padding: 4px 8px !important; gap: 2px !important; }
    body:has(.ts-wrap.sideways) #playerBar,
    body:has(.ts-wrap.sideways) #gameActions { display: none !important; }

    .ts-wrap.sideways {
      max-width: 100%;
      padding: 2px 6px 6px;
    }
    .ts-wrap.sideways .ts-shell { gap: 6px; }
    .ts-wrap.sideways .ts-main {
      max-height: var(--ts-max-h, 290px);
      overflow-y: auto;
      gap: 6px;
      padding-right: 2px;
    }
    .ts-wrap.sideways .ts-bowl-svg { width: 120px; height: 68px; }
    .ts-wrap.sideways .ts-story-card { padding: 8px 14px; gap: 6px; }
    .ts-wrap.sideways .ts-story-card:not(.is-host) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-rows: auto 1fr;
      column-gap: 16px;
      text-align: left;
    }
    .ts-wrap.sideways .ts-story-card:not(.is-host) .ts-bowl-stage { grid-row: 1 / span 2; }
    .ts-wrap.sideways .ts-story-card .ts-story-head { justify-content: flex-start; }
    .ts-wrap.sideways .ts-story-card .ts-soup-text { max-width: none; }
    .ts-wrap.sideways .ts-ans-bar { bottom: 0; padding: 6px 8px; }
    .ts-wrap.sideways .ts-ans-btn { min-height: 44px; }
    .ts-wrap.sideways .ts-target-q { flex-direction: row; gap: 8px; padding: 5px 10px; align-items: baseline; }
    .ts-wrap.sideways .ts-soup-text { font-size: 15px; line-height: 1.55; }
    .ts-wrap.sideways .ts-feed-box { max-height: 130px; }
    .ts-wrap.sideways .ts-scores {
      padding: 4px 8px;
      flex-wrap: nowrap;
      justify-content: flex-start;
      overflow-x: auto;
    }
    .ts-wrap.sideways .ts-score-pill { flex-shrink: 0; font-size: 0.75rem; padding: 3px 8px; }

    @media (hover: hover) {
      .ts-pick-btn:hover,
      .ts-picker-pill:hover,
      .ts-toggle-btn:hover,
      .ts-key-action:hover,
      .ts-tool-btn:hover:not(:disabled) {
        border-color: var(--accent, #c8a45c);
      }
      .ts-ans-btn:hover:not(:disabled),
      .ts-next-btn:hover,
      .ts-chat-send:hover:not(:disabled) {
        filter: brightness(1.05);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-fog-patch,
      .ts-broth-fill,
      .ts-bowl-bottom-mark,
      .ts-pick-btn,
      .ts-ans-btn {
        transition: none !important;
      }
      .ts-big-answer {
        animation: none !important;
      }
    }
    :root[data-theme="dark"] .ts-wrap {
      --ge-ink: #f1f1f3;
      --ge-ink-soft: #9da2ac;
      --ge-paper: #1f2228;
      --ge-line: rgba(255, 255, 255, 0.12);
    }
  `;

  let timerInterval = null;
  let flashTimer = null;
  let confirmTimer = null;
  let resizeBound = false;

  // Snapshot & local UI state (reset in init)
  let activeHost = null;
  let activeDeadline = 0;
  let activePhase = 'waiting';
  let lastStateRef = null;
  let lastPlayerIndex = -1;
  let hasRendered = false;
  let lastTurnIndex = -1;
  let lastPhase = null;
  let lastAnsSeq = 0;
  let lastFoundCount = 0;
  let lastFoundMask = [];
  let truthVisible = true;
  let pickingKeyIdx = null;
  let confirmReveal = false;
  let selectedQId = null;
  let flashAnswer = null;

  function ensureStyles() {
    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce('ts-styles', CSS);
      return;
    }
    if (document.getElementById('ts-styles')) return;
    const s = document.createElement('style');
    s.id = 'ts-styles';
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

  function getPlayerLabel(p) {
    const gp = window.gamePlayers || window._players;
    if (Array.isArray(gp)) {
      for (let i = 0; i < gp.length; i++) {
        if (gp[i] && gp[i].index === p && gp[i].name) return String(gp[i].name);
      }
      if (gp[p] && gp[p].name) return String(gp[p].name);
    }
    if (typeof window.getPlayerName === 'function') {
      const nm = window.getPlayerName(p);
      if (nm) return String(nm);
    }
    return window._pick('玩家', 'Player ') + (p + 1);
  }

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

  function sendMove(move) {
    if (typeof window.makeGameMove === 'function') {
      window.makeGameMove(move);
    }
  }

  function formatCountdown(remMs) {
    const sec = Math.max(0, Math.ceil(remMs / 1000));
    if (sec >= 60) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return m + ':' + (s < 10 ? '0' + s : String(s));
    }
    return sec + 's';
  }

  function clearTimers() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
    if (confirmTimer) {
      clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  }

  function tickCountdown() {
    const inDom = document && document.body && typeof document.body.contains === 'function'
      ? (activeHost ? document.body.contains(activeHost) : false)
      : !!activeHost;
    if (!activeHost || !inDom) {
      clearTimers();
      return;
    }
    const pillEl = activeHost.querySelector('[data-role="timer-pill"]');
    if (!pillEl) return;
    if (!activeDeadline || activePhase === 'over' || activePhase === 'waiting') {
      pillEl.textContent = '--';
      pillEl.classList.remove('is-urgent');
      return;
    }
    const remMs = Math.max(0, activeDeadline - Date.now());
    pillEl.textContent = formatCountdown(remMs);
    const urgentMs = activePhase === 'ask' ? 30000 : 10000;
    pillEl.classList.toggle('is-urgent', remMs <= urgentMs);
  }

  function applyLayout(wrap, container, hasChatDock) {
    if (!wrap) return;
    const isSideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    wrap.classList.toggle('sideways', isSideways);
    if (isSideways) {
      const top = wrap.getBoundingClientRect ? wrap.getBoundingClientRect().top + (window.scrollY || 0) : 56;
      const maxH = Math.max(180, Math.floor(window.innerHeight - top - (hasChatDock ? 78 : 14)));
      wrap.style.setProperty('--ts-max-h', maxH + 'px');
    } else {
      wrap.style.removeProperty('--ts-max-h');
    }
  }

  function answerLabel(a, lang) {
    const map = {
      yes: tr('ts_ans_yes', lang === 'en' ? 'Yes' : '是'),
      no: tr('ts_ans_no', lang === 'en' ? 'No' : '不是'),
      na: tr('ts_ans_na', lang === 'en' ? 'Irrelevant' : '无关'),
      close: tr('ts_ans_close', lang === 'en' ? 'Close' : '接近了'),
    };
    return map[a] || a;
  }

  function levelClass(lv) {
    return lv === 'hard' ? 'ts-chip-hard' : lv === 'normal' ? 'ts-chip-normal' : 'ts-chip-easy';
  }

  function levelLabel(lv, lang) {
    if (lv === 'hard') return tr('ts_level_hard', lang === 'en' ? 'Hard' : '困难');
    if (lv === 'normal') return tr('ts_level_normal', lang === 'en' ? 'Normal' : '普通');
    return tr('ts_level_easy', lang === 'en' ? 'Easy' : '简单');
  }

  function bowlSvgHtml(keys, isReveal) {
    const count = Array.isArray(keys) && keys.length ? keys.length : 3;
    const foundCount = Array.isArray(keys) ? keys.filter((k) => k && k.found).length : 0;
    const allClear = isReveal || (count > 0 && foundCount >= count);
    const patchSlots = count === 4
      ? [
          { cx: 52, cy: 32, rx: 18, ry: 11 },
          { cx: 74, cy: 25, rx: 19, ry: 12 },
          { cx: 96, cy: 27, rx: 18, ry: 11 },
          { cx: 115, cy: 34, rx: 17, ry: 10 },
        ]
      : [
          { cx: 54, cy: 32, rx: 21, ry: 12 },
          { cx: 82, cy: 24, rx: 22, ry: 13 },
          { cx: 110, cy: 32, rx: 21, ry: 12 },
        ];

    const fogHtml = patchSlots.map((slot, idx) => {
      const cleared = isReveal || (keys[idx] && keys[idx].found);
      return `<g class="ts-fog-patch${cleared ? ' is-cleared' : ''}">` +
        `<ellipse cx="${slot.cx}" cy="${slot.cy}" rx="${slot.rx}" ry="${slot.ry}" fill="#e2e8f0" opacity="0.88" />` +
        `<ellipse cx="${slot.cx - 4}" cy="${slot.cy - 3}" rx="${Math.round(slot.rx * 0.65)}" ry="${Math.round(slot.ry * 0.65)}" fill="#f8fafc" opacity="0.92" />` +
      `</g>`;
    }).join('');

    return `
      <svg class="ts-bowl-svg${allClear ? ' is-empty' : ''}" viewBox="0 0 164 92" aria-hidden="true">
        <defs>
          <linearGradient id="tsBrothGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f3c56b" />
            <stop offset="100%" stop-color="#b7791f" />
          </linearGradient>
          <linearGradient id="tsBowlGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#334155" />
            <stop offset="100%" stop-color="#1e293b" />
          </linearGradient>
        </defs>
        <path d="M26 42 C26 70, 50 82, 82 82 C114 82, 138 70, 138 42 Z" fill="url(#tsBowlGrad)" stroke="#d4af63" stroke-width="2" />
        <rect x="58" y="80" width="48" height="7" rx="3" fill="#1e293b" stroke="#d4af63" stroke-width="1.5" />
        <ellipse cx="82" cy="42" rx="56" ry="14" fill="#273244" stroke="#e2c27a" stroke-width="2" />
        <ellipse class="ts-broth-fill" cx="82" cy="43" rx="49" ry="10.5" fill="url(#tsBrothGrad)" />
        <g class="ts-bowl-bottom-mark">
          <circle cx="82" cy="44" r="6" fill="none" stroke="#d4af63" stroke-width="1.5" />
          <path d="M78 44 L82 40 L86 44 L82 48 Z" fill="#d4af63" />
        </g>
        ${fogHtml}
      </svg>
    `;
  }

  function renderScoresHtml(state, playerIndex, lang) {
    const n = state.playerCount || 0;
    const scores = Array.isArray(state.scores) ? state.scores : [];
    const host = state.host ?? 0;
    let html = '<div class="ts-scores">';
    for (let p = 0; p < n; p++) {
      const isHost = p === host && state.phase !== 'over';
      const meTag = p === playerIndex ? ` (${tr('you', lang === 'en' ? 'You' : '你')})` : '';
      const hostTag = isHost ? ` · ${tr('ts_host_badge', lang === 'en' ? 'Host' : '主持')}` : '';
      html += `<div class="ts-score-pill${isHost ? ' is-host' : ''}">` +
        `<span class="ts-score-name">${escapeHtml(getPlayerLabel(p) + meTag + hostTag)}</span>` +
        `<span class="ts-score-val">${scores[p] || 0}</span>` +
      `</div>`;
    }
    html += '</div>';
    return html;
  }

  function renderFeedHtml(state, isHost, lang) {
    const feed = Array.isArray(state.feed) ? state.feed.slice().reverse() : [];
    if (!feed.length) {
      return `<div class="ts-empty-note">${escapeHtml(tr('ts_no_feed', lang === 'en' ? 'No questions yet. Start asking!' : '还没有问答记录，开始提问吧'))}</div>`;
    }
    const isChat = state.talkMode === 'chat';
    return '<div class="ts-feed-box">' + feed.map((item) => {
      if (item.kind === 'ans') {
        return `<div class="ts-feed-item">` +
          `<div class="ts-feed-body"><span class="ts-feed-who">${escapeHtml(tr('ts_host_answered', lang === 'en' ? 'Host answered' : '主持人回答'))}</span></div>` +
          `<span class="ts-ans-badge is-${escapeHtml(item.a)}">${escapeHtml(answerLabel(item.a, lang))}</span>` +
        `</div>`;
      }
      const badgeCls = item.a ? 'is-' + escapeHtml(item.a) : 'is-pending';
      const badgeTxt = item.a ? answerLabel(item.a, lang) : tr('ts_pending_tag', lang === 'en' ? 'Waiting' : '待回答');
      const selectable = isHost && isChat && !item.a;
      const isSelected = selectable && selectedQId === item.id;
      return `<div class="ts-feed-item${selectable ? ' is-selectable' : ''}${isSelected ? ' is-selected' : ''}"${selectable ? ` data-select-q="${item.id}"` : ''}>` +
        `<div class="ts-feed-body"><span class="ts-feed-who">${escapeHtml(getPlayerLabel(item.p))}</span>${escapeHtml(item.text)}</div>` +
        `<span class="ts-ans-badge ${badgeCls}">${escapeHtml(badgeTxt)}</span>` +
      `</div>`;
    }).join('') + '</div>';
  }

  // Host controls of one key point: who guessed it + undo, or the button and picker to credit it
  function keyControls(kObj, kIdx, state, lang) {
    if (kObj.found) {
      const byName = kObj.by !== null && kObj.by !== undefined ? getPlayerLabel(kObj.by) : '';
      return {
        action: `<span class="ts-key-by">${escapeHtml(byName)}</span><button type="button" class="ts-key-action ts-key-undo" data-unfound-k="${kIdx}">${escapeHtml(tr('ts_unfound_btn', lang === 'en' ? 'Undo' : '撤回'))}</button>`,
        picker: '',
      };
    }
    const picking = pickingKeyIdx === kIdx;
    let picker = '';
    if (picking) {
      let pills = '';
      for (let p = 0; p < (state.playerCount || 2); p++) {
        if (p === (state.host ?? 0)) continue;
        pills += `<button type="button" class="ts-picker-pill" data-found-k="${kIdx}" data-found-p="${p}">${escapeHtml(getPlayerLabel(p))}</button>`;
      }
      picker = `<div class="ts-picker-box">` +
        `<div class="ts-picker-label">${escapeHtml(tr('ts_who_guessed', lang === 'en' ? 'Who guessed it?' : '谁说中的？'))}</div>` +
        `<div class="ts-picker-pills">${pills}</div>` +
      `</div>`;
    }
    return {
      action: `<button type="button" class="ts-key-action ts-key-pick" data-pick-key="${kIdx}">${escapeHtml(picking ? tr('ts_cancel', lang === 'en' ? 'Cancel' : '取消') : tr('ts_mark_found', lang === 'en' ? 'Check' : '勾出'))}</button>`,
      picker,
    };
  }

  function revealButtonHtml(lang) {
    const label = confirmReveal
      ? tr('ts_reveal_confirm', lang === 'en' ? 'Tap Again to Reveal' : '再点确认公布')
      : tr('ts_reveal_btn', lang === 'en' ? 'Reveal Truth' : '公布汤底');
    return `<button type="button" class="ts-tool-btn ts-reveal-btn${confirmReveal ? ' is-danger-confirm' : ''}" data-action="reveal">${escapeHtml(label)}</button>`;
  }

  function renderMainContent(mainEl, state, playerIndex, isSpectator, lang) {
    const phase = state.phase || 'pick';
    const host = state.host ?? 0;
    const isHost = playerIndex === host;
    const hostName = getPlayerLabel(host);

    const roundTxt = tr('ts_round_chip', lang === 'en' ? 'Round %s/%n' : '第 %s/%n 轮')
      .replace('%s', String(state.round || 1))
      .replace('%n', String(state.soupRounds || 1));
    const talkTxt = state.talkMode === 'chat'
      ? tr('ts_talk_chat', lang === 'en' ? 'Text Chat' : '打字提问')
      : tr('ts_talk_face', lang === 'en' ? 'In-person' : '当面说');
    const hostTxt = tr('ts_host_chip', lang === 'en' ? 'Host: %s' : '主持：%s').replace('%s', hostName);

    let html = `<div class="ts-top-bar">` +
      `<div class="ts-chips">` +
        `<span class="ts-chip ts-chip-night">${escapeHtml(roundTxt)}</span>` +
        `<span class="ts-chip">${escapeHtml(hostTxt)}</span>` +
        `<span class="ts-chip ts-chip-talk">${escapeHtml(talkTxt)}</span>` +
      `</div>` +
      (phase !== 'over' ? `<span class="ts-timer-pill" data-role="timer-pill">--</span>` : '') +
    `</div>`;

    if (phase === 'pick') {
      html += '<div class="ts-card">';
      if (isHost && Array.isArray(state.choices) && state.choices.length > 0) {
        html += `<div class="ts-pick-head">${escapeHtml(tr('ts_pick_prompt', lang === 'en' ? 'Choose one soup for everyone to solve' : '选一碗今晚要熬的汤'))}</div>`;
        html += '<div class="ts-pick-grid">' + state.choices.map((c, idx) => {
          const lvCls = levelClass(c.level);
          return `<button type="button" class="ts-pick-btn" data-pick-idx="${idx}">` +
            `<span class="ts-chip ${lvCls}">${escapeHtml(levelLabel(c.level, lang))}</span>` +
            `<span class="ts-pick-title">${escapeHtml(c.title)}</span>` +
          `</button>`;
        }).join('') + '</div>';
      } else {
        const waitMsg = tr('ts_wait_pick', lang === 'en' ? '%s is choosing a soup...' : '%s 正在挑一碗汤…').replace('%s', hostName);
        html += `<div class="ts-wait-box">` +
          bowlSvgHtml([], false) +
          `<h3 class="ts-wait-title">${escapeHtml(waitMsg)}</h3>` +
          `<p class="ts-wait-sub">${escapeHtml(tr('ts_wait_pick_sub', lang === 'en' ? 'Get ready to ask yes-or-no questions.' : '准备好用「是 / 不是 / 无关 / 接近了」来还原真相'))}</p>` +
        `</div>`;
      }
      html += '</div>';
      html += renderScoresHtml(state, playerIndex, lang);
      mainEl.innerHTML = html;
      return;
    }

    if (phase === 'ask') {
      const puz = state.puzzle || {};
      const keys = Array.isArray(state.keys) ? state.keys : [];
      const foundCount = keys.filter((k) => k && k.found).length;
      const lvCls = levelClass(puz.level);
      const progressTxt = tr('ts_keys_progress', lang === 'en' ? 'Key clues: %s/%n' : '已猜出关键点：%s/%n')
        .replace('%s', String(foundCount))
        .replace('%n', String(keys.length));

      // Story card + Bowl
      const progressHtml = `<div class="ts-bowl-progress">${escapeHtml(progressTxt)}</div>`;
      html += `<div class="ts-card ts-story-card${isHost ? ' is-host' : ''}">` +
        (isHost ? '' : `<div class="ts-bowl-stage">${bowlSvgHtml(keys, false)}${progressHtml}</div>`) +
        `<div class="ts-story-head">` +
          `<span class="ts-chip ${lvCls}">${escapeHtml(levelLabel(puz.level, lang))}</span>` +
          `<h3 class="ts-story-title">${escapeHtml(puz.title || '')}</h3>` +
          (isHost ? progressHtml : '') +
        `</div>` +
        `<p class="ts-soup-text">${escapeHtml(puz.soup || '')}</p>` +
      `</div>`;

      let answerBar = '';
      // Released hints (visible to all; host also sees unreleased hints dimmed)
      const hints = Array.isArray(state.hints) ? state.hints : [];
      const shownCount = state.hintsShown || 0;
      const visibleHints = isHost ? hints : hints.slice(0, shownCount);
      let hintsHtml = '';
      if (visibleHints.length > 0) {
        hintsHtml = `<div class="ts-card"><div class="ts-section-label">${escapeHtml(tr('ts_hints_title', lang === 'en' ? 'Hints' : '提示'))}</div><div class="ts-hints-box">` +
          visibleHints.map((hText, hIdx) => {
            const unreleased = isHost && hIdx >= shownCount;
            const prefix = unreleased
              ? tr('ts_hint_unreleased', lang === 'en' ? '[Hidden] ' : '[未放出] ')
              : `${hIdx + 1}. `;
            return `<div class="ts-hint-pill${unreleased ? ' is-unreleased' : ''}">${escapeHtml(prefix + hText)}</div>`;
          }).join('') +
        `</div></div>`;
      }

      if (!isHost) html += hintsHtml;

      if (isHost) {
        // Collapsible Truth card
        const eyeSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
        html += `<div class="ts-truth-card">` +
          `<div class="ts-truth-head">` +
            `<span class="ts-section-label">${escapeHtml(tr('ts_truth_label', lang === 'en' ? 'Truth (Host Only)' : '汤底（仅主持可见）'))}</span>` +
            `<button type="button" class="ts-toggle-btn" data-action="toggle-truth">${eyeSvg}<span>${escapeHtml(truthVisible ? tr('ts_hide_truth', lang === 'en' ? 'Cover' : '遮住') : tr('ts_show_truth', lang === 'en' ? 'Show' : '显示'))}</span></button>` +
          `</div>` +
          (truthVisible
            ? `<p class="ts-truth-body">${escapeHtml(state.truth || '')}</p>`
            : `<p class="ts-truth-hidden">${escapeHtml(tr('ts_truth_covered', lang === 'en' ? 'Covered to avoid peeking. Tap Show when ready.' : '已遮住防偷看，点击「显示」查看汤底'))}</p>`) +
        `</div>`;

        // Answer controls
        const feedArr = Array.isArray(state.feed) ? state.feed : [];
        const pendingList = state.talkMode === 'chat'
          ? feedArr.filter((x) => x && x.kind === 'q' && !x.a)
          : [];
        let targetQ = null;
        if (pendingList.length > 0) {
          targetQ = pendingList.find((x) => x.id === selectedQId) || pendingList[0];
          selectedQId = targetQ.id;
        } else {
          selectedQId = null;
        }
        const ansDisabled = state.talkMode === 'chat' && !targetQ;

        answerBar = `<div class="ts-card ts-ans-bar">`;
        if (state.talkMode === 'chat') {
          if (targetQ) {
            answerBar += `<div class="ts-target-q">` +
              `<span class="ts-target-q-who">${escapeHtml(tr('ts_answering_q', lang === 'en' ? 'Answering %s' : '正在回答 %s 的提问').replace('%s', getPlayerLabel(targetQ.p)))}</span>` +
              `<span class="ts-target-q-txt">${escapeHtml(targetQ.text)}</span>` +
            `</div>`;
          } else {
            answerBar += `<div class="ts-empty-note">${escapeHtml(tr('ts_wait_questions', lang === 'en' ? 'Waiting for players to ask a question...' : '等待大家打字提问…'))}</div>`;
          }
        }
        if (!ansDisabled) {
          answerBar += `<div class="ts-ans-grid">` +
            ['yes', 'no', 'na', 'close'].map((a) =>
              `<button type="button" class="ts-ans-btn ts-ans-${a}${answerLabel(a, lang).length > 7 ? ' is-long' : ''}" data-answer="${a}">${escapeHtml(answerLabel(a, lang))}</button>`
            ).join('') +
          `</div>`;
        }
        answerBar += `</div>`;

        // Key points checklist
        html += `<div class="ts-card"><div class="ts-section-label">${escapeHtml(tr('ts_keys_checklist', lang === 'en' ? 'Key Clues' : '关键点清单'))}</div><div class="ts-keys-list">` +
          keys.map((kObj, kIdx) => {
            const found = !!kObj.found;
            const controls = keyControls(kObj, kIdx, state, lang);
            return `<div class="ts-key-item${found ? ' is-found' : ''}">` +
              `<div class="ts-key-row">` +
                `<div class="ts-key-left">` +
                  `<span class="ts-key-check">${found ? '✓' : ''}</span>` +
                  `<span class="ts-key-text">${escapeHtml(kObj.text || '')}</span>` +
                `</div>` +
                controls.action +
              `</div>` +
              controls.picker +
            `</div>`;
          }).join('') +
        `</div>`;

        // Host tools: Hint + Reveal (2-step confirm)
        const totalHints = state.totalHints || 2;
        const noHintsLeft = shownCount >= totalHints;
        const hintBtnLabel = tr('ts_hint_btn', lang === 'en' ? 'Release Hint (%s/%n)' : '放出提示 (%s/%n)')
          .replace('%s', String(shownCount))
          .replace('%n', String(totalHints));
        html += `<div class="ts-host-tools">` +
          `<button type="button" class="ts-tool-btn ts-hint-btn" data-action="hint"${noHintsLeft ? ' disabled' : ''}>${escapeHtml(hintBtnLabel)}</button>` +
          revealButtonHtml(lang) +
        `</div></div>` + hintsHtml;
      } else {
        // Non-host or spectator
        if (state.hostAway) {
          const note = tr('ts_host_away', lang === 'en'
            ? 'Host %s is offline. Anyone can reveal the truth and move on to the next soup.'
            : '主持人 %s 离线了，谁都可以公布汤底，然后进入下一题。').replace('%s', hostName);
          html += `<div class="ts-card"><div class="ts-empty-note ts-host-away">${escapeHtml(note)}</div>` +
            (isSpectator ? '' : revealButtonHtml(lang)) + `</div>`;
        }
        if (state.talkMode === 'face' && flashAnswer && flashAnswer.until > Date.now()) {
          html += `<div class="ts-big-answer is-${escapeHtml(flashAnswer.a)}">${escapeHtml(answerLabel(flashAnswer.a, lang))}</div>`;
        }
      }

      // Q&A Feed
      html += `<div class="ts-card"><div class="ts-section-label">${escapeHtml(tr('ts_feed_title', lang === 'en' ? 'Q&A Log' : '问答记录'))}</div>` +
        renderFeedHtml(state, isHost, lang) +
      `</div>`;

      html += renderScoresHtml(state, playerIndex, lang);
      mainEl.innerHTML = html + answerBar;
      return;
    }

    if (phase === 'reveal') {
      const puz = state.puzzle || {};
      const keys = Array.isArray(state.keys) ? state.keys : [];
      const lvCls = levelClass(puz.level);
      const isLast = (state.turnIndex || 0) + 1 >= (state.totalTurns || 1);

      html += `<div class="ts-card ts-story-card">` +
        `<div class="ts-bowl-stage">${bowlSvgHtml(keys, true)}</div>` +
        `<div class="ts-story-head">` +
          `<span class="ts-chip ${lvCls}">${escapeHtml(levelLabel(puz.level, lang))}</span>` +
          `<h3 class="ts-story-title">${escapeHtml(puz.title || '')}</h3>` +
        `</div>` +
        `<p class="ts-soup-text">${escapeHtml(puz.soup || '')}</p>` +
      `</div>`;

      html += `<div class="ts-truth-card">` +
        `<div class="ts-section-label">${escapeHtml(tr('ts_reveal_truth_title', lang === 'en' ? 'The Truth' : '汤底真相'))}</div>` +
        `<p class="ts-truth-body">${escapeHtml(state.truth || '')}</p>` +
      `</div>`;

      html += `<div class="ts-card"><div class="ts-section-label">${escapeHtml(tr('ts_keys_summary', lang === 'en' ? 'Key Clues Summary' : '关键点揭晓'))}</div><div class="ts-keys-list">` +
        keys.map((kObj, kIdx) => {
          const found = !!kObj.found;
          // The last key point ended the questions by itself: the host can still correct it here
          const controls = isHost && kIdx === state.lastKey ? keyControls(kObj, kIdx, state, lang) : null;
          const byTxt = found && kObj.by !== null && kObj.by !== undefined
            ? getPlayerLabel(kObj.by)
            : tr('ts_nobody_guessed', lang === 'en' ? 'Missed' : '无人猜出');
          return `<div class="ts-key-item${found ? ' is-found' : ''}">` +
            `<div class="ts-key-row">` +
              `<div class="ts-key-left"><span class="ts-key-check">${found ? '✓' : '–'}</span><span class="ts-key-text">${escapeHtml(kObj.text || '')}</span></div>` +
              (controls && found ? '' : `<span class="ts-key-by">${escapeHtml(byTxt)}</span>`) +
              (controls ? controls.action : '') +
            `</div>` +
            (controls ? controls.picker : '') +
          `</div>`;
        }).join('') +
      `</div>`;

      if (!isSpectator) {
        const nextLabel = isLast
          ? tr('ts_finish_btn', lang === 'en' ? 'See Final Scores' : '查看结算')
          : tr('ts_next_btn', lang === 'en' ? 'Next Soup' : '下一题');
        html += `<button type="button" class="ts-next-btn" data-action="next">${escapeHtml(nextLabel)}</button>`;
      }
      html += `</div>`;
      html += renderScoresHtml(state, playerIndex, lang);
      mainEl.innerHTML = html;
      return;
    }

    // Over phase
    const n = state.playerCount || 0;
    const scores = Array.isArray(state.scores) ? state.scores : [];
    const winners = Array.isArray(state.winners) ? state.winners : [];
    const order = [];
    for (let i = 0; i < n; i++) order.push(i);
    order.sort((a, b) => (scores[b] || 0) - (scores[a] || 0) || a - b);

    const trophySvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-2px;color:#d97706" aria-hidden="true"><path d="M6 2h12v3h3v4c0 2.5-1.8 4.5-4.2 4.9A6 6 0 0 1 13 17.9V20h4v2H7v-2h4v-2.1A6 6 0 0 1 7.2 13.9C4.8 13.5 3 11.5 3 9V5h3V2zm0 5H5v2c0 1.4.9 2.6 2.1 2.9-.7-1.4-1.1-3-1.1-4.9zm12 0v.1c0 1.9-.4 3.5-1.1 4.8C18.1 11.6 19 10.4 19 9V7h-1z"/></svg>';

    html += `<div class="ts-card"><div class="ts-section-label">${escapeHtml(tr('ts_final_standings', lang === 'en' ? 'Final Standings' : '最终排行榜'))}</div><div class="ts-over-list">` +
      order.map((p, rankIdx) => {
        const badge = winners.includes(p) ? trophySvg : `#${rankIdx + 1}`;
        return `<div class="ts-over-row${p === playerIndex ? ' is-me' : ''}">` +
          `<span>${badge} ${escapeHtml(getPlayerLabel(p))}</span>` +
          `<span>${scores[p] || 0}</span>` +
        `</div>`;
      }).join('') +
    `</div></div>`;
    mainEl.innerHTML = html;
  }

  function bindMainEvents(mainEl, state) {
    if (!mainEl) return;

    mainEl.querySelectorAll('.ts-pick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.pickIdx);
        playSfx('tap');
        playHaptic('tick');
        btn.disabled = true;
        sendMove({ type: 'pick', i });
      });
    });

    const toggleTruthBtn = mainEl.querySelector('.ts-toggle-btn');
    if (toggleTruthBtn) {
      toggleTruthBtn.addEventListener('click', () => {
        truthVisible = !truthVisible;
        playSfx('tap');
        if (lastStateRef && activeHost) render(lastStateRef, activeHost, lastPlayerIndex);
      });
    }

    mainEl.querySelectorAll('.ts-feed-item.is-selectable').forEach((row) => {
      row.addEventListener('click', () => {
        selectedQId = Number(row.dataset.selectQ);
        playSfx('tap');
        if (lastStateRef && activeHost) render(lastStateRef, activeHost, lastPlayerIndex);
      });
    });

    mainEl.querySelectorAll('.ts-ans-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const a = btn.dataset.answer;
        playSfx('tap');
        playHaptic('tick');
        confirmReveal = false;
        if (state.talkMode === 'chat') {
          if (!selectedQId) return;
          sendMove({ type: 'answer', q: selectedQId, a });
        } else {
          sendMove({ type: 'answer', a });
        }
      });
    });

    mainEl.querySelectorAll('.ts-key-pick').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = Number(btn.dataset.pickKey);
        pickingKeyIdx = pickingKeyIdx === k ? null : k;
        confirmReveal = false;
        playSfx('tap');
        if (lastStateRef && activeHost) render(lastStateRef, activeHost, lastPlayerIndex);
      });
    });

    mainEl.querySelectorAll('.ts-picker-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = Number(btn.dataset.foundK);
        const p = Number(btn.dataset.foundP);
        pickingKeyIdx = null;
        confirmReveal = false;
        playSfx('score');
        playHaptic('card');
        sendMove({ type: 'found', k, p });
      });
    });

    mainEl.querySelectorAll('.ts-key-undo').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = Number(btn.dataset.unfoundK);
        pickingKeyIdx = null;
        confirmReveal = false;
        playSfx('whoosh');
        playHaptic('tick');
        sendMove({ type: 'unfound', k });
      });
    });

    const hintBtn = mainEl.querySelector('.ts-hint-btn');
    if (hintBtn) {
      hintBtn.addEventListener('click', () => {
        if (hintBtn.disabled) return;
        confirmReveal = false;
        playSfx('tap');
        playHaptic('tick');
        sendMove({ type: 'hint' });
      });
    }

    const revealBtn = mainEl.querySelector('.ts-reveal-btn');
    if (revealBtn) {
      revealBtn.addEventListener('click', () => {
        if (!confirmReveal) {
          confirmReveal = true;
          playSfx('tap');
          if (confirmTimer) clearTimeout(confirmTimer);
          confirmTimer = setTimeout(() => {
            confirmReveal = false;
            if (lastStateRef && activeHost) render(lastStateRef, activeHost, lastPlayerIndex);
          }, 3500);
          if (lastStateRef && activeHost) render(lastStateRef, activeHost, lastPlayerIndex);
          return;
        }
        confirmReveal = false;
        if (confirmTimer) {
          clearTimeout(confirmTimer);
          confirmTimer = null;
        }
        playSfx('whoosh');
        playHaptic('tick');
        sendMove({ type: 'reveal' });
      });
    }

    const nextBtn = mainEl.querySelector('.ts-next-btn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        nextBtn.disabled = true;
        playSfx('tap');
        playHaptic('tick');
        sendMove({ type: 'next' });
      });
    }
  }

  function ensureShell(container) {
    if (container._tsShell) return;
    container.style.width = '100%';
    container.innerHTML =
      '<div class="ts-wrap" data-role="wrap">' +
        '<div class="ts-shell">' +
          '<div class="ts-main" data-role="main"></div>' +
          '<div class="ts-chat-dock" data-role="chat-dock" hidden>' +
            '<input type="text" class="ts-chat-input" data-role="chat-input" maxlength="60" autocomplete="off" enterkeyhint="send" />' +
            '<button type="button" class="ts-chat-send" data-role="chat-send"></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    container._tsShell = true;

    const inputEl = container.querySelector('.ts-chat-input');
    const sendBtn = container.querySelector('.ts-chat-send');
    const submitQuestion = () => {
      if (!inputEl || inputEl.dataset.pending) return;
      const text = String(inputEl.value || '').trim();
      if (!text) return;
      playSfx('tap');
      playHaptic('tick');
      sendMove({ type: 'ask', text });
      inputEl.value = '';
    };
    if (sendBtn) {
      sendBtn.addEventListener('click', submitQuestion);
    }
    if (inputEl) {
      inputEl.addEventListener('keydown', (ev) => {
        if (ev && ev.key === 'Enter' && !ev.isComposing) {
          ev.preventDefault();
          submitQuestion();
        }
      });
    }
  }

  function render(state, container, playerIndex) {
    if (!container) return;
    ensureStyles();
    activeHost = container;
    lastStateRef = state;
    lastPlayerIndex = playerIndex;

    if (!resizeBound && typeof window.addEventListener === 'function') {
      resizeBound = true;
      window.addEventListener('resize', () => {
        if (!activeHost) return;
        const w = activeHost.querySelector('.ts-wrap');
        const d = activeHost.querySelector('.ts-chat-dock');
        if (w) applyLayout(w, activeHost, !!(d && !d.hidden));
      });
    }

    const lang = currentLang();
    const isSpectator = !(typeof playerIndex === 'number' && playerIndex >= 0);

    ensureShell(container);
    const wrap = container.querySelector('.ts-wrap');
    const mainEl = container.querySelector('.ts-main');
    const chatDock = container.querySelector('.ts-chat-dock');
    const chatInput = container.querySelector('.ts-chat-input');
    const chatSend = container.querySelector('.ts-chat-send');

    if (!state || !state.phase || state.phase === 'waiting') {
      activePhase = 'waiting';
      activeDeadline = 0;
      clearTimers();
      hasRendered = false;
      lastTurnIndex = -1;
      lastPhase = 'waiting';
      lastAnsSeq = 0;
      lastFoundCount = 0;
      truthVisible = true;
      pickingKeyIdx = null;
      confirmReveal = false;
      selectedQId = null;
      flashAnswer = null;
      if (chatDock) chatDock.hidden = true;
      if (mainEl) {
        mainEl.innerHTML = `<div class="ts-card"><div class="ts-wait-box"><p class="ts-wait-sub">${escapeHtml(tr('waiting_start', lang === 'en' ? 'Waiting for game to start...' : '等待开始游戏…'))}</p></div></div>`;
      }
      applyLayout(wrap, container, false);
      return;
    }

    const phase = state.phase;
    const turnIdx = state.turnIndex || 0;
    const isFirstRender = !hasRendered;
    hasRendered = true;

    const turnChanged = turnIdx !== lastTurnIndex;
    const phaseChanged = phase !== lastPhase;
    if (turnChanged) {
      truthVisible = true;
      pickingKeyIdx = null;
      confirmReveal = false;
      selectedQId = null;
      flashAnswer = null;
      lastFoundCount = 0;
      if (chatInput) chatInput.value = '';
    } else if (phaseChanged) {
      pickingKeyIdx = null;
      confirmReveal = false;
      selectedQId = null;
      flashAnswer = null;
      if (phase !== 'ask' && chatInput) chatInput.value = '';
    }

    const curFoundCount = Array.isArray(state.keys)
      ? state.keys.filter((k) => k && k.found).length
      : 0;
    if (!isFirstRender && !turnChanged && curFoundCount > lastFoundCount && phase === 'ask') {
      playSfx('score');
      playHaptic('card');
    }
    lastFoundCount = curFoundCount;
    const foundMask = (Array.isArray(state.keys) ? state.keys : []).map((k) => !!(k && k.found));
    const freshKeys = [];
    if (!isFirstRender && !turnChanged) {
      foundMask.forEach((f, i) => { if (f && !lastFoundMask[i]) freshKeys.push(i); });
    }
    lastFoundMask = foundMask;

    const curSeq = state.lastAnswer && typeof state.lastAnswer.seq === 'number'
      ? state.lastAnswer.seq
      : 0;
    if (!isFirstRender && !turnChanged && curSeq > lastAnsSeq && phase === 'ask') {
      if (state.talkMode === 'face' && state.lastAnswer && state.lastAnswer.a) {
        flashAnswer = { a: state.lastAnswer.a, until: Date.now() + 1200 };
        if (flashTimer) clearTimeout(flashTimer);
        flashTimer = setTimeout(() => {
          flashAnswer = null;
          if (lastStateRef && activeHost) render(lastStateRef, activeHost, lastPlayerIndex);
        }, 1220);
        if (playerIndex !== state.host) {
          playSfx(state.lastAnswer.a === 'yes' || state.lastAnswer.a === 'close' ? 'score' : 'tap');
          playHaptic('tick');
        }
      }
    }
    lastAnsSeq = curSeq;
    lastTurnIndex = turnIdx;
    lastPhase = phase;

    // Update persistent chat dock without resetting input.value during the same ask phase
    const canAskChat = phase === 'ask' && state.talkMode === 'chat' && !isSpectator && playerIndex !== state.host;
    if (chatDock && chatInput && chatSend) {
      chatDock.hidden = !canAskChat;
      if (canAskChat) {
        const hasPending = Array.isArray(state.feed) && state.feed.some(
          (item) => item && item.kind === 'q' && item.p === playerIndex && !item.a
        );
        // Keep the input usable while waiting: disabling it would close a phone keyboard.
        chatInput.dataset.pending = hasPending ? '1' : '';
        chatSend.disabled = hasPending;
        chatSend.textContent = tr('ts_send_btn', lang === 'en' ? 'Ask' : '提问');
        chatInput.placeholder = hasPending
          ? tr('ts_wait_answer_ph', lang === 'en' ? 'Waiting for host to answer your question...' : '等待主持人回答你的上一条提问…')
          : tr('ts_ask_ph', lang === 'en' ? 'Ask a yes-or-no question (1-60 chars)...' : '输入一个是非问题（1–60字）…');
        // The soup comes first: read it, then tap anywhere to type
        if (window.AutoType) window.AutoType.want(chatInput, turnIdx, { tapOnly: true });
      } else if (window.AutoType) {
        window.AutoType.done(chatInput);
      }
    }

    applyLayout(wrap, container, canAskChat);
    renderMainContent(mainEl, state, playerIndex, isSpectator, lang);
    bindMainEvents(mainEl, state);
    // The bowl was just rebuilt: put the fog back on newly solved points so it can drift off.
    if (freshKeys.length) {
      const patches = mainEl.querySelectorAll('.ts-fog-patch');
      freshKeys.forEach((i) => { if (patches[i]) patches[i].classList.remove('is-cleared'); });
      void mainEl.offsetWidth;
      freshKeys.forEach((i) => { if (patches[i]) patches[i].classList.add('is-cleared'); });
    }

    activePhase = phase;
    activeDeadline = state.deadline ? Date.now() + window.ServerClock.msLeft(state) : 0; // on this device's clock
    if (phase === 'over') {
      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
    } else {
      tickCountdown();
      if (!timerInterval) {
        timerInterval = setInterval(tickCountdown, 250);
      }
    }
  }

  window.gameRenderers = window.gameRenderers || new Map();
  // Ties share the win; when everyone ties it is a draw
  function result(state, r) {
    if (Array.isArray(state.scores)) return { outcome: r.outcome(state.scores.length), html: r.tieLine('ts_result_tie', state.scores.length) + r.rankTable('ts_tbl_rank', 'ts_tbl_player', 'ts_tbl_score') };
  }

  window.gameRenderers.set('turtlesoup', {
    result: result,
    init: function (container) {
      clearTimers();
      hasRendered = false;
      lastTurnIndex = -1;
      lastPhase = null;
      lastAnsSeq = 0;
      lastFoundCount = 0;
      lastStateRef = null;
      lastPlayerIndex = -1;
      truthVisible = true;
      pickingKeyIdx = null;
      confirmReveal = false;
      selectedQId = null;
      flashAnswer = null;
      activeHost = container || null;
      activeDeadline = 0;
      activePhase = 'waiting';
      ensureStyles();
      if (container) {
        container._tsShell = false;
        container.innerHTML = '';
      }
    },
    render: function (state, container, playerIndex) {
      render(state, container, playerIndex);
    },
  });
})();
