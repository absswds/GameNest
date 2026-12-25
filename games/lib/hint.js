'use strict';
// "Show me a move": the game's own bot answers for a person whose turn it is.
// The bot gets that seat's view, never the full state, so a hint cannot give away hidden cards.
const { toBotState } = require('../../bots/lib/bot-state');

const DEFAULT_HINTS = 3; // per person and game; -1 = no limit, 0 = off

const copy = (v) => JSON.parse(JSON.stringify(v));

function hintLimit(options, people) {
  const n = options && options.hints;
  const limit = Number.isInteger(n) && n >= -1 ? n : DEFAULT_HINTS;
  return limit > 0 && people < 2 ? -1 : limit; // alone against bots there is nobody to be unfair to
}

// A move for this seat, or null when the bot has no good answer. `view` is what the seat may see.
function suggest(gameMod, botMod, game, state, view, seat) {
  const seen = toBotState(game, copy(view), seat);
  seen._options = { ...(seen._options || {}), difficulty: 'hard' };
  const move = botMod.createBot(seat).getMove(seen, seat);
  if (!move || typeof move !== 'object') return null;
  // Try it on a copy: showing a move the table then refuses would be worse than no hint
  return gameMod.handleMove(copy(move), structuredClone(state), seat) ? null : move;
}

module.exports = { hintLimit, suggest, DEFAULT_HINTS };
