import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Sim = require('../reference/sim.js');

function runTicks(state, ticks, inputFn) {
  for (let i = 0; i < ticks; i++) {
    const inputs = state.players.map((p) =>
      inputFn ? inputFn(state, p.id) : (p.bot ? Sim.botInput(state, p.id) : { pressed: false }));
    Sim.step(state, inputs);
  }
  return state;
}

test('ray-sphere sweep: hit, miss, inside, maxDistance', () => {
  const hit = Sim.raySphereSweep({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 1, 30);
  assert.equal(hit.hit, true);
  assert.ok(Math.abs(hit.distance - 4) < 1e-9);
  assert.ok(hit.closestApproach < 1e-9);

  const miss = Sim.raySphereSweep({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 5, y: 3, z: 0 }, 1, 30);
  assert.equal(miss.hit, false);
  assert.ok(Math.abs(miss.closestApproach - 3) < 1e-9);

  const inside = Sim.raySphereSweep({ x: 5, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 2, 30);
  assert.equal(inside.hit, true);
  assert.ok(Math.abs(inside.distance - 2) < 1e-9);

  const tooFar = Sim.raySphereSweep({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 50, y: 0, z: 0 }, 1, 30);
  assert.equal(tooFar.hit, false);

  const degenerate = Sim.raySphereSweep({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 1, 30);
  assert.equal(degenerate.hit, false);
});

test('seed reproducibility: same seed + bot inputs => identical snapshot', () => {
  const a = Sim.start(Sim.createGame({ seed: 42, durationSec: 10, humans: 0 }));
  const b = Sim.start(Sim.createGame({ seed: 42, durationSec: 10, humans: 0 }));
  runTicks(a, 600);
  runTicks(b, 600);
  assert.deepEqual(Sim.snapshot(a), Sim.snapshot(b));
  assert.equal(a.phase, 'settlement');
});

test('different seed diverges (pulse/speed schedule)', () => {
  const a = Sim.start(Sim.createGame({ seed: 42, durationSec: 30, humans: 0 }));
  const b = Sim.start(Sim.createGame({ seed: 43, durationSec: 30, humans: 0 }));
  runTicks(a, 1800);
  runTicks(b, 1800);
  assert.notDeepEqual(
    a.events.filter((e) => e.type === 'pulse' || e.type === 'speed'),
    b.events.filter((e) => e.type === 'pulse' || e.type === 'speed'));
});

test('charge and throw: holder releases, ball flies to next alive player', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  assert.equal(s.ball.holder, 0);
  Sim.step(s, [{ pressed: true }, {}, {}, {}]); // charge start
  runTicks(s, 30, () => ({ pressed: false })); // note: player0 released on first of these
  // The release above threw immediately; redo deterministically:
  const s2 = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  for (let i = 0; i < 30; i++) Sim.step(s2, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s2, [{ pressed: false }, {}, {}, {}]); // release at ~50 power
  assert.equal(s2.ball.flying, true);
  assert.equal(s2.ball.from, 0);
  assert.equal(s2.ball.target, 1);
  assert.ok(s2.ball.power >= 40 && s2.ball.power <= 60);
  assert.equal(s2.ball.overload, false);
});

test('overload throw flies wide and can be rescued', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  for (let i = 0; i < 60; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s, [{ pressed: false }, {}, {}, {}]); // power 100 => overload
  assert.equal(s.ball.overload, true);
  // Player 2 rescues near arrival.
  while (s.tick < s.ball.arriveTick - 1) Sim.step(s, [{}, {}, {}, {}]);
  Sim.step(s, [{}, {}, { pressed: true }, {}]);
  runTicks(s, 10, () => ({ pressed: false }));
  assert.equal(s.ball.holder, 2);
  assert.ok(s.players[2].rescues >= 1);
  assert.ok(s.players[2].score > 0);
  assert.equal(s.lastJudgement.kind, 'rescue');
});

test('catch window boundary: press at arrival catches, late press drops', () => {
  function scenario(pressOffset) {
    const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
    for (let i = 0; i < 30; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
    Sim.step(s, [{ pressed: false }, {}, {}, {}]);
    const arrive = s.ball.arriveTick;
    while (s.tick < arrive + pressOffset) Sim.step(s, [{}, {}, {}, {}]);
    Sim.step(s, [{}, { pressed: true }, {}, {}]);
    runTicks(s, 40, () => ({ pressed: false }));
    return s;
  }
  const caught = scenario(0);
  assert.equal(caught.ball.holder, 1);
  assert.ok(caught.players[1].catches + caught.players[1].intercepts >= 0);
  assert.ok(['catch', 'perfect'].includes(caught.lastJudgement.kind));

  const late = scenario(30); // beyond catch+drop deadline
  assert.notEqual(late.ball.holder, 1);
  assert.ok(late.events.some((e) => e.type === 'drop'));
});

test('same-press grace: attempts within 50ms resolve together', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  for (let i = 0; i < 30; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s, [{ pressed: false }, {}, {}, {}]);
  while (s.tick < s.ball.arriveTick - 1) Sim.step(s, [{}, {}, {}, {}]);
  Sim.step(s, [{}, { pressed: true }, {}, {}]); // target attempts
  Sim.step(s, [{}, {}, { pressed: true }, {}]); // interceptor 1 tick later, inside grace
  runTicks(s, 10, () => ({ pressed: false }));
  assert.ok(s.lastJudgement);
  assert.ok(Array.isArray(s.lastJudgement.tiedPlayers));
  assert.ok(s.ball.holder !== null);
});

test('held latch: repeat presses do not retrigger charge', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  for (let i = 0; i < 10; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  const chargeStart = s.players[0].chargeStartTick;
  for (let i = 0; i < 10; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  assert.equal(s.players[0].chargeStartTick, chargeStart);
});

test('pause freezes tick; settlement locks input; restart clears scores', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 3, humans: 0 }));
  runTicks(s, 60);
  Sim.pause(s);
  const tickAtPause = s.tick;
  runTicks(s, 60);
  assert.equal(s.tick, tickAtPause);
  Sim.resume(s);
  runTicks(s, 300);
  assert.equal(s.phase, 'settlement');
  const scores = s.players.map((p) => p.score);
  runTicks(s, 60, () => ({ pressed: true }));
  assert.deepEqual(s.players.map((p) => p.score), scores);
  Sim.restart(s, 42);
  assert.equal(s.phase, 'playing');
  assert.equal(s.tick, 0);
  assert.ok(s.players.every((p) => p.score === 0));
});

