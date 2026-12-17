(function() {
  // Time left on a server deadline, without trusting this device's wall clock: phones are often
  // seconds off the server, so `state.deadline - Date.now()` is wrong there. The server sends the
  // milliseconds left (state.msLeft) with every state; from the moment a state arrives only the
  // local monotonic clock counts. Use this wherever the time left decides what a player can do.
  var arrivals = new WeakMap();

  // Remember when a state arrived. room-client calls it for every message that carries one.
  function stamp(state) {
    if (state && !arrivals.has(state)) arrivals.set(state, performance.now());
  }

  // Milliseconds left now on the deadline of this state object; 0 when it has none.
  function msLeft(state) {
    if (!state || !(state.msLeft > 0)) return 0;
    stamp(state);
    return Math.max(0, state.msLeft - (performance.now() - arrivals.get(state)));
  }

  window.ServerClock = { stamp: stamp, msLeft: msLeft };
})();
