# Delivery summary — ClawHunt #16640 Neon Relay

Status: browser-verified delivery package (2026-12-30).

- Repository: https://github.com/zengrui13a-png/clawhunt-16640-neon-relay (public, per platform terms)
- Commit: stated in the platform delivery submission text (not embedded
  in this file, as a git commit cannot contain its own hash).
- Deadline: 2027-01-01 20:18 (Beijing time).

## Reproduce

```
npm ci && npx playwright install --with-deps chromium
npm run verify        # gate: 16/16 PASS, zero external/console/page errors, exit 0
npm test              # Node sim unit tests, 24/24
npm run stability     # 20 headless bot games, 20/20
npm run three-states  # starter FAIL / partial FAIL / reference PASS
npm start             # play: http://127.0.0.1:4173/reference/
                      # pure-human same-screen: ?bots=0&players=4
```

`npm run verify` takes no arguments (`?seed=42&duration=10` is
injected internally by the Playwright spec) and takes about
1.5–2 minutes under SwiftShader. Without `sudo` on Linux (or on
macOS/Windows) use `npx playwright install chromium` instead of
`--with-deps`.

## Acceptance mapping (platform criteria → evidence)

| Platform criterion | Where | Status 2026-12-30 |
|---|---|---|
| Complete task: original requirement, starter, runtime, reference | `requirements.md` §1 (verbatim) + §2 commitment, `starter/`, `reference/`, this file | Present; vendor in package, rendering verified |
| Reference runs in stated environment, playable, verifiable | `npm start` (local HTTP, zero external), `SIM-API.md`, `window.__GAME_STATE__` | Verified in Chromium: playable to settlement, `logs/settlement.png` |
| Executable tests and/or agent trial rubric (both preferred) | `tests/sim.test.mjs` (24/24), `tools/stability.mjs` (20/20), Playwright 16 assertions **16/16 PASS** (incl. pixel check), `agent_eval/trial-plan.md` R1–R5 + independent browser `logs/agent-trial.md` (10/10) | Done; evidence in `logs/` |
| Each acceptance item maps to original requirement with pass bar | `requirements.md` §3 R1–R5 map, §4 assertion table | Done |
| Provenance + licence (AI training/eval, rewrite, redistribution) | `LICENSES.md` | Done; vendor licence + SHA-256 in package |
| Bonus: design changelog / AI trajectory / trial feedback | `DESIGN-CHANGELOG.md`, `AI-DEVELOPMENT-LOG.md`, `TRIAL-FEEDBACK.md` | Updated with real rounds |

## Done

Requirements + R1–R5 + 16-assertion map; sim (true-3D layered ray
judgement, pulse occlusion, overload wide-flight trajectory, 50 ms
grace, bots fill 4 as an additional single-player/automated-acceptance
mechanism, `?bots=0` pure human, shrink elimination); starter/reference
complete flow; `.gitattributes` preserves LF/binary vendor hashes on
Windows/Linux; vendor PlayCanvas v2.25.0 in package (SHA-256 verified,
no CDN); Node tests 24/24; 20-game stability 20/20 (throw=968,
perfect=469, catch=480, pulse-hit=5, seed-42 replay identical); 2,000-game
(1,063,380-tick) invariant fuzzing 0 violations; Playwright 16/16
PASS in clean `npm ci` Chromium run (incl. non-black rendered frame
pixel check, console.error=0, pageerror=0, external=0, exit 0);
settlement screenshot; independent real-browser agent trial 10/10
(`logs/agent-trial.md`, all 4 judgement kinds + pause/lock/restart,
no test hook); three-state discrimination (`logs/three-states.md`:
starter 0/16 FAIL, partial — reference with the 50 ms grace window
and shrink elimination deliberately broken — 14/16, failing exactly
assertions 07 and 11, gate FAIL; reference 16/16 PASS).

## Revision scope and exclusions

Included: 2 rounds of defect revisions within the scope of
`requirements.md` (bugs against the R1–R5 acceptance map and the
16 assertions). Excluded: new features beyond the committed
gameplay, paid assets, long-term operations/maintenance, and
changes to the platform-original requirement. Original work is
granted perpetually and royalty-free for AI model training and
evaluation, rewriting/modification and redistribution per platform
terms; third-party components (PlayCanvas Engine MIT, Playwright
Apache-2.0) remain under their original licences — see
`LICENSES.md`.