test('shrink elimination at 50% and 75% with 4 players', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 10, humans: 0 }));
  runTicks(s, 600);
  const elims = s.events.filter((e) => e.type === 'eliminate');
  assert.equal(elims.length, 2);
  assert.equal(s.players.filter((p) => p.alive).length, 2);
  assert.equal(s.ringRadius, 6);
});

test('bots fill seats and a bot-only match settles with a winner or tie', () => {
  const s = Sim.start(Sim.createGame({ seed: 7, durationSec: 10, humans: 1, players: 4 }));
  assert.deepEqual(s.players.map((p) => p.bot), [false, true, true, true]);
  runTicks(s, 600, (state, id) => Sim.botInput(state, id));
  assert.equal(s.phase, 'settlement');
  assert.ok(s.winner === null || (s.winner >= 0 && s.winner < 4));
  const totalCatches = s.players.reduce((n, p) => n + p.catches + p.intercepts + p.rescues, 0);
  assert.ok(totalCatches > 0, 'bots should complete at least one catch');
});

test('snapshot is JSON-serializable and frozen', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 10, humans: 0 }));
  runTicks(s, 120);
  const snap = Sim.snapshot(s);
  assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap);
  assert.ok(Object.isFrozen(snap));
  assert.ok(Object.isFrozen(snap.players));
  assert.throws(() => { snap.tick = 999; }, TypeError);
});

test('config clamping and fallback', () => {
  const s = Sim.createGame({ seed: -1, durationSec: 9999, players: 9, humans: 9 });
  assert.equal(s.config.seed, 4294967295);
  assert.equal(s.config.durationSec, 600);
  assert.equal(s.config.players, 4);
  assert.equal(s.config.humans, 4);
  const bad = Sim.createGame({ seed: 'x', durationSec: 1.5, players: 'y' });
  assert.equal(bad.config.seed, 42);
  assert.equal(bad.config.durationSec, 60);
  assert.equal(bad.config.players, 4);
  const pureBad = Sim.createGame({ players: -2, humans: -2, botsFill: false });
  assert.equal(pureBad.config.players, 2);
  assert.equal(pureBad.config.humans, 2);
  assert.equal(pureBad.config.botsFill, false);
  assert.ok(pureBad.players.every((p) => !p.bot));
});

test('bot relay does not deadlock after a catch (held latch release)', () => {
  const state = Sim.createGame({ seed: 42, durationSec: 60, players: 4, humans: 0 });
  Sim.start(state);
  for (let i = 0; i < 3600 && state.phase === 'playing'; i++) {
    Sim.step(state, state.players.map((p) => Sim.botInput(state, p.id)));
  }
  const throws = state.events.filter((e) => e.type === 'throw').length;
  assert.ok(throws >= 10, `expected sustained relay, got ${throws} throws in events window`);
  assert.equal(state.phase, 'settlement');
});

