'use strict';
// Shrink game state observations for AI clients without mutating the input
// or dropping anything a player needs to choose a move.

const HISTORY_LIMIT = 10;
const HISTORY_KEYS = [
  'moveHistory', 'log', 'chat', 'speeches', 'messages', 'history',
  'turnWords', 'roundHistory', 'bidHistory', 'turns', 'teamLog',
];

function stripShotFrames(lastShot) {
  if (!lastShot || typeof lastShot !== 'object') return lastShot;
  const copy = Object.assign({}, lastShot);
  delete copy.frames;
  if (Array.isArray(copy.others)) {
    copy.others = copy.others.map((o) => {
      if (!o || typeof o !== 'object') return o;
      const oc = Object.assign({}, o);
      delete oc.frames;
      return oc;
    });
  }
  return copy;
}

function compactState(gameId, view) {
  if (!view || typeof view !== 'object') return view;
  const out = Object.assign({}, view);

  // Truncate long histories/logs to the last 10 entries + <key>Total
  for (const key of HISTORY_KEYS) {
    const arr = out[key];
    if (Array.isArray(arr) && arr.length > HISTORY_LIMIT) {
      out[key + 'Total'] = arr.length;
      out[key] = arr.slice(-HISTORY_LIMIT);
    }
  }

  // turtlesoup feed: keep all unanswered questions plus the last 10 entries (in order, deduped)
  if (gameId === 'turtlesoup' && Array.isArray(out.feed) && out.feed.length > HISTORY_LIMIT) {
    const feed = out.feed;
    const tailStart = feed.length - HISTORY_LIMIT;
    const kept = [];
    for (let i = 0; i < feed.length; i++) {
      const it = feed[i];
      if (i >= tailStart || (it && it.kind === 'q' && !it.a)) kept.push(it);
    }
    out.feedTotal = feed.length;
    out.feed = kept;
  }

  // a face-down deck arrives as one null per card: only its size says anything
  if (Array.isArray(out.deck) && out.deck.length > HISTORY_LIMIT && out.deck.every((c) => c === null)) {
    out.deckCount = out.deck.length;
    delete out.deck;
  }

  // uno: only the top of the discard pile matters for the next play; keep the last few
  if (gameId === 'uno' && Array.isArray(out.discard) && out.discard.length > HISTORY_LIMIT) {
    out.discardTotal = out.discard.length;
    out.discard = out.discard.slice(0, HISTORY_LIMIT); // newest first: discard[0] is the top
  }

  // pool / minigolf: remove animation-only shot trajectory frames
  if ((gameId === 'pool' || gameId === 'minigolf') && out.lastShot) {
    out.lastShot = stripShotFrames(out.lastShot);
  }

  // drawguess: replace stroke arrays with strokeCount (images come from get_canvas / wait_for_turn)
  if (gameId === 'drawguess') {
    if (Array.isArray(out.strokes)) {
      out.strokeCount = out.strokes.length;
      delete out.strokes;
    }
    if (out.myTask && typeof out.myTask === 'object') {
      const task = Object.assign({}, out.myTask);
      if (Array.isArray(task.strokes)) {
        task.strokeCount = task.strokes.length;
        delete task.strokes;
      }
      if (Array.isArray(task.prevContent)) task.prevContent = { strokeCount: task.prevContent.length };
      out.myTask = task;
    }
    if (Array.isArray(out.chain)) {
      out.chain = out.chain.map((step) => {
        if (step && step.type === 'draw' && Array.isArray(step.content)) {
          return Object.assign({}, step, { content: { strokeCount: step.content.length } });
        }
        return step;
      });
    }
  }

  // rummikub: replace full undo snapshots with their length
  if (gameId === 'rummikub' && Array.isArray(out.undoStack)) {
    out.undoStackLength = out.undoStack.length;
    delete out.undoStack;
  }

  // doudizhu: remove redundant board copy of top-level fields
  if (gameId === 'doudizhu' && 'board' in out) {
    delete out.board;
  }

  // sheeptile: drop levelTileIds, keep only levels still needed, omit faceDown: false
  if (gameId === 'sheeptile') {
    if ('levelTileIds' in out) delete out.levelTileIds;
    if (Array.isArray(out.layout)) {
      let minLevel = 1;
      if (Array.isArray(out.players) && out.players.length > 0) {
        const active = out.players.filter((p) => p && !p.eliminated && Number.isInteger(p.level));
        const pool = active.length > 0 ? active : out.players.filter((p) => p && Number.isInteger(p.level));
        if (pool.length > 0) {
          minLevel = Math.min.apply(null, pool.map((p) => p.level));
        }
      }
      out.layout = out.layout
        .filter((t) => t && (!Number.isInteger(t.level) || t.level >= minLevel))
        .map((t) => {
          if (t && t.faceDown === false) {
            const tc = Object.assign({}, t);
            delete tc.faceDown;
            return tc;
          }
          return t;
        });
    }
  }

  return out;
}

module.exports = { compactState };
