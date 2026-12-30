// Three-state discrimination runner: starter FAIL / partial FAIL /
// reference PASS. Proves the verifier cannot be satisfied by the starter
// skeleton or by merely flipping `implemented` to true.
//
//   starter   — unmodified package, suite against /starter/
//               (implemented:false, no test hook, no gameplay wiring)
//   partial   — temp copy of starter with `implemented: false` flipped to
//               true and nothing else changed, suite against /starter/
//               (the classic cheat: must still FAIL on missing hook/gameplay)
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
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keepTemp = process.env.NEON_KEEP_THREE_STATES === '1';
const workBase = mkdtempSync(join(tmpdir(), 'neon-relay-three-states-'));

const STATES = [
  { name: 'starter', target: 'starter', expectedPass: false, patch: null },
  { name: 'partial', target: 'starter', expectedPass: false, patch: 'implemented-flip' },
  { name: 'reference', target: 'reference', expectedPass: true, patch: null },
];

function copyPackage(dest) {
  cpSync(root, dest, {
    recursive: true,
    filter: (src) => {
      const rel = src.slice(root.length).replace(/^\//, '');
      const top = rel.split('/')[0];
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
    if (state.patch === 'implemented-flip') {
      const gamePath = join(dest, 'starter/game.js');
      const before = readFileSync(gamePath, 'utf8');
      const after = before.replace(/implemented:\s*false/, 'implemented: true');
      if (after === before) {
        throw new Error('partial patch failed: `implemented: false` not found in starter/game.js');
      }
      writeFileSync(gamePath, after);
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
  'the package (node_modules symlinked when present). `partial` is the starter',
  'with only `implemented: false` flipped to `true` in `starter/game.js` —',
  'no gameplay wiring, no `__NEON_RELAY_TEST__` hook — and must still fail.',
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

mkdirSync(join(root, 'logs'), { recursive: true });
writeFileSync(join(root, 'logs/three-states.md'), md);
if (!keepTemp) rmSync(workBase, { recursive: true, force: true });

console.log(
  patternOk
    ? 'THREE-STATES: PASS (starter FAIL / partial FAIL / reference PASS). Evidence: logs/three-states.md'
    : 'THREE-STATES: FAIL (pattern not met; see logs/three-states.md for blockers)',
);
process.exit(patternOk ? 0 : 1);
