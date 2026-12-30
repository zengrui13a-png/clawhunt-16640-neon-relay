# logs/ — verification evidence

Status 2026-12-30 (delivery round). Evidence is only listed as present
when the file actually exists; pending items say why.

| File | Status | Source |
|------|--------|--------|
| `stability-metrics.json` | **Present** — 20-game headless stability 20/20, sustained rally (throw=945, perfect=504, catch=429), seed-42 replay identical, winner distribution | `npm run stability` (`tools/stability.mjs`) |
| `metrics.json` | **Present** — verify gate summary (honest FAIL: vendor missing, Playwright browser 0/16 in this environment) | `npm run verify` (`tools/verify.mjs`) |
| `agent-trial.md` | **Present, headless/logic only** — logic score 5/10, R5 browser row 0/2 unmeasured; browser trial pending reviewer | stability + Node unit tests, 2026-12-30 |
| `three-states.md` | **Present** — starter FAIL / partial FAIL as expected, reference FAIL pending vendor + Chromium; pattern not yet met | `node tools/run-three-states.mjs` |
| `playwright-report.json` | **Present** — browser run 0/16 in this environment (no usable Chromium); reviewer to re-run | `npm run verify` |
| `playwright-output.log` | **Present** — same as above | `npm run verify` |
| `settlement.png` | Pending — cannot be captured until vendor engine is placed and reference renders in reviewer environment; not fabricated | Playwright run (reviewer) |

Bot-rally deadlock found 2026-12-30 was fixed (held-latch release
1 tick + deterministic catch-timing offset) and evidence re-collected;
see `agent-trial.md` update section.
