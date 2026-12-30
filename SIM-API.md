# SIM API — frozen v1 (2026-12-30)

`reference/sim.js` is a UMD pure-logic module (browser global
`NeonRelaySim`, Node `require`). No DOM, no PlayCanvas, no wall clock,
no `Math.random`. `starter/sim.js` exposes the same frozen contract
as a minimal skeleton stub (no reference gameplay logic leaked);
both simulation rules and scene/HUD wiring are TODO in `starter/`.

## Functions

```js
const state = NeonRelaySim.createGame(config?) // config below
NeonRelaySim.start(state)          // ready -> playing
NeonRelaySim.step(state, inputs)   // advance one 60 Hz tick
NeonRelaySim.pause(state)          // playing -> paused (tick frozen)
NeonRelaySim.resume(state)
NeonRelaySim.restart(state, seed?) // reset scores/tick, phase -> playing
const snap = NeonRelaySim.snapshot(state) // JSON-serializable deep-frozen copy
const input = NeonRelaySim.botInput(state, playerId) // {pressed:boolean}
const hit = NeonRelaySim.raySphereSweep(origin, direction, center, radius, maxDistance)
NeonRelaySim.TICK_RATE      // 60
NeonRelaySim.GRACE_TICKS    // 3 (50 ms)
NeonRelaySim.CONFIG_DEFAULTS
```

## Config

| Field | Default | Clamp / fallback |
|-------|---------|------------------|
| `seed` | 42 | integer, wraps uint32; non-integer -> 42 |
| `durationSec` | 60 | integer clamp 3–600; non-integer -> 60 |
| `players` | 4 | integer clamp 2–4; non-integer -> 4 |
| `humans` | 1 | integer clamp 0–players |
| `botsFill` | true | seats >= humans are bots when true |
| `graceTicks` | 3 | integer clamp 0–12 |

## Inputs

`inputs` is an array indexed by player id: `{pressed: boolean}`.
Edge detection and held latch are inside sim: holding a key does not
retrigger; release of the holder throws with power from hold duration
(60 ticks = 100 power, minimum 10, >= 90 is overload).
Humans (keyboard `e.code` A/L/V/N, 4 touch zones) and bots produce the
identical input shape. Rendering code must not write sim state.

## Snapshot

`snapshot(state)` returns a deep-frozen plain object: `version, seed,
tick, tickRate, phase, timeLeftSec, discAngle (milli-degrees),
discSpeed, ringRadius, shrinkStage, rngCalls, config, players[]
(id/bot/alive/score/combo/bestCombo/catches/intercepts/rescues/angle/
laneRadius/x/y/z/charging/chargePower), ball (holder/flying/from/
target/angle/radius/height/power/overload/arriveTick/x/y/z),
pulse (angle/activeAngle/active/nextTick), lastJudgement, winner (null = tie or
unfinished), events (last 32)`.

Seats sit on deck layers 0/1/2/1 (heights 0.8/1.3/1.8/1.3, exposed as
`players[].layer`); the catch ray is cast horizontally at the
attempter's layer height toward the ball XZ, so layer (Y) difference
enters the 3D closest approach. An active obstacle-pulse sector
occludes catch rays from seats inside it (`blockedByObstacle`).
`lastJudgement` exposes ray judgement detail: `player, playerLayer,
targetLayer, blockedByObstacle, rayOrigin, rayDirection, rayEnd,
tick, dtTicks,
hit, closestApproach, rayDistance, overload, kind
(miss|catch|perfect|intercept|rescue), tiedPlayers[]`.

Browser contract: `window.__GAME_STATE__()` returns
`{implemented, engineVersion, ...snapshot}` frozen. Starter returns
`implemented: false`.

URL parameters map onto config in `reference/game.js`: `seed`,
`duration` -> `durationSec`, `players`, `humans` pass through;
`?bots=0` (pure-human same-screen mode) maps to
`botsFill: false` with `humans` forced to `players`, so every seat
takes human input. Any other/absent `bots` value keeps the default
`botsFill: true` with bots filling seats `humans..players-1`.

## Test hook boundary

`window.__NEON_RELAY_TEST__` is a frozen test-only hook exposed by
the reference page for deterministic end-to-end assertions:
`{state, sim, stepOnce, setHeld}`. `state()` is the same frozen
snapshot as `__GAME_STATE__()`; `stepOnce(inputs?)` advances exactly
one 60 Hz tick (the first call latches off wall-clock auto-stepping
so a test can drive ticks synchronously; restart or resume from
pause re-enables auto-stepping); `setHeld(id, pressed)` sets a seat's
held input. It is not part of the gameplay contract and changes no
sim rules — the read-only `__GAME_STATE__()` snapshot above remains
the acceptance state interface. The starter does not expose it.

## Determinism

mulberry32 seeded RNG, integer milli-degree judgement layer, fixed
60 Hz tick. Same seed + same per-tick inputs => identical snapshot.
Rendering frame rate must not drive sim; accumulate real time and step
whole ticks (cap catch-up, clear accumulator on pause).
