// bots/mole.js — reasons over every possible set of moles; reads only its own playerView
const { botName } = require('./lib/bot-name');
const { getDifficulty } = require('./lib/difficulty');
const { isMole, MOLES, playerView } = require('../games/mole');

exports.name = 'mole';

const NOISE = { easy: 0.3, normal: 0.12, hard: 0.03 }; // chance of an answer from the gut

const INSIDER = 0.5; // how clearly the votes of the informant are expected to follow the truth

function subsets(list, k) {
  if (k === 0) return [[]];
  const out = [];
  for (let i = 0; i + k <= list.length; i++) for (const rest of subsets(list.slice(i + 1), k - 1)) out.push([list[i], ...rest]);
  return out;
}

// Chance that each seat is a mole, from what happened at the table plus `sure` (seats known to be moles)
// and `clean` (seats known not to be). `votes`: how much the public votes count.
function suspicion(v, sure, clean, votes) {
  const n = v.numPlayers, count = MOLES[n];
  const open = [];
  for (let i = 0; i < n; i++) if (!sure.includes(i) && !clean.includes(i)) open.push(i);
  const p = new Array(n).fill(0);
  let total = 0;
  for (const rest of subsets(open, Math.max(0, count - sure.length))) {
    const set = new Set([...sure, ...rest]);
    let w = 1;
    for (const m of v.missions) {
      const bad = m.team.filter((i) => set.has(i)).length;
      if (bad < m.fails) { w = 0; break; }
      // A mole on the team usually spoils the mission, less often the first one
      const spoil = m.round === 0 ? 0.55 : 0.8;
      w *= m.fails > 0 ? 1 : Math.pow(1 - spoil, bad);
    }
    if (!w) continue;
    for (const t of v.teamLog) {
      const bad = t.team.some((i) => set.has(i));
      t.votes.forEach((ok, i) => { if (set.has(i)) w *= ok === bad ? 1 + votes : 1 - votes; });
      if (set.has(t.leader) && !bad) w *= 0.75;
    }
    // If this set is the true one, somebody outside it is the informant and has mostly voted that way
    let insider = 0;
    for (let i = 0; i < n; i++) {
      if (set.has(i)) continue;
      let like = 1;
      for (const t of v.teamLog) if (t.round < 4 && t.attempt < 4) like *= t.votes[i] !== t.team.some((x) => set.has(x)) ? 1 + INSIDER : 1 - INSIDER;
      insider += like;
    }
    w *= insider / (n - count);
    total += w;
    for (const i of set) p[i] += w;
  }
  return total ? p.map((x) => x / total) : p.map((_, i) => (sure.includes(i) ? 1 : clean.includes(i) ? 0 : count / n));
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex),
  getMove(state) {
    // The server hands over the full state: look only at what this seat may see
    const v = state.known ? state : playerView(state, playerIndex);
    const me = playerIndex, role = v.roles[me], bad = isMole(role);
    const noise = NOISE[getDifficulty(state)] || NOISE.normal;
    const gut = () => Math.random() < noise;
    if (v.phase === 'role') return { type: 'ready' };

    const knownMoles = v.known.filter((k) => k.as === 'mole').map((k) => k.seat);
    // What an outsider would think, and what this seat thinks
    const outside = suspicion(v, [], [], 0.08);
    // The informant must not be right all the time (the moles are watching): now and then it votes like
    // somebody who knows nothing, more often while a wrong team does little harm
    const hide = role === 'informant' && v.phase === 'vote' && Math.random() < (v.round < 2 ? 0.8 : v.round === 2 ? 0.5 : 0.1);
    const mine = bad ? outside : suspicion(v, hide ? [] : knownMoles, [me], 0.08);
    const size = v.teamSizes[v.round], need = v.need[v.round];
    const won = v.missions.filter((m) => m.ok).length, lost = v.missions.length - won;
    const moles = bad ? [me, ...knownMoles] : knownMoles;
    const inTeam = (team) => team.filter((i) => moles.includes(i)).length;

    if (v.phase === 'team') {
      const order = [];
      for (let i = 0; i < v.numPlayers; i++) if (i !== me) order.push({ i, s: (bad ? outside[i] : mine[i]) + Math.random() * (gut() ? 1 : 0.05) });
      order.sort((a, b) => a.s - b.s);
      const team = [me];
      if (bad) {
        // Bring exactly as many moles as the mission needs, and otherwise the most trusted faces
        const mates = order.filter((o) => moles.includes(o.i)), others = order.filter((o) => !moles.includes(o.i));
        while (team.length < need && mates.length) team.push(mates.shift().i);
        while (team.length < size) team.push((others.shift() || mates.shift()).i);
      } else for (const o of order) if (team.length < size) team.push(o.i);
      return { type: 'send', team };
    }

    if (v.phase === 'vote') {
      const last = v.refused >= 4;
      if (bad) {
        if (last) return { type: 'vote', ok: gut() }; // five refusals win the game for the moles
        const can = inTeam(v.team) >= need;
        if (gut()) return { type: 'vote', ok: Math.random() < 0.5 };
        return { type: 'vote', ok: can || (v.round === 0 && Math.random() < 0.6) || (won < 2 && Math.random() < 0.25) };
      }
      if (last) return { type: 'vote', ok: true };
      if (gut()) return { type: 'vote', ok: Math.random() < 0.5 };
      // Compare the team with the best one this seat could build
      const risk = (team) => 1 - team.reduce((q, i) => q * (1 - (i === me ? 0 : mine[i])), 1);
      const best = mine.map((s, i) => ({ s, i })).filter((o) => o.i !== me).sort((a, b) => a.s - b.s).slice(0, size - 1).map((o) => o.i).concat(me);
      const slack = v.round === 0 ? 0.35 : v.team.includes(me) ? 0.2 : 0.12;
      return { type: 'vote', ok: risk(v.team) <= risk(best) + slack };
    }

    if (v.phase === 'mission') {
      if (!bad) return { type: 'mission', ok: true };
      const here = v.team.filter((i) => moles.includes(i)).sort((a, b) => a - b);
      if (won >= 2 || lost >= 2) return { type: 'mission', ok: here.length < need };
      if (here.length < need) return { type: 'mission', ok: true };
      if (v.round === 0 && size === 2 && Math.random() < 0.5) return { type: 'mission', ok: true };
      // Only as many fail cards as needed: two of them give away two people
      if (here.indexOf(me) >= need && !gut()) return { type: 'mission', ok: true };
      return { type: 'mission', ok: false };
    }

    // Guess: who voted as if they knew?
    let best = -1, top = -Infinity;
    for (let i = 0; i < v.numPlayers; i++) {
      if (moles.includes(i)) continue;
      let s = Math.random() * (gut() ? 6 : 0.8);
      for (const t of v.teamLog) {
        const dirty = t.team.some((x) => moles.includes(x));
        const weight = 1 + 0.4 * (2 - Math.min(2, t.round)); // early knowledge is the most telling
        if (t.votes[i] !== dirty) s += weight; else s -= weight;
        if (t.leader === i) s += dirty ? -2 : 1;
      }
      if (s > top) { top = s; best = i; }
    }
    return { type: 'guess', target: best };
  },
});
