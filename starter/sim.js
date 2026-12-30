/*
 * Neon Relay starter — frozen-API simulation skeleton stub (UMD).
 *
 * The full authoritative rules live in ../reference/sim.js (do not copy
 * until you implement them yourself). This stub preserves the exact
 * NeonRelaySim interface and snapshot shape documented in ../SIM-API.md
 * so starter/index.html boots cleanly with implemented: false and zero
 * console/page errors.
 *
 * TODO: implement gameplay rules, mulberry32 RNG, analytic raySphereSweep,
 * 50 ms grace resolution, obstacle pulse occlusion, ring speed changes,
 * shrink elimination, botInput, pause/resume/restart, and settlement.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NeonRelaySim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TICK_RATE = 60;
  var GRACE_TICKS = 3; // 50 ms at 60 Hz
  var FULL_TURN = 360000; // milli-degrees
  var LAYERS = [0, 1, 2, 1];

  var CONFIG_DEFAULTS = {
    seed: 42,
    durationSec: 60,
    players: 4,
    humans: 1,
    botsFill: true,
    graceTicks: GRACE_TICKS
  };

  function clampInt(v, lo, hi, fallback) {
    if (!Number.isInteger(v)) return fallback;
    return Math.min(hi, Math.max(lo, v));
  }

  function normalizeConfig(config) {
    config = config || {};
    var players = clampInt(config.players, 2, 4, CONFIG_DEFAULTS.players);
    var botsFill = config.botsFill !== false;
    var humans = botsFill
      ? clampInt(config.humans, 0, players, Math.min(CONFIG_DEFAULTS.humans, players))
      : players;
    return {
      seed: (Number.isInteger(config.seed) ? config.seed : CONFIG_DEFAULTS.seed) >>> 0,
      durationSec: clampInt(config.durationSec, 3, 600, CONFIG_DEFAULTS.durationSec),
      players: players,
      humans: humans,
      botsFill: botsFill,
      graceTicks: clampInt(config.graceTicks, 0, 12, GRACE_TICKS)
    };
  }

  function createGame(config) {
    var cfg = normalizeConfig(config);
    var players = [];
    for (var i = 0; i < cfg.players; i++) {
      var angle = Math.floor((i * FULL_TURN) / cfg.players);
      var rad = (angle / 1000) * Math.PI / 180;
      var layer = LAYERS[i];
      var height = 0.8 + layer * 0.5;
      players.push({
        id: i,
        bot: cfg.botsFill && i >= cfg.humans,
        alive: true,
        score: 0,
        combo: 0,
        bestCombo: 0,
        catches: 0,
        intercepts: 0,
        rescues: 0,
        angle: angle,
        laneRadius: 10,
        layer: layer,
        x: Math.cos(rad) * 10,
        y: height,
        z: Math.sin(rad) * 10,
        charging: false,
        chargePower: 0
      });
    }
    return {
      version: 1,
      config: cfg,
      seed: cfg.seed,
      tick: 0,
      tickRate: TICK_RATE,
      phase: 'ready',
      durationTicks: cfg.durationSec * TICK_RATE,
      discAngle: 0,
      discSpeed: 900,
      ringRadius: 10,
      shrinkStage: 0,
      rngCalls: 0,
      players: players,
      ball: {
        holder: 0,
        flying: false,
        from: null,
        target: null,
        angle: players[0].angle,
        radius: 10,
        height: players[0].y + 0.4,
        power: 0,
        overload: false,
        arriveTick: -1,
        x: players[0].x,
        y: players[0].y + 0.4,
        z: players[0].z
      },
      pulse: { angle: 0, activeAngle: null, active: false, nextTick: 600 },
      lastJudgement: null,
      winner: null,
      events: []
    };
  }

  function start(state) {
    // TODO: transition ready -> playing and emit 'start' event
    return state;
  }

  function step(state /*, inputs */) {
    // TODO: advance one 60 Hz tick (inputs, flight, grace, pulse, shrink, settle)
    return state;
  }

  function pause(state) {
    // TODO: transition playing -> paused (freeze tick)
    return state;
  }

  function resume(state) {
    // TODO: transition paused -> playing
    return state;
  }

  function restart(state, seed) {
    // TODO: reset state/scores/tick with optional seed and transition to playing
    return createGame(Object.assign({}, state.config, Number.isInteger(seed) ? { seed: seed } : {}));
  }

  function botInput(/* state, playerId */) {
    // TODO: deterministic rule bot returning { pressed: boolean }
    return { pressed: false };
  }

  function raySphereSweep(/* origin, direction, center, radius, maxDistance */) {
    // TODO: analytic swept ray-sphere intersection
    return { hit: false, t: null, distance: null, closestApproach: null, point: null };
  }

  function deepFreeze(obj) {
    if (obj && typeof obj === 'object') {
      Object.keys(obj).forEach(function (k) { deepFreeze(obj[k]); });
      Object.freeze(obj);
    }
    return obj;
  }

  function snapshot(state) {
    var snap = {
      version: state.version,
      seed: state.seed,
      tick: state.tick,
      tickRate: TICK_RATE,
      phase: state.phase,
      timeLeftSec: Math.max(0, (state.durationTicks - state.tick) / TICK_RATE),
      discAngle: state.discAngle,
      discSpeed: state.discSpeed,
      ringRadius: state.ringRadius,
      shrinkStage: state.shrinkStage,
      rngCalls: state.rngCalls,
      config: Object.assign({}, state.config),
      players: state.players.map(function (p) { return Object.assign({}, p); }),
      ball: Object.assign({}, state.ball),
      pulse: Object.assign({}, state.pulse),
      lastJudgement: state.lastJudgement,
      winner: state.winner,
      events: state.events.slice(-32)
    };
    return deepFreeze(JSON.parse(JSON.stringify(snap)));
  }

  return {
    TICK_RATE: TICK_RATE,
    GRACE_TICKS: GRACE_TICKS,
    CONFIG_DEFAULTS: CONFIG_DEFAULTS,
    createGame: createGame,
    start: start,
    step: step,
    pause: pause,
    resume: resume,
    restart: restart,
    snapshot: snapshot,
    botInput: botInput,
    raySphereSweep: raySphereSweep
  };
});
