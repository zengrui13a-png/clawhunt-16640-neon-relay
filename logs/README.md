# logs/ — verification evidence

Status 2026-12-30 (final delivery state, browser-verified). Every
file below exists in this package; numbers are the final run's, and
historical rounds inside `agent-trial.md` are labelled superseded.

| File | Status | Source |
|------|--------|--------|
| `metrics.json` | **Present — verify gate PASS**: Playwright 16/16 (incl. non-black rendered frame pixel check), Node unit tests 24/24, vendor SHA-256 match, external=0, console=0, page=0, engine 2.25.0, exit 0 | `npm run verify` (`tools/verify.mjs`) |
| `playwright-report.json` | **Present** — raw Playwright JSON report, 16/16 passed (host absolute paths rewritten cross-platform on write) | `npm run verify` |
| `playwright-output.log` | **Present** — verify gate log: every check PASS, 16/16 | `npm run verify` |
| `three-states.md` | **Present — pattern PASS**: starter 0/16 FAIL / partial 14/16 FAIL (reference with 50 ms grace + shrink elimination deliberately broken; fails exactly assertions 07 and 11) / reference 16/16 PASS | `npm run three-states` (`tools/run-three-states.mjs`) |
| `agent-trial.md` | **Present — independent browser trial 10/10** (R1–R5 directly observed via physical keys + read-only `__GAME_STATE__()`, no test hook); earlier rounds kept below as superseded history | Chromium trial, 2026-12-30 |
| `agent-trial-run.json` | **Present** — raw two-session browser trial: Session A settlement (`scores [0,7,2,4]`, Player 2 bot won), pause/lock/restart OK; Session B (`?bots=0`) real-keyboard `intercept` & overload `rescue`; external/console/page errors all empty | `tools/agent-trial.mjs` |
| `settlement.png` | **Present** — settlement screenshot from Session A (generated, ranking visible) | `tools/agent-trial.mjs` |
| `stability-metrics.json` | **Present** — 20-game headless stability 20/20 (throw=968, perfect=469, catch=480, pulse=88, speed=80, eliminate=40, drop=15, pulse-hit=5, avgBestCombo=16.25), seed-42 replay identical | `npm run stability` (`tools/stability.mjs`) |
| `file-url-check.json` | **Present** — `file://` spot-check happened to load (engine 2.25.0, zero errors); not the promised offline mode, which is local HTTP + zero external requests | `tools/file-url-check.mjs` |
| `keyword-scan.txt` | **Present** — keyword/CDN/path scan: no CDN references, no host absolute paths; remaining #16636 mentions are provenance/differentiation statements in docs only, zero in code/tools/tests | automated scan, 2026-12-30 |

The bot-rally deadlock found 2026-12-30 was fixed (held-latch
release 1 tick + deterministic catch-timing offset), the ray
judgement was made genuinely 3D (deck layers 0/1/2/1, pulse-sector
occlusion), the vendor engine was placed in package with SHA-256
verified, and all evidence above was re-collected after those
rounds. See `AI-DEVELOPMENT-LOG.md` and `DESIGN-CHANGELOG.md`.
