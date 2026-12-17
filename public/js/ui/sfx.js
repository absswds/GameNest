// public/js/ui/sfx.js
// Lightweight synthesized Web Audio sound effects with per-sound rate limiting,
// lazy user-gesture AudioContext unlock, and shared gn_muted toggle support.
(function (root) {
  'use strict';

  var MUTE_KEY = 'gn_muted';
  var DEFAULT_VOLUME = 0.25;

  var PRESETS = {
    tap:    { durationMs: 40,  minIntervalMs: 35 },
    hit:    { durationMs: 70,  minIntervalMs: 60 },
    wall:   { durationMs: 85,  minIntervalMs: 60 },
    score:  { durationMs: 210, minIntervalMs: 100 },
    goal:   { durationMs: 240, minIntervalMs: 120 },
    win:    { durationMs: 460, minIntervalMs: 300 },
    lose:   { durationMs: 420, minIntervalMs: 300 },
    dice:   { durationMs: 190, minIntervalMs: 150 },
    tick:   { durationMs: 35,  minIntervalMs: 60 },
    pop:    { durationMs: 85,  minIntervalMs: 50 },
    whoosh: { durationMs: 140, minIntervalMs: 80 },
    wrong:  { durationMs: 160, minIntervalMs: 100 },
  };

  var audioCtx = null;
  var masterGain = null;
  var masterVolume = DEFAULT_VOLUME;
  var lastPlayedAt = Object.create(null);
  var gestureBound = false;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function nowMs() {
    if (root.performance && typeof root.performance.now === 'function') {
      return root.performance.now();
    }
    return Date.now();
  }

  function isMuted() {
    try {
      return !!(root.localStorage && root.localStorage.getItem(MUTE_KEY) === '1');
    } catch (e) {
      return false;
    }
  }

  function getVolume() {
    return masterVolume;
  }

  function setVolume(v) {
    var n = Number(v);
    if (!Number.isFinite(n)) return masterVolume;
    masterVolume = clamp(n, 0, 1);
    try {
      if (masterGain && audioCtx) {
        masterGain.gain.setValueAtTime(masterVolume, audioCtx.currentTime);
      }
    } catch (e) {}
    return masterVolume;
  }

  function getNoiseBuffer(ac) {
    if (ac._gnSfxNoise) return ac._gnSfxNoise;
    var sr = ac.sampleRate || 44100;
    var len = Math.max(1, Math.floor(sr * 0.25));
    var buf = ac.createBuffer(1, len, sr);
    var ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    ac._gnSfxNoise = buf;
    return buf;
  }

  function unlock() {
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return false;
      if (!audioCtx || audioCtx.state === 'closed') {
        audioCtx = new AC();
        masterGain = audioCtx.createGain();
        masterGain.gain.setValueAtTime(masterVolume, audioCtx.currentTime);
        masterGain.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        var p = audioCtx.resume();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function bindGestureUnlock() {
    if (gestureBound || typeof document === 'undefined' || !document.addEventListener) return;
    gestureBound = true;
    var onGesture = function () { unlock(); };
    document.addEventListener('pointerdown', onGesture, { passive: true, capture: true });
    document.addEventListener('touchstart', onGesture, { passive: true, capture: true });
    document.addEventListener('keydown', onGesture, { passive: true, capture: true });
    document.addEventListener('click', onGesture, { passive: true, capture: true });
  }

  function playOsc(ac, dest, type, f0, f1, startTime, dur, peakGain) {
    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), startTime);
    if (f1 && f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), startTime + dur);
    }
    var g0 = Math.max(0.0001, peakGain);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(g0, startTime + Math.min(0.006, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.01);
  }

  function playNoise(ac, dest, filterType, freq0, freq1, q, startTime, dur, peakGain) {
    var src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    var flt = ac.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(Math.max(40, freq0), startTime);
    if (freq1 && freq1 !== freq0) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, freq1), startTime + dur);
    }
    if (flt.Q && q) flt.Q.setValueAtTime(q, startTime);
    var g = ac.createGain();
    var g0 = Math.max(0.0001, peakGain);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(g0, startTime + Math.min(0.006, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(startTime);
    src.stop(startTime + dur + 0.01);
  }

  function synthesize(name, ac, dest, vol, pitch) {
    var t = ac.currentTime;
    var p = pitch;
    var v = vol;

    if (name === 'tap') {
      playOsc(ac, dest, 'sine', 680 * p, 420 * p, t, 0.036, 0.35 * v);
    } else if (name === 'hit') {
      playOsc(ac, dest, 'triangle', 210 * p, 68 * p, t, 0.06, 0.65 * v);
      playNoise(ac, dest, 'bandpass', 1500 * p, 900 * p, 2.0, t, 0.035, 0.4 * v);
    } else if (name === 'wall') {
      playOsc(ac, dest, 'sine', 135 * p, 52 * p, t, 0.08, 0.55 * v);
    } else if (name === 'score') {
      playOsc(ac, dest, 'sine', 587 * p, 587 * p, t, 0.09, 0.4 * v);
      playOsc(ac, dest, 'sine', 880 * p, 880 * p, t + 0.075, 0.13, 0.45 * v);
    } else if (name === 'goal') {
      playOsc(ac, dest, 'triangle', 523 * p, 523 * p, t, 0.08, 0.4 * v);
      playOsc(ac, dest, 'triangle', 659 * p, 659 * p, t + 0.06, 0.08, 0.42 * v);
      playOsc(ac, dest, 'sine', 784 * p, 784 * p, t + 0.12, 0.12, 0.48 * v);
    } else if (name === 'win') {
      playOsc(ac, dest, 'triangle', 523 * p, 523 * p, t, 0.1, 0.38 * v);
      playOsc(ac, dest, 'triangle', 659 * p, 659 * p, t + 0.085, 0.1, 0.4 * v);
      playOsc(ac, dest, 'triangle', 784 * p, 784 * p, t + 0.17, 0.1, 0.42 * v);
      playOsc(ac, dest, 'sine', 1046 * p, 1046 * p, t + 0.255, 0.2, 0.48 * v);
    } else if (name === 'lose') {
      playOsc(ac, dest, 'triangle', 330 * p, 310 * p, t, 0.12, 0.38 * v);
      playOsc(ac, dest, 'triangle', 294 * p, 270 * p, t + 0.12, 0.12, 0.36 * v);
      playOsc(ac, dest, 'sine', 220 * p, 175 * p, t + 0.24, 0.18, 0.42 * v);
    } else if (name === 'dice') {
      var offsets = [0, 0.042, 0.088, 0.138];
      var freqs = [1900, 2400, 1700, 2200];
      for (var i = 0; i < offsets.length; i++) {
        playNoise(ac, dest, 'bandpass', freqs[i] * p, freqs[i] * 0.7 * p, 2.4, t + offsets[i], 0.028, 0.42 * v);
        playOsc(ac, dest, 'triangle', 950 * p, 520 * p, t + offsets[i], 0.02, 0.18 * v);
      }
    } else if (name === 'tick') {
      playOsc(ac, dest, 'sine', 1050 * p, 820 * p, t, 0.03, 0.28 * v);
    } else if (name === 'pop') {
      playOsc(ac, dest, 'sine', 300 * p, 720 * p, t, 0.075, 0.45 * v);
    } else if (name === 'whoosh') {
      playNoise(ac, dest, 'bandpass', 420 * p, 1600 * p, 1.4, t, 0.135, 0.45 * v);
    } else if (name === 'wrong') {
      playOsc(ac, dest, 'sawtooth', 220 * p, 145 * p, t, 0.15, 0.25 * v);
    }
  }

  function play(name, opts) {
    if (!name || !Object.prototype.hasOwnProperty.call(PRESETS, name)) return false;
    if (isMuted()) return false;
    if (!audioCtx || audioCtx.state === 'closed') return false;

    var preset = PRESETS[name];
    var minGap = (opts && typeof opts.minIntervalMs === 'number' && opts.minIntervalMs >= 0)
      ? opts.minIntervalMs
      : preset.minIntervalMs;
    var now = nowMs();
    var last = lastPlayedAt[name];
    if (last !== undefined && (now - last) < minGap) return false;

    try {
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        var rp = audioCtx.resume();
        if (rp && typeof rp.catch === 'function') rp.catch(function () {});
      }
      var vol = opts && opts.volume !== undefined ? clamp(Number(opts.volume) || 0, 0.05, 1.5) : 1;
      var pitch = opts && opts.pitch !== undefined ? clamp(Number(opts.pitch) || 1, 0.4, 2.5) : 1;
      var dest = masterGain || audioCtx.destination;
      synthesize(name, audioCtx, dest, vol, pitch);
      lastPlayedAt[name] = now;
      return true;
    } catch (e) {
      return false;
    }
  }

  function reset() {
    lastPlayedAt = Object.create(null);
  }

  bindGestureUnlock();

  root.GNSfx = {
    PRESETS: PRESETS,
    play: play,
    unlock: unlock,
    isMuted: isMuted,
    getVolume: getVolume,
    setVolume: setVolume,
    reset: reset,
  };
})(typeof window !== 'undefined' ? window : globalThis);
