// games/lib/night-plan.js
// A games night: the list of games the host planned, played one after the other in the same room.
// Who wins the night comes from the score sheet (games/lib/night.js), which starts afresh with the plan.

const MAX_STEPS = 10;

// winners: names once the game was played to the end ([] = draw); skipped: too small for the people here
function createPlan(games) {
  return { steps: games.map(game => ({ game, winners: null, skipped: false })), at: 0, over: false, champions: [] };
}

// A game was finished in this room. A game played on the side changes nothing here.
function finishStep(plan, game, winners, night) {
  if (!plan || plan.over || plan.steps[plan.at].game !== game) return;
  plan.steps[plan.at].winners = winners;
  if (plan.at === plan.steps.length - 1) close(plan, night);
}

// Move on to the next game that fits; returns it, or null when the night is over.
function advance(plan, fits, night) {
  for (let i = plan.at + 1; i < plan.steps.length; i++) {
    if (!fits(plan.steps[i].game)) { plan.steps[i].skipped = true; continue; }
    plan.at = i;
    return plan.steps[i].game;
  }
  close(plan, night);
  return null;
}

// The champion is a person: most wins of the night, shared when equal.
function close(plan, night) {
  plan.over = true;
  const people = night ? Array.from(night.rows.values()).filter(r => !r.bot) : [];
  const best = Math.max(0, ...people.map(r => r.wins));
  plan.champions = best ? people.filter(r => r.wins === best).map(r => ({ name: r.name, avatar: r.avatar, wins: r.wins })) : [];
}

module.exports = { MAX_STEPS, createPlan, finishStep, advance };