test('true 3D ray: same XZ, different layer misses; same layer hits', () => {
  // Horizontal ray at layer-0 height toward a ball centre directly above
  // the same XZ point but 2.4 units higher: closest approach is the Y gap.
  const miss = Sim.raySphereSweep({ x: 0, y: 0.8, z: 0 }, { x: 1, y: 0, z: 0 },
    { x: 5, y: 3.2, z: 0 }, 1.6, 30);
  assert.equal(miss.hit, false);
  assert.ok(Math.abs(miss.closestApproach - 2.4) < 1e-9);
  const hit = Sim.raySphereSweep({ x: 0, y: 0.8, z: 0 }, { x: 1, y: 0, z: 0 },
    { x: 5, y: 1.2, z: 0 }, 1.6, 30);
  assert.equal(hit.hit, true);
  // In-game: raise the flying ball far above the target layer at arrival;
  // the target press must judge miss despite perfect timing/XZ.
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  for (let i = 0; i < 30; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s, [{ pressed: false }, {}, {}, {}]);
  while (s.tick < s.ball.arriveTick - 1) Sim.step(s, [{}, {}, {}, {}]);
  s.ball.fromHeight += 3; s.ball.toHeight += 3; // ball now 3 units above layer
  Sim.step(s, [{}, { pressed: true }, {}, {}]);
  runTicks(s, 10, () => ({ pressed: false }));
  assert.equal(s.lastJudgement.kind, 'miss');
  assert.equal(s.lastJudgement.playerLayer, 1);
  assert.equal(s.lastJudgement.targetLayer, 1);
  assert.equal(s.lastJudgement.blockedByObstacle, false);
  assert.ok(s.lastJudgement.closestApproach > 1.6);
  assert.ok(s.lastJudgement.rayOrigin && s.lastJudgement.rayDirection &&
    s.lastJudgement.rayEnd);
  assert.equal(s.lastJudgement.rayDirection.y, 0);
});

test('obstacle pulse sector blocks catch ray (occlusion)', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  for (let i = 0; i < 30; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s, [{ pressed: false }, {}, {}, {}]);
  while (s.tick < s.ball.arriveTick - 1) Sim.step(s, [{}, {}, {}, {}]);
  // Activate pulse sector centred on the target seat.
  const snap = Sim.snapshot(s);
  s.pulse.activeAngle = snap.players[1].angle;
  s.pulse.activeUntilTick = s.tick + 30;
  Sim.step(s, [{}, { pressed: true }, {}, {}]);
  runTicks(s, 10, () => ({ pressed: false }));
  assert.equal(s.lastJudgement.kind, 'miss');
  assert.equal(s.lastJudgement.blockedByObstacle, true);
  assert.equal(s.players[1].catches, 0);
});

test('overload throw genuinely flies wide outside ring and off target angle', () => {
  const normal = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  for (let i = 0; i < 30; i++) Sim.step(normal, [{ pressed: true }, {}, {}, {}]);
  Sim.step(normal, [{ pressed: false }, {}, {}, {}]); // power 50, normal
  const normalArrive = normal.ball.arriveTick;
  while (normal.tick < Math.floor((normal.ball.launchTick + normalArrive) / 2)) {
    Sim.step(normal, [{}, {}, {}, {}]);
  }
  const normalMidRadius = normal.ball.radius;
  while (normal.tick < normalArrive) Sim.step(normal, [{}, {}, {}, {}]);
  const normalEndAngleDiff = Math.abs(
    Sim._internals.angleDiff(normal.ball.angle, Sim.snapshot(normal).players[normal.ball.target].angle),
  );
  assert.equal(normalMidRadius, normal.ringRadius);
  assert.ok(normalEndAngleDiff <= 1, `normal pass should arrive on target, diff=${normalEndAngleDiff}`);

  const over = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4 }));
  for (let i = 0; i < 60; i++) Sim.step(over, [{ pressed: true }, {}, {}, {}]);
  Sim.step(over, [{ pressed: false }, {}, {}, {}]); // power 100, overload
  assert.equal(over.ball.overload, true);
  const overArrive = over.ball.arriveTick;
  while (over.tick < Math.floor((over.ball.launchTick + overArrive) / 2)) {
    Sim.step(over, [{}, {}, {}, {}]);
  }
  const overMidRadius = over.ball.radius;
  assert.ok(overMidRadius > over.ringRadius + 1.5, `overload mid-flight radius ${overMidRadius} should swing wide outside ${over.ringRadius}`);
  while (over.tick < overArrive) Sim.step(over, [{}, {}, {}, {}]);
  const overEndAngleDiff = Math.abs(
    Sim._internals.angleDiff(over.ball.angle, Sim.snapshot(over).players[over.ball.target].angle),
  );
  assert.ok(over.ball.radius > over.ringRadius + 0.5, `overload arrival radius ${over.ball.radius} should stay wide`);
  assert.ok(overEndAngleDiff >= 10000, `overload arrival angle diff ${overEndAngleDiff} should deviate >=10 deg`);
});

