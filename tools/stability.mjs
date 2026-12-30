// 20-game headless stability run for Neon Relay (ClawHunt #16640).
//
// Runs the pure-logic sim (reference/sim.js, UMD) with bots filling all
// 4 seats — no DOM, no PlayCanvas, no browser. This is sim-layer
// stability evidence only; rendering/HUD/offline-request evidence comes
// from the Playwright suite (PlayCanvas v2.25.0 bundled in vendor/).
//
// Duration choice: full 60 s matches (the default match length), not a
// shortened 10 s equivalent. Headless 60 Hz stepping is cheap
// (20 games x 3600 ticks), and full length exercises every timed
// mechanism at its real schedule: obstacle pulses, ring speed changes,
// shrink/elimination at 50%/75%, and settlement. A 10 s run would
// compress the shrink stages but also cut pulse/speed coverage, so it
// is only a fallback via --duration if a slower machine needs it.
//
// Seed matrix: seed 42 twice (runs 1-2, final snapshots must be
// byte-identical) plus 18 fixed seeds, including the uint32 edge
// 4294967295. Fixed table => any failure reproduces from its seed.
//
// Per-game invariants (checked every tick unless noted):
//   - settles within the time limit (phase 'settlement' by
//     durationTicks + 60 tick slack; loop hard-capped, no hang)
//   - winner is null (tie) or a legal player id 0..players-1, and a
//     non-null winner holds the best score among alive players
//   - ringRadius monotonic non-increasing, values within {10, 8, 6}
//   - no NaN/Infinity anywhere in the snapshot (deep scan every
//     60 ticks and at settlement; core numeric fields every tick)
//   - every score finite, >= 0, and non-decreasing per player
//   - event stream contains 'settlement' (and 'start')
//
// Output: logs/stability-metrics.json (per-game detail + summary) and a console
// summary. Exit 1 on any invariant failure, printing the reproducible
// seed(s). Usage: node tools/stability.mjs [--duration=60] [--out=path]
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Sim = require('../reference/sim.js');

const SEEDS = [
  42, 42, // reproducibility pair: identical seed + bot inputs
  1, 2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37,
  101, 2024, 31337, 65535, 4294967295
];
const PLAYERS = 4;

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? 'true'] : [a, 'true'];
  })
);
const durationSec = Number.isInteger(Number(args.duration)) && Number(args.duration) > 0
  ? Number(args.duration)
  : 60;
const outPath = args.out
  ? resolve(process.cwd(), args.out)
  : fileURLToPath(new URL('../logs/stability-metrics.json', import.meta.url));
const pkgRoot = fileURLToPath(new URL('..', import.meta.url));

function deepFinite(value, path, bad) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) bad.push(path);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => deepFinite(v, `${path}[${i}]`, bad));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) deepFinite(v, `${path}.${k}`, bad);
  }
  return bad;
}

function runGame(seed, runIndex) {
  const failures = [];
  const fail = (msg) => failures.push(msg);
  const t0 = performance.now();

  const state = Sim.start(Sim.createGame({
    seed, durationSec, players: PLAYERS, humans: 0, botsFill: true
  }));
  if (!state.players.every((p) => p.bot)) fail('bots did not fill all seats');

  const durationTicks = durationSec * Sim.TICK_RATE;
  const tickCap = durationTicks + 600; // hard cap: a hang is a failure, not a stall
  const eventCounts = {};
  const counted = new Set(); // event object identity; sim caps events at 512
  const ringSequence = [state.ringRadius];
  let prevRing = state.ringRadius;
  let prevScores = state.players.map((p) => p.score);
  let settleTick = null;

  const collectEvents = () => {
    for (const e of state.events) {
      if (!counted.has(e)) {
        counted.add(e);
        eventCounts[e.type] = (eventCounts[e.type] || 0) + 1;
      }
    }
  };
  collectEvents();

  while (state.phase === 'playing' && state.tick < tickCap) {
    const inputs = state.players.map((p) => Sim.botInput(state, p.id));
    Sim.step(state, inputs);
    collectEvents();

    if (state.ringRadius > prevRing) {
      fail(`tick ${state.tick}: ringRadius increased ${prevRing} -> ${state.ringRadius}`);
    }
    if (![10, 8, 6].includes(state.ringRadius)) {
      fail(`tick ${state.tick}: ringRadius ${state.ringRadius} not in {10,8,6}`);
    }
    if (state.ringRadius !== prevRing) ringSequence.push(state.ringRadius);
    prevRing = state.ringRadius;

    state.players.forEach((p, i) => {
      if (!Number.isFinite(p.score) || p.score < 0) {
        fail(`tick ${state.tick}: player ${p.id} score ${p.score}`);
      }
      if (p.score < prevScores[i]) {
        fail(`tick ${state.tick}: player ${p.id} score decreased ${prevScores[i]} -> ${p.score}`);
      }
    });
    prevScores = state.players.map((p) => p.score);

    const core = [state.discAngle, state.discSpeed, state.ringRadius,
      state.ball.angle, state.ball.radius, state.ball.height, state.ball.power];
    if (!core.every(Number.isFinite)) {
      fail(`tick ${state.tick}: non-finite core field ${JSON.stringify(core)}`);
    }

    if (state.tick % 60 === 0 || state.phase === 'settlement') {
      const bad = deepFinite(Sim.snapshot(state), 'snapshot', []);
      if (bad.length) fail(`tick ${state.tick}: non-finite snapshot fields ${bad.join(', ')}`);
    }
    if (state.phase === 'settlement' && settleTick === null) settleTick = state.tick;
  }

  // Settlement invariants.
  if (state.phase !== 'settlement') {
    fail(`did not settle: phase=${state.phase} tick=${state.tick} cap=${tickCap}`);
  }
  if (settleTick !== null && settleTick > durationTicks + 60) {
    fail(`settled late: tick ${settleTick} > durationTicks ${durationTicks} + 60`);
  }
  if (!eventCounts.settlement) fail('event stream has no settlement event');
  if (!eventCounts.start) fail('event stream has no start event');

  const winner = state.winner;
  if (!(winner === null || (Number.isInteger(winner) && winner >= 0 && winner < PLAYERS))) {
    fail(`illegal winner ${JSON.stringify(winner)}`);
  }
  const alive = state.players.filter((p) => p.alive);
  const pool = alive.length ? alive : state.players;
  const best = Math.max(...pool.map((p) => p.score));
  if (winner !== null && state.players[winner].score !== best) {
    fail(`winner ${winner} score ${state.players[winner].score} != best alive score ${best}`);
  }
  if (winner === null && state.phase === 'settlement'
      && pool.filter((p) => p.score === best).length < 2) {
    fail('winner null but no tie for best alive score');
  }

  const snap = Sim.snapshot(state);
  const snapJson = JSON.stringify(snap);
  return {
    run: runIndex + 1,
    seed,
    durationSec,
    ticks: state.tick,
    settleTick,
    phase: state.phase,
    winner,
    scores: state.players.map((p) => p.score),
    alive: state.players.map((p) => p.alive),
    catches: state.players.reduce((n, p) => n + p.catches, 0),
    intercepts: state.players.reduce((n, p) => n + p.intercepts, 0),
    rescues: state.players.reduce((n, p) => n + p.rescues, 0),
    bestCombo: Math.max(...state.players.map((p) => p.bestCombo)),
    ringSequence,
    ringRadiusFinal: state.ringRadius,
    rngCalls: state.rngCalls,
    eventCounts,
    snapshotSha256: createHash('sha256').update(snapJson).digest('hex'),
    wallMs: Math.round((performance.now() - t0) * 10) / 10,
    pass: failures.length === 0,
    failures
  };
}

