'use strict';
// Pure per-seat turn detection derived from each game's handleMove and playerView.
// Never reads server-side secrets; works solely from the seat's playerView.

const OVER_PHASES = {
  over: true,
  finished: true,
  gameover: true,
  matchEnd: true,
  ended: true,
};

function isGameOver(view) {
  if (!view || typeof view !== 'object') return false;
  if (view.winner !== null && view.winner !== undefined) return true;
  if (view.loser !== null && view.loser !== undefined) return true; // oldmaid
  if (view.gameOver === true) return true;
  if (typeof view.phase === 'string' && OVER_PHASES[view.phase]) return true;
  return false;
}

function isMyTurn(gameId, view, seat) {
  if (!view || typeof view !== 'object') return false;
  if (!Number.isInteger(seat) || seat < 0) return false;
  if (isGameOver(view)) return false;
  // In monopoly, phase 'waiting' means waiting for the current player to roll dice.
  if (view.phase === 'waiting' && gameId !== 'monopoly') return false;

  switch (gameId) {
    case 'drawguess': {
      if (view.mode === 'stage') {
        if (view.phase === 'choosing') return seat === view.drawerIndex;
        if (view.phase === 'playing') {
          if (seat === view.drawerIndex) return true;
          if (view.myTask && view.myTask.correct) return false;
          if (view.correct && view.correct[seat]) return false;
          return true;
        }
        return false;
      }
      // whisper mode
      if (view.phase === 'choosing') {
        if (Array.isArray(view.chain) && view.chain[0]) return view.chain[0].playerIndex === seat;
        return !!(view.myTask && view.myTask.type === 'choose');
      }
      if (view.phase === 'playing') {
        const step = Array.isArray(view.chain) ? view.chain[view.currentStep] : null;
        return !!(step && step.playerIndex === seat && !step.done);
      }
      if (view.phase === 'reveal') {
        return !(view.votes && view.votes[seat]);
      }
      return false;
    }

    case 'quizrace':
      return view.phase === 'question' && !(Array.isArray(view.answered) && view.answered[seat]);

    case 'reflexparty':
      return view.phase === 'play' && !(Array.isArray(view.submitted) && view.submitted[seat]);

    case 'hearts':
      if (view.phase === 'passing') {
        if (view.passDirection === 'none') return true;
        if (view.myPassCards) return false;
        if (Array.isArray(view.passSubmitted) && view.passSubmitted.includes(seat)) return false;
        if (view.passSubmissions && view.passSubmissions[seat]) return false;
        return true;
      }
      return view.phase === 'playing' && view.currentPlayer === seat;

    case 'go9':
      if (view.phase === 'scoring') return !(Array.isArray(view.accepted) && view.accepted[seat]);
      return view.phase === 'playing' && view.currentPlayer === seat;

    case 'codewords':
      if (view.phase === 'role') return !(view.wishes && view.wishes[seat] !== undefined);
      if (view.phase === 'clue') {
        return seat % 2 === view.team && Array.isArray(view.chiefs) && view.chiefs[view.team] === seat;
      }
      if (view.phase === 'guess') {
        return seat % 2 === view.team && Array.isArray(view.chiefs) && view.chiefs[view.team] !== seat;
      }
      return false;

    case 'mole':
      if (view.phase === 'role') return !(Array.isArray(view.ready) && view.ready.includes(seat));
      if (view.phase === 'team') return view.leader === seat;
      if (view.phase === 'vote') {
        if (Array.isArray(view.voted)) return !view.voted.includes(seat);
        return !(view.votes && view.votes[seat] !== undefined);
      }
      if (view.phase === 'mission') {
        if (!Array.isArray(view.team) || !view.team.includes(seat)) return false;
        if (Array.isArray(view.played)) return !view.played.includes(seat);
        return !(view.cards && view.cards[seat] !== undefined);
      }
      if (view.phase === 'guess') return view.guesser === seat;
      return false;

    case 'doudizhu':
      if (view.phase === 'continue_vote') {
        return !!(
          view.continueVoting &&
          !view.continueVoting.resolved &&
          view.continueVoting.votes &&
          view.continueVoting.votes[seat] === undefined
        );
      }
      if (view.phase === 'roundEnd') return true;
      if (view.phase === 'bidding') return view.currentBidder === seat;
      return view.phase === 'playing' && view.currentPlayer === seat;

    case 'guandan':
      if (view.phase === 'roundEnd') return !(Array.isArray(view.continueReady) && view.continueReady[seat]);
      if (view.phase === 'returnTribute') {
        return Array.isArray(view.pendingTribute) && view.pendingTribute.some((t) => t && t.to === seat && !t.back);
      }
      return view.phase === 'playing' && view.currentPlayer === seat;

    case 'paodekuai':
      if (view.phase === 'roundEnd') return true;
      return view.phase === 'playing' && view.currentPlayer === seat;

    case 'blackjack':
      if (view.phase === 'bet') {
        return (
          Array.isArray(view.status) && view.status[seat] === 'betting' &&
          Array.isArray(view.bets) && view.bets[seat] === 0 &&
          Array.isArray(view.chips) && view.chips[seat] > 0
        );
      }
      if (view.phase === 'play') {
        return view.currentPlayer === seat && (!Array.isArray(view.status) || view.status[seat] === 'playing');
      }
      if (view.phase === 'settle') {
        const out = Array.isArray(view.status) && view.status[seat] === 'out';
        const ready = Array.isArray(view.continueReady) && !!view.continueReady[seat];
        return !out && !ready;
      }
      return false;

    case 'liarsdice':
      if (view.phase === 'playing') {
        return view.currentPlayer === seat && (!Array.isArray(view.diceCounts) || view.diceCounts[seat] > 0);
      }
      if (view.phase === 'reveal') {
        const alive = !Array.isArray(view.diceCounts) || view.diceCounts[seat] > 0;
        const ready = Array.isArray(view.continueReady) && !!view.continueReady[seat];
        return alive && !ready;
      }
      return false;

    case 'liarsbar':
      if (Array.isArray(view.alive) && view.alive[seat] === false) return false;
      if (view.phase === 'shooting') return view.currentShooter === seat;
      return view.phase === 'playing' && view.currentPlayer === seat;

    case 'turtlesoup':
      if (view.phase === 'pick') return view.host === seat;
      if (view.phase === 'ask') {
        if (view.host === seat) return true;
        if (view.hostAway) return true;
        if (view.talkMode === 'chat') {
          const feed = Array.isArray(view.feed) ? view.feed : [];
          return !feed.some((it) => it && it.kind === 'q' && it.p === seat && !it.a);
        }
        return false;
      }
      return view.phase === 'reveal';

    case 'charades':
      if (view.phase === 'ready' || view.phase === 'play' || view.phase === 'review') {
        return view.lead === seat;
      }
      return false;

    case 'werewolf': {
      const myRole = view.myRole !== undefined
        ? view.myRole
        : (Array.isArray(view.roles) ? view.roles[seat] : null);
      const isAlive = Array.isArray(view.alive) && !!view.alive[seat];
      if (view.phase === 'night_wolf') {
        if (!isAlive) return false;
        if (myRole === 'wolf') return !(view.wolfVotes && view.wolfVotes[seat] !== undefined);
        if (myRole === 'seer') return !view.seerDone;
        return false;
      }
      if (view.phase === 'night_witch') return isAlive && myRole === 'witch' && !view.witchDone;
      if (view.phase === 'sheriff_sign') return isAlive && !(view.runs && view.runs[seat] !== undefined);
      // Dead players still give last words during speech phase.
      if (view.phase === 'speech') return Array.isArray(view.speakers) && view.speakers[view.speakerPos] === seat;
      if (view.phase === 'discuss') return isAlive && !(view.ready && view.ready[seat]);
      if (view.phase === 'vote') {
        return Array.isArray(view.voters) && view.voters.includes(seat) && !(view.votes && view.votes[seat] !== undefined);
      }
      if (view.phase === 'hunter' || view.phase === 'badge') return view.actor === seat;
      return false;
    }

    case 'sanguo':
      return !!(view.ask && view.ask.to === seat);

    case 'undercover':
      if (Array.isArray(view.alive) && !view.alive[seat]) return false;
      if (view.phase === 'speech') return Array.isArray(view.speakers) && view.speakers[view.speakerPos] === seat;
      if (view.phase === 'vote') {
        if (Array.isArray(view.votedSeats) && view.votedSeats.includes(seat)) return false;
        return !(view.votes && view.votes[seat] !== undefined);
      }
      return false;

    case 'davinci':
      if (Array.isArray(view.eliminated) && view.eliminated[seat]) return false;
      if (view.phase === 'init_place') {
        return !!(Array.isArray(view.initJokerQueue) && view.initJokerQueue[0] && view.initJokerQueue[0].playerIdx === seat);
      }
      if (view.phase === 'penalty') return view.penaltyPlayer === seat;
      if (view.phase === 'draw' || view.phase === 'place' || view.phase === 'guess') {
        return view.currentPlayer === seat;
      }
      return false;

    case 'uno':
      if (view.pendingRoulette) return view.pendingRoulette.target === seat;
      return view.pendingChallenge ? view.pendingChallenge.target === seat : view.currentPlayer === seat;

    case 'exploding-kittens':
      if (Array.isArray(view.alive) && view.alive[seat] === false) return false;
      return (view.phase === 'play' || view.phase === 'draw' || view.phase === 'place') && view.currentPlayer === seat;

    case 'battleship':
      if (view.phase === 'placing') {
        if (view.bsSkills && !view.myCaptain) return true; // ships down, captain still to pick
        const totalShips = (Array.isArray(view.shipSizes) && view.shipSizes.length) || 5;
        return !Array.isArray(view.placedCount) || view.placedCount[seat] < totalShips;
      }
      return view.phase === 'shooting' && view.currentPlayer === seat;

    case 'twentyfour':
      if (view.phase !== 'playing') return false;
      if (
        view.roundTime > 0 &&
        view.playerSubmissions &&
        view.playerSubmissions[seat] &&
        view.playerSubmissions[seat].correct
      ) {
        return false;
      }
      return true;

    case 'sudoku':
      if (typeof view.eliminated === 'boolean') return !view.eliminated;
      return !(Array.isArray(view.eliminated) && view.eliminated[seat]);

    case 'minesweeper':
      return !Array.isArray(view.alive) || view.alive[seat] !== false;

    case '2048':
      if (typeof view.alive === 'boolean') return view.alive;
      return !Array.isArray(view.alive) || !!view.alive[seat];

    case 'sheeptile':
      return view.phase === 'playing' && Array.isArray(view.players) && !!view.players[seat] && !view.players[seat].eliminated;

    case 'monopoly':
      if (view.tradeOffer) return view.tradeOffer.to === seat;
      if (view.currentPlayer !== seat) return false;
      if (Array.isArray(view.eliminated) && view.eliminated[seat]) return view.phase === 'end_turn';
      return view.phase === 'waiting' || view.phase === 'landed' || view.phase === 'end_turn';

    case 'mahjong-sichuan':
    case 'mahjong-cantonese':
      if (gameId === 'mahjong-sichuan' && Array.isArray(view.winners) && view.winners.includes(seat)) return false;
      if (view.phase === 'claim') {
        return !!(view.claim && Array.isArray(view.claim.order) && view.claim.order[view.claim.idx] === seat);
      }
      if (view.phase === 'swap' || view.phase === 'void' || view.phase === 'play') {
        return view.currentPlayer === seat;
      }
      return false;

    case 'texas':
      if (view.phase === 'showdown') return false;
      if (Array.isArray(view.folded) && view.folded[seat]) return false;
      if (Array.isArray(view.allIn) && view.allIn[seat]) return false;
      if (Array.isArray(view.out) && view.out[seat]) return false;
      return view.currentPlayer === seat;

    case 'oldmaid':
      if (Array.isArray(view.handSizes) && view.handSizes[seat] <= 0) return false;
      return view.currentPlayer === seat;

    case 'numberbomb':
      if (Array.isArray(view.lives) && view.lives[seat] <= 0) return false;
      return view.currentPlayer === seat;

    case 'minigolf':
      if (Array.isArray(view.balls) && view.balls[seat] && view.balls[seat].done) return false;
      return view.currentPlayer === seat;

    case 'pool':
      return (view.phase === 'ball_in_hand' || view.phase === 'shoot') && view.currentPlayer === seat;

    case 'rummikub':
      return (view.phase === 'play' || view.phase === 'manipulate') && view.currentPlayer === seat;

    case 'bigtwo':
    case 'flightchess':
    case 'tictactoe':
    case 'gomoku':
    case 'connect4':
    case 'reversi':
    case 'checkers':
    case 'chess':
    case 'chinesechess':
    case 'jungle':
    case 'wallrace':
      return view.currentPlayer === seat;

    case 'truthdare':
      return true;

    case 'snakebattle':
      return !Array.isArray(view.snakes) || !!(view.snakes[seat] && view.snakes[seat].alive);

    case 'suikabattle':
      return view.phase === 'playing' && (!Array.isArray(view.eliminated) || !view.eliminated[seat]);

    case 'airhockey':
      return seat === 0 || seat === 1;

    case 'bubblegulp':
      return !Array.isArray(view.players) || !!(view.players[seat] && view.players[seat].alive);

    default:
      return Number.isInteger(view.currentPlayer) && view.currentPlayer >= 0 ? view.currentPlayer === seat : false;
  }
}