test('grace window double-press by same player cannot self-tie or double-score', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, humans: 4, botsFill: false }));
  for (let i = 0; i < 30; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s, [{ pressed: false }, {}, {}, {}]);
  while (s.tick < s.ball.arriveTick - 1) Sim.step(s, [{}, {}, {}, {}]);
  // Target P2 presses at arriveTick, releases at +1, presses AGAIN at +2 (inside 3-tick grace).
  Sim.step(s, [{}, { pressed: true }, {}, {}]);
  Sim.step(s, [{}, { pressed: false }, {}, {}]);
  Sim.step(s, [{}, { pressed: true }, {}, {}]);
  Sim.step(s, [{}, { pressed: false }, {}, {}]);
  assert.equal(s.players[1].score, 3);
  assert.equal(s.players[1].catches, 1);
  assert.equal(s.players[1].combo, 1);
  assert.deepEqual(s.lastJudgement.tiedPlayers, [1]);
});

test('shrink elimination purges pendingAttempts so eliminated player cannot score or deadlock ball', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 10, players: 4, humans: 4, botsFill: false }));
  const idle = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }];
  s.players[0].score = 2;
  s.players[1].score = 3;
  s.players[2].score = 3;
  s.players[3].score = 0;
  while (s.tick < 236) Sim.step(s, idle);
  for (let i = 0; i < 24; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s, idle); // release at tick 261 -> arrives tick 302
  while (s.tick < 298) Sim.step(s, idle);
  Sim.step(s, [{}, {}, {}, { pressed: true }]); // tick 299 intercept queued inside grace window
  assert.equal(s.pendingAttempts.length, 1);
  Sim.step(s, idle); // tick 300 shrink eliminates P3
  assert.equal(s.players[3].alive, false);
  assert.equal(s.pendingAttempts.length, 0);
  while (s.tick < 303) Sim.step(s, idle);
  assert.equal(s.players[3].score, 0);
  assert.notEqual(s.ball.holder, 3);
  // Let flight resolve to drop; ball must land on an alive holder.
  while (s.ball.flying && s.tick < 360) Sim.step(s, idle);
  assert.equal(s.ball.flying, false);
  assert.ok(s.ball.holder !== null && s.players[s.ball.holder].alive);
});

test('shrink elimination while holder is charging clears charging state', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 10, players: 4, humans: 4, botsFill: false }));
  const idle = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }];
  s.players[0].score = 0;
  s.players[1].score = 3;
  s.players[2].score = 3;
  s.players[3].score = 3;
  while (s.tick < 290) Sim.step(s, idle);
  for (let i = 0; i < 10; i++) Sim.step(s, [{ pressed: true }, {}, {}, {}]); // crosses tick 300 shrink
  for (let i = 0; i < 20; i++) Sim.step(s, idle);
  const snap = Sim.snapshot(s);
  assert.equal(snap.players[0].alive, false);
  assert.equal(snap.players[0].charging, false);
  assert.equal(snap.players[0].chargePower, 0);
  assert.ok(snap.ball.holder !== null && snap.players[snap.ball.holder].alive);
});

