/*
 * Neon Relay — pure simulation (UMD, browser + Node, no build step).
 *
 * FROZEN API v1 (2026-12-30). Changes require updating SIM-API.md,
 * requirements.md assertion map, and tests/sim.test.mjs together.
 *
 *   const sim = NeonRelaySim.createGame(config?)
 *   NeonRelaySim.start(state)
 *   NeonRelaySim.step(state, inputs)   // inputs: array per player {pressed:boolean}
 *   NeonRelaySim.pause(state) / resume(state) / restart(state, seed?)
 *   NeonRelaySim.snapshot(state)       // JSON-serializable, deep-frozen copy
 *   NeonRelaySim.botInput(state, playerId) -> {pressed:boolean}
 *   NeonRelaySim.raySphereSweep(origin, direction, center, radius, maxDistance)
 *   NeonRelaySim.CONFIG_DEFAULTS / TICK_RATE / GRACE_TICKS
 *
 * Rules summary (see requirements.md R1-R5):
 * - 60 Hz fixed tick. Angles are integer milli-degrees in the judgement layer;
 *   sin/cos only derive render/judgement coordinates.
 * - Holder: press-and-hold to charge, release to throw a directed pass.
 * - Receiver / interceptor: press (edge) while the ball flies to catch/steal.
 *   Judgement is an analytic swept ray-sphere intersection (no Ammo).
 * - Same-press grace: catch attempts within GRACE_TICKS (50 ms) of the first
 *   attempt in a flight are resolved together; closest judgement wins,
 *   exact ties share the catch (both score, lower id becomes holder).
 * - Overload rescue: an overcharged throw flies wide; any other alive player
 *   pressing in the rescue window saves it for bonus points.
 * - Multi-layer disc: seats sit on deck layers 0/1/2/1 (heights
 *   0.8/1.3/1.8/1.3). The catch ray is cast horizontally at the
 *   attempter's own layer height toward the ball's XZ position, so the
 *   Y (layer) difference enters closestApproach: same XZ on a far layer
 *   misses. An active obstacle-pulse sector occludes (blocks) catch
 *   rays from seats inside the sector: blocked attempts always miss.
 * - Obstacle pulse, ring speed changes, combo, shrinking-ring elimination.
 * - Bots use the exact same {pressed} input interface as humans.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NeonRelaySim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TICK_RATE = 60;
  var GRACE_TICKS = 3; // 50 ms at 60 Hz
  var FULL_TURN = 360000; // milli-degrees

  var CONFIG_DEFAULTS = {
    seed: 42,
    durationSec: 60,
    players: 4,        // total seats on the ring (2-4)
    humans: 1,         // seats 0..humans-1 human, rest bots (fill to players)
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

  // mulberry32: 32-bit state, integer-only, identical across JS engines.
  function rngNext(state) {
    state.rngState = (state.rngState + 0x6D2B79F5) >>> 0;
    state.rngCalls += 1;
    var t = state.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function normAngle(milliDeg) {
    var a = Math.round(milliDeg) % FULL_TURN;
    return a < 0 ? a + FULL_TURN : a;
  }

  function angleDiff(a, b) { // signed smallest diff a-b, milli-degrees
    var d = normAngle(a - b);
    return d > FULL_TURN / 2 ? d - FULL_TURN : d;
  }

  function polar(angleMilliDeg, radius, height) {
    var rad = (angleMilliDeg / 1000) * Math.PI / 180;
    return { x: Math.cos(rad) * radius, y: height, z: Math.sin(rad) * radius };
  }

  /*
   * Analytic swept ray-sphere intersection.
   * Ray: origin + t*direction, t in [0, maxDistance]. direction need not be
   * unit length; it is normalized internally. Returns
   * {hit, t, distance, closestApproach, point} — judgement detail is part of
   * the frozen contract and is exposed in snapshot().lastJudgement.
   */
  function raySphereSweep(origin, direction, center, radius, maxDistance) {
    var dx = direction.x, dy = direction.y, dz = direction.z;
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(len > 0) || !(radius >= 0)) {
      return { hit: false, t: null, distance: null, closestApproach: null, point: null };
    }
    dx /= len; dy /= len; dz /= len;
    var ox = origin.x - center.x, oy = origin.y - center.y, oz = origin.z - center.z;
    var b = ox * dx + oy * dy + oz * dz;
    var c = ox * ox + oy * oy + oz * oz - radius * radius;
    var disc = b * b - c;
    var closestT = Math.max(0, Math.min(maxDistance, -b));
    var cx = ox + dx * closestT, cy = oy + dy * closestT, cz = oz + dz * closestT;
    var closestApproach = Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (disc < 0) {
      return { hit: false, t: null, distance: null, closestApproach: closestApproach, point: null };
    }
    var sqrtDisc = Math.sqrt(disc);
    var t = -b - sqrtDisc;
    if (t < 0) t = -b + sqrtDisc; // origin inside sphere: exit point
    if (t < 0 || t > maxDistance) {
      return { hit: false, t: null, distance: null, closestApproach: closestApproach, point: null };
    }
    return {
      hit: true,
      t: t,
      distance: t,
      closestApproach: closestApproach,
      point: { x: origin.x + dx * t, y: origin.y + dy * t, z: origin.z + dz * t }
    };
  }

  function createGame(config) {
    var cfg = normalizeConfig(config);
    var state = {
      version: 1,
      config: cfg,
      seed: cfg.seed,
      rngState: cfg.seed >>> 0,
      rngCalls: 0,
      tick: 0,
      phase: 'ready', // ready | playing | paused | settlement
      durationTicks: cfg.durationSec * TICK_RATE,
      discAngle: 0, // milli-degrees, integer judgement layer
      discSpeed: 900, // milli-degrees per tick (54 deg/s)
      ringRadius: 10,
      shrinkStage: 0,
      pulse: { nextTick: 600, angle: 0, activeAngle: null, activeUntilTick: -1 },
      speedChangeTick: 900,
      players: [],
      ball: null,
      pendingAttempts: [], // catch attempts inside the grace window
      graceDeadlineTick: -1,
      lastJudgement: null,
      events: [],
      winner: null
    };
    for (var i = 0; i < cfg.players; i++) {
      state.players.push({
        id: i,
        bot: cfg.botsFill && i >= cfg.humans,
        alive: true,
        score: 0,
        combo: 0,
        bestCombo: 0,
        catches: 0,
        intercepts: 0,
        rescues: 0,
        held: false,
        chargeStartTick: -1,
        angleOffset: Math.floor(i * FULL_TURN / cfg.players),
        laneRadius: 10,
        layer: [0, 1, 2, 1][i],
        height: 0.8 + [0, 1, 2, 1][i] * 0.5
      });
    }
    state.ball = {
      holder: 0,
      flying: false,
      from: null,
      target: null,
      angle: state.players[0].angleOffset,
      radius: 10,
      height: 1.2,
      power: 0,
      overload: false,
      launchTick: -1,
      arriveTick: -1,
      resolved: true
    };
    state.pulse.angle = Math.floor(rngNext(state) * FULL_TURN);
    return state;
  }

  function playerAngle(state, p) {
    return normAngle(state.discAngle + p.angleOffset);
  }

  function playerPos(state, p) {
    return polar(playerAngle(state, p), p.laneRadius, p.height);
  }

  function ballPos(state) {
    return polar(state.ball.angle, state.ball.radius, state.ball.height);
  }

  function pushEvent(state, type, data) {
    var e = { tick: state.tick, type: type };
    if (data) for (var k in data) e[k] = data[k];
    state.events.push(e);
    if (state.events.length > 512) state.events.splice(0, state.events.length - 512);
  }

  function start(state) {
    if (state.phase === 'ready') {
      state.phase = 'playing';
      pushEvent(state, 'start', { seed: state.seed });
    }
    return state;
  }

  function pause(state) {
    if (state.phase === 'playing') state.phase = 'paused';
    return state;
  }

  function resume(state) {
    if (state.phase === 'paused') state.phase = 'playing';
    return state;
  }

  function restart(state, seed) {
    var cfg = Object.assign({}, state.config);
    if (Number.isInteger(seed)) cfg.seed = seed;
    var fresh = createGame(cfg);
    for (var k in fresh) state[k] = fresh[k];
    return start(state);
  }

  function alivePlayers(state) {
    return state.players.filter(function (p) { return p.alive; });
  }

  function nextAliveAfter(state, id) {
    for (var n = 1; n <= state.players.length; n++) {
      var p = state.players[(id + n) % state.players.length];
      if (p.alive && p.id !== id) return p.id;
    }
    return id;
  }

  function throwBall(state, thrower, power) {
    var target = nextAliveAfter(state, thrower.id);
    var overload = power >= 90;
    var flightTicks = Math.max(18, 54 - Math.floor(power / 3));
    state.ball = {
      holder: null,
      flying: true,
      from: thrower.id,
      target: target,
      angle: playerAngle(state, thrower),
      radius: thrower.laneRadius,
      launchRadius: thrower.laneRadius,
      height: thrower.height + 0.4,
      fromHeight: thrower.height + 0.4,
      toHeight: state.players[target].height + 0.4,
      power: power,
      overload: overload,
      launchTick: state.tick,
      arriveTick: state.tick + flightTicks,
      resolved: false
    };
    state.pendingAttempts = [];
    state.graceDeadlineTick = -1;
    pushEvent(state, 'throw', { from: thrower.id, target: target, power: power, overload: overload });
  }

  /*
   * Catch judgement for one attempt: cast a ray from the attempter toward the
   * ball's swept path position; hit quality = closest approach to the ball
   * centre. Perfect window: attempt within +/-6 ticks of arrival and
   * closestApproach <= 0.6. Catch window: +/-18 ticks and approach <= 1.6.
   * Rescue window (overload only): any alive non-thrower, +/-24 ticks.
   */
  function judgeAttempt(state, player) {
    var ball = state.ball;
    var dt = state.tick - ball.arriveTick;
    var origin = playerPos(state, player);
    var center = ballPos(state);
    // Horizontal ray at the attempter's layer height toward the ball XZ:
    // layer (Y) difference is part of the 3D closest approach.
    var dir = { x: center.x - origin.x, y: 0, z: center.z - origin.z };
    if (dir.x === 0 && dir.z === 0) dir = { x: 1, y: 0, z: 0 };
    var sweep = raySphereSweep(origin, dir, center, 1.6, 30);
    var dirLen = Math.hypot(dir.x, dir.z);
    var dirNorm = { x: dir.x / dirLen, y: 0, z: dir.z / dirLen };
    var proj = Math.max(0, (center.x - origin.x) * dirNorm.x +
      (center.z - origin.z) * dirNorm.z);
    var rayEnd = sweep.point || {
      x: origin.x + dirNorm.x * proj, y: origin.y,
      z: origin.z + dirNorm.z * proj
    };
    var blocked = state.pulse.activeAngle !== null &&
      state.tick <= state.pulse.activeUntilTick &&
      Math.abs(angleDiff(playerAngle(state, player),
        state.pulse.activeAngle)) <= 30000;
    var detail = {
      player: player.id,
      playerLayer: player.layer,
      targetLayer: ball.target !== null ? state.players[ball.target].layer : null,
      tick: state.tick,
      dtTicks: dt,
      hit: sweep.hit,
      blockedByObstacle: blocked,
      closestApproach: sweep.closestApproach,
      rayDistance: sweep.distance,
      rayOrigin: origin,
      rayDirection: dirNorm,
      rayEnd: rayEnd,
      overload: ball.overload,
      kind: 'miss'
    };
    if (!blocked && ball.overload && player.id !== ball.from && Math.abs(dt) <= 24 && sweep.hit) {
      detail.kind = 'rescue';
    } else if (!blocked && player.id === ball.target && Math.abs(dt) <= 6 && sweep.closestApproach <= 0.6) {
      detail.kind = 'perfect';
    } else if (!blocked && player.id === ball.target && Math.abs(dt) <= 18 && sweep.hit) {
      detail.kind = 'catch';
    } else if (!blocked && player.id !== ball.target && player.id !== ball.from &&
               Math.abs(dt) <= 6 && sweep.closestApproach <= 0.6) {
      detail.kind = 'intercept';
    }
    return detail;
  }

  function resolveAttempts(state) {
    var attempts = state.pendingAttempts;
    state.pendingAttempts = [];
    state.graceDeadlineTick = -1;
    if (!attempts.length) return;
    var aliveAttempts = attempts.filter(function (a) {
      return state.players[a.player] && state.players[a.player].alive;
    });
    if (!aliveAttempts.length) return;
    var scoring = aliveAttempts.filter(function (a) { return a.kind !== 'miss'; });
    if (!scoring.length) {
      state.lastJudgement = aliveAttempts[aliveAttempts.length - 1];
      return; // ball keeps flying; drop handled at arrival deadline
    }
    scoring.sort(function (a, b) {
      return (a.closestApproach - b.closestApproach) || (a.player - b.player);
    });
    // Defense-in-depth: keep at most one scoring attempt per player so a
    // player can never tie with themselves inside a grace window.
    var seenPlayers = {};
    scoring = scoring.filter(function (a) {
      if (seenPlayers[a.player]) return false;
      seenPlayers[a.player] = true;
      return true;
    });
    var best = scoring[0];
    var tied = scoring.filter(function (a) {
      return Math.abs(a.closestApproach - best.closestApproach) < 1e-9 && a.kind === best.kind;
    });
    tied.forEach(function (a) {
      var p = state.players[a.player];
      var pts = a.kind === 'perfect' ? 3 : a.kind === 'intercept' ? 3 : a.kind === 'rescue' ? 2 : 1;
      p.combo += 1;
      p.bestCombo = Math.max(p.bestCombo, p.combo);
      p.score += pts + Math.min(3, Math.floor(p.combo / 4));
      if (a.kind === 'intercept') p.intercepts += 1;
      else if (a.kind === 'rescue') p.rescues += 1;
      else p.catches += 1;
      pushEvent(state, a.kind, { player: a.player, points: pts, combo: p.combo, tied: tied.length > 1 });
    });
    var holder = state.players[best.player];
    state.ball = {
      holder: holder.id, flying: false, from: null, target: null,
      angle: playerAngle(state, holder), radius: holder.laneRadius, height: holder.height + 0.4,
      power: 0, overload: false, launchTick: -1, arriveTick: -1, resolved: true
    };
    state.lastJudgement = Object.assign({}, best, { tiedPlayers: tied.map(function (a) { return a.player; }) });
  }

  function dropBall(state) {
    var from = state.ball.from;
    if (from !== null && state.players[from]) state.players[from].combo = 0;
    var holderId = nextAliveAfter(state, from === null ? 0 : from);
    var holder = state.players[holderId];
    state.ball = {
      holder: holderId, flying: false, from: null, target: null,
      angle: playerAngle(state, holder), radius: holder.laneRadius, height: holder.height + 0.4,
      power: 0, overload: false, launchTick: -1, arriveTick: -1, resolved: true
    };
    pushEvent(state, 'drop', { from: from, holder: holderId });
  }

  function maybeShrink(state) {
    var frac = state.tick / state.durationTicks;
    var stage = frac >= 0.75 ? 2 : frac >= 0.5 ? 1 : 0;
    if (stage <= state.shrinkStage) return;
    state.shrinkStage = stage;
    state.ringRadius = stage === 1 ? 8 : 6;
    state.players.forEach(function (p) { p.laneRadius = state.ringRadius; });
    if (state.ball.holder !== null) state.ball.radius = state.ringRadius;
    var alive = alivePlayers(state);
    if (alive.length > 2) {
      var lowest = alive.slice().sort(function (a, b) {
        return (a.score - b.score) || (b.id - a.id);
      })[0];
      lowest.alive = false;
      lowest.combo = 0;
      lowest.chargeStartTick = -1;
      lowest.held = false;
      if (state.pendingAttempts.length) {
        state.pendingAttempts = state.pendingAttempts.filter(function (a) {
          return a.player !== lowest.id;
        });
        if (!state.pendingAttempts.length) state.graceDeadlineTick = -1;
      }
      pushEvent(state, 'eliminate', { player: lowest.id, stage: stage, ringRadius: state.ringRadius });
      if (state.ball.holder === lowest.id) dropBall(state);
      if (state.ball.flying && state.ball.target === lowest.id) {
        var newTarget = nextAliveAfter(state, lowest.id);
        state.ball.target = newTarget;
        state.ball.toHeight = state.players[newTarget].height + 0.4;
      }
    } else {
      pushEvent(state, 'shrink', { stage: stage, ringRadius: state.ringRadius });
    }
  }

  function maybePulseAndSpeed(state) {
    if (state.tick >= state.pulse.nextTick) {
      state.pulse.activeAngle = state.pulse.angle;
      state.pulse.activeUntilTick = state.tick + 30;
      state.pulse.nextTick = state.tick + 600 + Math.floor(rngNext(state) * 300);
      var holder = state.ball.holder;
      if (holder !== null) {
        var diff = Math.abs(angleDiff(playerAngle(state, state.players[holder]), state.pulse.angle));
        if (diff <= 30000) { // within 30 degrees of pulse sector
          state.players[holder].combo = 0;
          pushEvent(state, 'pulse-hit', { player: holder });
        }
      }
      pushEvent(state, 'pulse', { angle: state.pulse.angle });
      state.pulse.angle = Math.floor(rngNext(state) * FULL_TURN);
    }
    if (state.tick >= state.speedChangeTick) {
      state.speedChangeTick = state.tick + 900;
      var choices = [600, 900, 1200, 1500];
      state.discSpeed = choices[Math.floor(rngNext(state) * choices.length)];
      pushEvent(state, 'speed', { discSpeed: state.discSpeed });
    }
  }

  function settle(state) {
    state.phase = 'settlement';
    state.players.forEach(function (p) {
      p.chargeStartTick = -1;
      p.held = false;
    });
    state.pendingAttempts = [];
    state.graceDeadlineTick = -1;
    var alive = alivePlayers(state);
    var pool = alive.length ? alive : state.players;
    var best = Math.max.apply(null, pool.map(function (p) { return p.score; }));
    var winners = pool.filter(function (p) { return p.score === best; });
    state.winner = winners.length === 1 ? winners[0].id : null; // null = tie
    pushEvent(state, 'settlement', { winner: state.winner, bestScore: best });
  }

  function step(state, inputs) {
    if (state.phase !== 'playing') return state;
    inputs = inputs || [];
    state.tick += 1;
    state.discAngle = normAngle(state.discAngle + state.discSpeed);

    // Ball flight: angle sweeps from thrower sector toward target sector.
    if (state.ball.flying) {
      var span = Math.max(1, state.ball.arriveTick - state.ball.launchTick);
      var t = Math.min(1, (state.tick - state.ball.launchTick) / span);
      var targetAngle = playerAngle(state, state.players[state.ball.target]);
      var startAngle = state.ball.angle;
      if (state.tick === state.ball.launchTick + 1) state.ball._startAngle = startAngle;
      var fromAngle = state.ball._startAngle !== undefined ? state.ball._startAngle : startAngle;
      var wideAngle = state.ball.overload ? 15000 * t : 0;
      state.ball.angle = normAngle(fromAngle + angleDiff(targetAngle, fromAngle) * t + wideAngle);
      var lr = state.ball.launchRadius !== undefined ? state.ball.launchRadius : state.ringRadius;
      var baseRadius = lr + (state.ringRadius - lr) * t;
      state.ball.radius = state.ball.overload
        ? baseRadius + Math.sin(t * Math.PI) * 2.0 + 1.2 * t
        : baseRadius;
      state.ball.height = state.ball.fromHeight +
        (state.ball.toHeight - state.ball.fromHeight) * t +
        Math.sin(t * Math.PI) * (0.25 + state.ball.power / 400);
    } else if (state.ball.holder !== null) {
      state.ball.angle = playerAngle(state, state.players[state.ball.holder]);
      state.ball.radius = state.players[state.ball.holder].laneRadius;
      state.ball.height = state.players[state.ball.holder].height + 0.4;
    }

    // Inputs: edge detection with held latch (repeat presses ignored).
    var wasFlying = state.ball.flying;
    state.players.forEach(function (p) {
      var input = inputs[p.id] || { pressed: false };
      var pressed = !!input.pressed && p.alive;
      var edgeDown = pressed && !p.held;
      var edgeUp = !pressed && p.held;
      p.held = pressed;
      if (edgeDown) {
        if (state.ball.holder === p.id) {
          p.chargeStartTick = state.tick;
        } else if (wasFlying) {
          var alreadyQueued = state.pendingAttempts.some(function (a) {
            return a.player === p.id;
          });
          if (!alreadyQueued) {
            var detail = judgeAttempt(state, p);
            state.pendingAttempts.push(detail);
            if (state.graceDeadlineTick < 0) {
              state.graceDeadlineTick = state.tick + state.config.graceTicks;
            }
          }
        }
      }
      if (edgeUp && state.ball.holder === p.id && p.chargeStartTick >= 0) {
        var heldTicks = state.tick - p.chargeStartTick;
        p.chargeStartTick = -1;
        var power = Math.min(100, Math.round(heldTicks * 100 / 60));
        throwBall(state, p, Math.max(10, power));
      }
    });

    if (state.graceDeadlineTick >= 0 && state.tick >= state.graceDeadlineTick) {
      resolveAttempts(state);
    }
    if (state.ball.flying && state.tick > state.ball.arriveTick + 24) {
      resolveAttempts(state);
      if (state.ball.flying) dropBall(state);
    }

    maybePulseAndSpeed(state);
    maybeShrink(state);

    if (state.tick >= state.durationTicks) settle(state);
    return state;
  }

  /*
   * Rule bot through the same {pressed} interface. Deterministic: decisions
   * depend only on state (tick, ball, scores), never on wall clock/random.
   */
  function botInput(state, playerId) {
    var p = state.players[playerId];
    if (!p || !p.alive || state.phase !== 'playing') return { pressed: false };
    if (state.ball.holder === playerId) {
      // Catch-press latch: a bot that caught while holding must release for
      // one tick first, otherwise no edge-down ever starts the charge and
      // the relay deadlocks with the bot holding forever.
      if (p.chargeStartTick < 0 && p.held) return { pressed: false };
      if (p.chargeStartTick < 0) return { pressed: true };
      var held = state.tick - p.chargeStartTick;
      var targetHold = 24 + ((state.seed + playerId * 7 + state.tick) % 18); // 40-70 power
      return { pressed: held < targetHold };
    }
    if (state.ball.flying && state.ball.target === playerId) {
      // Deterministic per-flight timing offset (-12..+12 ticks) so bot
      // catches mix perfect and ordinary catches instead of always perfect.
      var offset = ((state.seed ^ Math.imul(state.ball.launchTick, 31) ^
        Math.imul(playerId, 17)) >>> 0) % 25 - 12;
      return { pressed: state.ball.arriveTick - state.tick === offset };
    }
    if (state.ball.flying && state.ball.overload && state.ball.from !== playerId) {
      var dt2 = state.ball.arriveTick - state.tick;
      return { pressed: dt2 <= 4 && dt2 >= -4 };
    }
    return { pressed: false };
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
      players: state.players.map(function (p) {
        var pos = playerPos(state, p);
        return {
          id: p.id, bot: p.bot, alive: p.alive, score: p.score,
          combo: p.combo, bestCombo: p.bestCombo, catches: p.catches,
          intercepts: p.intercepts, rescues: p.rescues,
          angle: playerAngle(state, p), laneRadius: p.laneRadius, layer: p.layer,
          x: pos.x, y: pos.y, z: pos.z,
          charging: p.chargeStartTick >= 0,
          chargePower: p.chargeStartTick >= 0
            ? Math.min(100, Math.round((state.tick - p.chargeStartTick) * 100 / 60)) : 0
        };
      }),
      ball: {
        holder: state.ball.holder, flying: state.ball.flying,
        from: state.ball.from, target: state.ball.target,
        angle: state.ball.angle, radius: state.ball.radius, height: state.ball.height,
        power: state.ball.power, overload: state.ball.overload,
        arriveTick: state.ball.arriveTick,
        x: ballPos(state).x, y: ballPos(state).y, z: ballPos(state).z
      },
      pulse: {
        angle: state.pulse.angle,
        activeAngle: state.pulse.activeAngle,
        active: state.tick <= state.pulse.activeUntilTick,
        nextTick: state.pulse.nextTick
      },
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
    raySphereSweep: raySphereSweep,
    _internals: { normAngle: normAngle, angleDiff: angleDiff, judgeAttempt: judgeAttempt }
  };
});
