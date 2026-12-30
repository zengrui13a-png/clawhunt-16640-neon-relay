// Three-state discrimination runner: starter FAIL / partial FAIL /
// reference PASS. Proves the verifier cannot be satisfied by the starter
// skeleton or by a nearly-complete build with core mechanisms broken.
//
//   starter   — unmodified package, suite against /starter/
//               (implemented:false, no test hook, no gameplay wiring)
//   partial   — temp copy of the reference with two core mechanisms
//               deliberately broken in reference/sim.js: the 50 ms
//               same-press grace window removed (GRACE_TICKS 3 -> 0)
//               and shrink elimination disabled (maybeShrink stage
//               pinned to 0, ring stays 10). Everything else —
//               rendering, test hook, bots, settlement — is the real
//               reference, so the suite should pass most assertions
//               and fail exactly the grace (07) and shrink (11) ones:
//               partial credit, gate still FAIL.
//   reference — unmodified package, suite against /reference/ (must PASS)
//
// Each state runs the full tools/verify.mjs gate in its own temp copy
// (node_modules symlinked from this package when present), so file/vendor/
// sim/playwright checks are identical across states; only the target and
// the partial patch differ. Exit 0 only if the observed pattern is exactly
// FAIL / FAIL / PASS. Missing vendor, missing Playwright, or an unusable
// browser make reference FAIL too: that is reported honestly in
// logs/three-states.md with the blockers, never rounded up to a pass.
import { spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync,
  symlinkSync, writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keepTemp = process.env.NEON_KEEP_THREE_STATES === '1';
const workBase = mkdtempSync(join(tmpdir(), 'neon-relay-three-states-'));

const STATES = [
  { name: 'starter', target: 'starter', expectedPass: false, patch: null },
  { name: 'partial', target: 'reference', expectedPass: false, patch: 'break-grace-and-shrink' },
  { name: 'reference', target: 'reference', expectedPass: true, patch: null },
];

function copyPackage(dest) {
  cpSync(root, dest, {
    recursive: true,
    filter: (src) => {
      const rel = relative(root, src);
      if (!rel) return true;
      const top = rel.split(/[\\/]/)[0];
      return !['node_modules', 'test-results', '.git'].includes(top) &&
        !(top === 'logs' && rel !== 'logs');
    },
  });
  mkdirSync(join(dest, 'logs'), { recursive: true });
  const nm = join(root, 'node_modules');
  if (existsSync(nm)) {
    try {
      symlinkSync(nm, join(dest, 'node_modules'), 'junction');
    } catch { /* verify in the copy will report Playwright missing */ }
  }
}

const results = [];
for (const [i, state] of STATES.entries()) {
  const dest = join(workBase, state.name);
  const result = {
    name: state.name,
    target: state.target,
    expected: state.expectedPass ? 'PASS' : 'FAIL',
    observed: 'ERROR',
    exitCode: null,
    playwright: null,
    blockers: [],
    outputTail: '',
    matches: false,
  };
  try {
    copyPackage(dest);
    if (state.patch === 'break-grace-and-shrink') {
      const simPath = join(dest, 'reference/sim.js');
      const before = readFileSync(simPath, 'utf8');
      let after = before.replace(
        'var GRACE_TICKS = 3; // 50 ms at 60 Hz',
        'var GRACE_TICKS = 0; // PARTIAL STATE: 50 ms grace window removed',
      );
      if (after === before) {
        throw new Error('partial patch failed: GRACE_TICKS line not found in reference/sim.js');
      }
      const beforeShrink = after;
      after = after.replace(
        'var stage = frac >= 0.75 ? 2 : frac >= 0.5 ? 1 : 0;',
        'var stage = 0; // PARTIAL STATE: shrink elimination disabled',
      );
      if (after === beforeShrink) {
        throw new Error('partial patch failed: maybeShrink stage line not found in reference/sim.js');
      }
      writeFileSync(simPath, after);
    }
    const run = spawnSync(process.execPath, ['tools/verify.mjs', '--target', state.target], {
      cwd: dest,
      env: { ...process.env, PORT: String(43173 + i * 7) },
      encoding: 'utf8',
      timeout: 360_000,
      maxBuffer: 32 * 1024 * 1024,
    });
    result.exitCode = run.status;
    result.observed = run.status === 0 ? 'PASS' : 'FAIL';
    result.outputTail = `${run.stdout || ''}${run.stderr || ''}`.trim().slice(-3000);
    const metricsPath = join(dest, 'logs/metrics.json');
    if (existsSync(metricsPath)) {
      const metrics = JSON.parse(readFileSync(metricsPath, 'utf8'));
      result.playwright = metrics.playwright
        ? `${metrics.playwright.passed}/${metrics.playwright.total}`
        : null;
      result.blockers = metrics.blockers || [];
    }
  } catch (err) {
    result.blockers = [String(err && err.message ? err.message : err)];
    result.outputTail = result.blockers.join('\n');
  }
  result.matches = result.observed === result.expected;
  results.push(result);
  console.log(
    `${result.matches ? 'OK  ' : 'BAD '} ${state.name}: expected ${result.expected}, ` +
      `observed ${result.observed} (exit ${result.exitCode}, playwright ${result.playwright ?? 'n/a'})`,
  );
}

const patternOk = results.every((r) => r.matches);
const md = [
  '# Three-state verification — starter FAIL / partial FAIL / reference PASS',
  '',
  `Generated: ${new Date().toISOString()}`,
  '',
  'Method: each state ran the full `tools/verify.mjs` gate in a temp copy of',
  'the package (node_modules symlinked when present). `partial` is the real',
  'reference with two core mechanisms deliberately broken in',
  '`reference/sim.js`: the 50 ms same-press grace window removed',
  '(`GRACE_TICKS` 3 -> 0) and shrink elimination disabled (ring pinned',
  'at radius 10). It should pass most assertions and fail the grace (07)',
  'and shrink (11) ones — partial credit, but the gate must still FAIL,',
  'which is what proves the suite discriminates a nearly-complete build.',
  '',
  '| State | Target | Expected | Observed | Verify exit | Playwright | Matches |',
  '|-------|--------|----------|----------|-------------|------------|---------|',
  ...results.map(
    (r) =>
      `| ${r.name} | ${r.target} | ${r.expected} | ${r.observed} | ${r.exitCode ?? '—'} | ${r.playwright ?? 'n/a'} | ${r.matches ? 'yes' : 'NO'} |`,
  ),
  '',
  patternOk
    ? '**Pattern: PASS — starter FAIL, partial FAIL, reference PASS.**'
    : '**Pattern: NOT MET — see blockers below. This is an honest failure, ' +
      'not a pass: the reference state must reach 16/16 (vendor engine ' +
      'present with baseline hashes, Playwright + Chromium usable, ' +
      '`__NEON_RELAY_TEST__` hook landed) before the pattern can hold.**',
  '',
  ...results.flatMap((r) => [
    `## ${r.name} (expected ${r.expected}, observed ${r.observed})`,
    '',
    ...(r.blockers.length
      ? ['Blockers:', ...r.blockers.map((b) => `- ${b}`), '']
      : ['Blockers: none.', '']),
    '```',
    r.outputTail || '(no output)',
    '```',
    '',
  ]),
  keepTemp ? `Temp copies kept at: ${workBase}` : 'Temp copies were deleted after the run.',
  '',
].join('\n');

function sanitizePaths(text) {
  let out = String(text);
  const pairs = [[workBase, '<temp>'], [root, '.'], [process.cwd(), '.'], [homedir(), '~']];
  for (const [abs, rel] of pairs) {
    if (!abs || abs === '/' || abs.length < 3) continue;
    for (const v of [abs, abs.replace(/\\/g, '/'), abs.replace(/\\/g, '\\\\')]) {
      out = out.split(v).join(rel);
    }
  }
  return out;
}

mkdirSync(join(root, 'logs'), { recursive: true });
writeFileSync(join(root, 'logs/three-states.md'), sanitizePaths(md));
if (!keepTemp) rmSync(workBase, { recursive: true, force: true });

console.log(
  patternOk
    ? 'THREE-STATES: PASS (starter FAIL / partial FAIL / reference PASS). Evidence: logs/three-states.md'
    : 'THREE-STATES: FAIL (pattern not met; see logs/three-states.md for blockers)',
);
process.exit(patternOk ? 0 : 1);