function turnHint(gameId, view, seat) {
  if (!view || typeof view !== 'object') return undefined;
  const p = view.phase;
  switch (gameId) {
    case 'uno':
      if (view.pendingRoulette && view.pendingRoulette.target === seat) {
        return 'Colour roulette: send {"rouletteColor":"red"|"yellow"|"green"|"blue"} and draw until that colour shows up.';
      }
      break;
    case 'doudizhu':
      if (p === 'continue_vote') return 'Send {"action":"continue_vote","vote":"yes"} or {"action":"continue_vote","vote":"no"} to vote on continuing.';
      if (p === 'roundEnd') return 'Round ended: send {"action":"next_round"} to start the next round.';
      break;
    case 'guandan':
      if (p === 'roundEnd') return 'Round ended: send {"action":"next_round"} when ready for the next round.';
      break;
    case 'paodekuai':
      if (p === 'roundEnd') return 'Round ended: send {"action":"next_round"} to start the next round.';
      break;
    case 'blackjack':
      if (p === 'settle') return 'Round settled: send {"type":"next"} when ready for the next round.';
      break;
    case 'liarsdice':
      if (p === 'reveal') return 'Round revealed: send {"type":"next"} when ready for the next round.';
      break;
    case 'turtlesoup':
      if (p === 'reveal') return 'Truth revealed: send {"type":"next"} to advance to the next host.';
      if (p === 'ask' && view.host !== seat && view.hostAway) {
        return 'Host is away: any seated player may send {"type":"reveal"} to reveal the truth.';
      }
      break;
    case 'go9':
      if (p === 'scoring') return 'Scoring phase: send {"type":"accept"} to confirm, {"type":"mark","row":r,"col":c} to toggle a dead group, or {"type":"resume"} to play on.';
      break;
    case 'codewords':
      if (p === 'role') return 'Role selection: send {"type":"role","chief":true} or {"type":"role","chief":false}.';
      break;
    case 'mole':
      if (p === 'role') return 'Role check: send {"type":"ready"} to confirm you saw your role.';
      break;
    case 'hearts':
      if (p === 'passing') {
        return view.passDirection === 'none'
          ? 'No-pass round: send {"cards":[]} or wait to begin.'
          : 'Passing phase: send {"cards":[3 card ids]} to pass 3 cards.';
      }
      break;
    case 'drawguess':
      if (view.mode === 'whisper' && p === 'reveal') {
        return 'Reveal phase: state.word is the original word and state.chain the steps (look at drawings with get_canvas(step:n)). Send {"type":"vote_match","value":"match"} or {"type":"vote_match","value":"drift"}.';
      }
      if (view.mode === 'whisper' && view.myTask) {
        const t = view.myTask;
        if (t.type === 'choose') return 'Pick a word: send {"type":"choose_word","index":0..' + Math.max(0, ((t.options && t.options.length) || 3) - 1) + '} (state.myTask.options).';
        if (t.type === 'draw') return 'Draw "' + (t.word || t.prevContent) + '": call draw(svg). One call is your whole drawing and submits it.';
        if (t.type === 'guess') return 'Guess the attached drawing (get_canvas shows it again): send {"type":"submit","content":"your guess"}.';
      }
      if (view.mode === 'stage' && p === 'playing' && seat !== view.drawerIndex) {
        return 'You are guessing: send {"type":"stage_guess","text":"..."} as often as you like.';
      }
      if (view.mode === 'stage' && p === 'playing' && seat === view.drawerIndex) {
        return 'You are the drawer: call draw(svg) to draw your word (check with get_canvas(grid:true)).';
      }
      if (view.mode === 'stage' && p === 'choosing' && seat === view.drawerIndex) {
        return 'Pick a word: send {"type":"choose_word","index":0..' + Math.max(0, ((view.myTask && view.myTask.options && view.myTask.options.length) || 3) - 1) + '}.';
      }
      break;
    case 'battleship':
      if (p === 'placing') {
        if (view.bsSkills && !view.myCaptain) return 'Skills are on: pick a captain with {"type":"captain","captain":"air"|"torpedo"|"scout"|"shield"}, and place every ship of state.shipSizes.';
        return 'Place your next ship: {"r":row,"c":col,"orientation":"h"|"v","size":n}, in the order of state.shipSizes.';
      }
      break;
    case 'werewolf':
      if (p === 'discuss') return 'Discussion phase: optionally chat, then send {"type":"ready"} when ready to vote.';
      if (p === 'speech') return 'Your turn to speak: optionally send {"type":"chat","text":"..."}, then send {"type":"end_speech"}.';
      break;
    default:
      break;
  }
  return undefined;
}

module.exports = { isMyTurn, isGameOver, turnHint };