const startedAt = new Date().toISOString();
const t0 = performance.now();
const games = SEEDS.map((seed, i) => runGame(seed, i));
const totalWallMs = Math.round((performance.now() - t0) * 10) / 10;

// Seed-42 reproducibility: runs 1 and 2 must end byte-identical.
const reproIdentical = games[0].snapshotSha256 === games[1].snapshotSha256;
if (!reproIdentical) {
  games[1].pass = false;
  games[1].failures.push(
    `seed 42 replay diverged: run1 ${games[0].snapshotSha256} != run2 ${games[1].snapshotSha256}`);
}

const failed = games.filter((g) => !g.pass);
const sum = (f) => games.reduce((n, g) => n + f(g), 0);
const avg = (f) => Math.round((sum(f) / games.length) * 100) / 100;
const winnerDistribution = {};
for (const g of games) {
  const k = g.winner === null ? 'tie' : `player${g.winner}`;
  winnerDistribution[k] = (winnerDistribution[k] || 0) + 1;
}
const totalEventCounts = {};
for (const g of games) {
  for (const [k, v] of Object.entries(g.eventCounts)) {
    totalEventCounts[k] = (totalEventCounts[k] || 0) + v;
  }
}

const metrics = {
  generatedAt: startedAt,
  tool: 'tools/stability.mjs',
  scope: 'headless sim only (reference/sim.js, bots fill 4 seats); no rendering',
  node: process.version,
  config: { games: SEEDS.length, seeds: SEEDS, durationSec, players: PLAYERS, humans: 0, tickRate: Sim.TICK_RATE },
  summary: {
    games: games.length,
    passed: games.length - failed.length,
    failed: failed.length,
    seed42ReplayIdentical: reproIdentical,
    seed42SnapshotSha256: games[0].snapshotSha256,
    winnerDistribution,
    avgTotalScore: avg((g) => g.scores.reduce((a, b) => a + b, 0)),
    avgCatches: avg((g) => g.catches),
    avgIntercepts: avg((g) => g.intercepts),
    avgRescues: avg((g) => g.rescues),
    avgBestCombo: avg((g) => g.bestCombo),
    totalEventCounts,
    totalWallMs
  },
  games
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(metrics, null, 2) + '\n');

console.log(`stability: ${games.length} games x ${durationSec}s, bots fill ${PLAYERS} seats, headless sim`);
for (const g of games) {
  console.log(
    `  run ${String(g.run).padStart(2)} seed=${g.seed} ticks=${g.ticks} winner=${g.winner ?? 'tie'}`
    + ` scores=${g.scores.join('/')} catch=${g.catches} intercept=${g.intercepts} rescue=${g.rescues}`
    + ` ring=${g.ringSequence.join('->')} ${g.pass ? 'PASS' : 'FAIL'}`);
}
console.log(`seed42 replay identical: ${reproIdentical} (sha256 ${games[0].snapshotSha256.slice(0, 16)}…)`);
console.log(`winner distribution: ${JSON.stringify(winnerDistribution)}`);
console.log(`events total: ${JSON.stringify(totalEventCounts)}`);
console.log(`metrics written: ${relative(pkgRoot, outPath).replace(/\\/g, '/')}`);
console.log(`STABILITY ${failed.length === 0 ? 'PASS' : 'FAIL'}: ${games.length - failed.length}/${games.length} games, ${totalWallMs}ms wall`);

if (failed.length) {
  for (const g of failed) {
    console.error(`FAIL run ${g.run} seed=${g.seed} (reproduce: createGame({seed:${g.seed},durationSec:${durationSec},players:${PLAYERS},humans:0}) + botInput every tick)`);
    for (const f of g.failures) console.error(`  - ${f}`);
  }
  process.exit(1);
}