test('mid-flight shrink updates redirected target height and converges ball radius', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 10, players: 4, humans: 4, botsFill: false }));
  const idle = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }];
  s.players[0].score = 5;
  s.players[1].score = 5;
  s.players[2].score = 2;
  s.players[3].score = 0;
  // Pass P0 -> P1 cleanly first.
  Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s, idle);
  while (s.tick < s.ball.arriveTick) Sim.step(s, idle);
  Sim.step(s, [{}, { pressed: true }, {}, {}]);
  for (let i = 0; i < 5; i++) Sim.step(s, idle);
  assert.equal(s.ball.holder, 1);
  // Advance past stage-1 shrink (tick 300 eliminates P3, ringRadius -> 8).
  while (s.tick < 430) Sim.step(s, idle);
  for (let i = 0; i < 4; i++) Sim.step(s, [{}, { pressed: true }, {}, {}]);
  Sim.step(s, idle); // P1 throws to P2 (layer 2), arrives after stage-2 shrink (tick 450).
  assert.equal(s.ball.target, 2);
  while (s.tick < s.ball.arriveTick) Sim.step(s, idle);
  assert.equal(s.ball.target, 0); // redirected to P0 (layer 0)
  assert.equal(s.ball.toHeight, s.players[0].height + 0.4);
  assert.ok(Math.abs(s.ball.height - (s.players[0].height + 0.4)) < 1e-6);
  assert.ok(Math.abs(s.ball.radius - s.ringRadius) < 1e-6);
  // Exact-timing press by redirected target P0 should score perfect.
  Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  for (let i = 0; i < 5; i++) Sim.step(s, idle);
  assert.equal(s.lastJudgement.kind, 'perfect');
  assert.ok(s.lastJudgement.closestApproach <= 0.6);
});

test('same-tick throw release and opponent press has no seat-order bias or launch-tick rescue', () => {
  const idle = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }];
  // Case 1: P0 (lower id) holds 60 ticks for 100-power overload and releases on same tick P1 (higher id) presses.
  const s1 = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, players: 4, humans: 4, botsFill: false, graceTicks: 0 }));
  for (let i = 0; i < 60; i++) Sim.step(s1, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s1, [{ pressed: false }, { pressed: true }, {}, {}]);
  assert.equal(s1.ball.flying, true);
  assert.equal(s1.ball.from, 0);
  assert.equal(s1.pendingAttempts.length, 0);
  assert.equal(s1.players[1].rescues, 0);

  // Case 2: symmetric — P2 holds ball and releases on same tick P1 (lower id) presses.
  const s2 = Sim.start(Sim.createGame({ seed: 42, durationSec: 60, players: 4, humans: 4, botsFill: false, graceTicks: 0 }));
  // Pass P0 -> P1 -> P2 cleanly first.
  Sim.step(s2, [{ pressed: true }, {}, {}, {}]);
  Sim.step(s2, idle);
  while (s2.tick < s2.ball.arriveTick) Sim.step(s2, idle);
  Sim.step(s2, [{}, { pressed: true }, {}, {}]);
  Sim.step(s2, idle);
  Sim.step(s2, [{}, { pressed: true }, {}, {}]);
  Sim.step(s2, idle);
  while (s2.tick < s2.ball.arriveTick) Sim.step(s2, idle);
  Sim.step(s2, [{}, {}, { pressed: true }, {}]);
  Sim.step(s2, idle);
  assert.equal(s2.ball.holder, 2);
  for (let i = 0; i < 60; i++) Sim.step(s2, [{}, {}, { pressed: true }, {}]);
  Sim.step(s2, [{}, { pressed: true }, { pressed: false }, {}]);
  assert.equal(s2.ball.flying, true);
  assert.equal(s2.ball.from, 2);
  assert.equal(s2.pendingAttempts.length, 0);
  assert.equal(s2.players[1].rescues, 0);
});

test('shrink tick immediately syncs held ball radius to new ringRadius', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 10, players: 4, humans: 4, botsFill: false }));
  const idle = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }];
  s.players[0].score = 5;
  s.players[1].score = 5;
  s.players[2].score = 5;
  s.players[3].score = 0;
  while (s.tick < 299) Sim.step(s, idle);
  assert.equal(s.ringRadius, 10);
  assert.equal(s.ball.radius, 10);
  Sim.step(s, idle); // tick 300 triggers stage-1 shrink while P0 holds ball
  assert.equal(s.tick, 300);
  assert.equal(s.ringRadius, 8);
  assert.equal(s.ball.holder, 0);
  assert.equal(s.ball.radius, 8);
});

test('settlement clears active charging latch and pending attempts', () => {
  const s = Sim.start(Sim.createGame({ seed: 42, durationSec: 3, players: 4, humans: 4, botsFill: false }));
  const idle = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }];
  while (s.tick < s.durationTicks - 10) Sim.step(s, idle);
  while (s.phase === 'playing') Sim.step(s, [{ pressed: true }, {}, {}, {}]);
  const snap = Sim.snapshot(s);
  assert.equal(snap.phase, 'settlement');
  assert.ok(snap.players.every((p) => p.charging === false && p.chargePower === 0));
  assert.equal(s.pendingAttempts.length, 0);
  assert.equal(s.graceDeadlineTick, -1);
});


