/**
 * Neon Relay — Playwright 16 assertions (requirements.md section 4, R1-R5).
 *
 * Reference test-hook contract (reference/game.js):
 *   window.__GAME_STATE__() -> frozen {implemented, engineVersion, ...snapshot}
 *   window.__NEON_RELAY_TEST__ = { state, sim, stepOnce, setHeld }
 *     state()            same snapshot as __GAME_STATE__()
 *     sim                the NeonRelaySim module
 *     stepOnce(inputs?)  advance exactly one 60 Hz tick; inputs is an array
 *                        indexed by player id of {pressed:boolean}; with no
 *                        argument, current held keys/zones + bot inputs are
 *                        used. The first stepOnce call suspends wall-clock
 *                        auto-stepping (testDrive latch), so a scenario
 *                        driven synchronously inside one page.evaluate()
 *                        advances tick-by-tick with no rAF/setInterval
 *                        interleaving and no wall-clock waiting.
 *     setHeld(id, bool)  set a seat's held input as if key/zone held.
 *
 * Reset between sub-scenarios is a fresh goto with fixed seed/duration/
 * humans URL params (the hook exposes no restart). Ticks the auto loop
 * advanced before the first stepOnce do not affect the relative
 * charge/catch/grace mechanics; the determinism assertion aligns both
 * runs to tick 300 with idle inputs before applying its scripted inputs,
 * and pulse/speed/shrink step to absolute ticks (their pre-latch auto
 * steps use the same deterministic bot inputs).
 *
 * If the hook is missing (starter, partial) tests fail explicitly with
 * that reason — nothing is skipped and there is no headless-sim fallback
 * (starter/sim.js is a frozen-API stub without gameplay logic, so a
 * fallback would be meaningless and starter/partial must fail honestly). If the
 * vendor engine is missing, 15/16 fail on engineVersion:null and the
 * visible #engine-error banner; logic assertions still run headlessly.
 *
 * Target: NEON_TARGET=reference (default) | starter. The partial state
 * (starter with `implemented` flipped true) is built by
 * tools/run-three-states.mjs and also runs with NEON_TARGET=starter.
 */
import { test, expect, type Page } from '@playwright/test';

const TARGET = process.env.NEON_TARGET || 'reference';
const SPEED_TABLE = [600, 900, 1200, 1500];

type Collectors = {
  external: string[];
  consoleErrors: string[];
  pageErrors: string[];
  requests: string[];
};
const collectorsByPage = new WeakMap<Page, Collectors>();

/**
 * Goto the target game. Route guard + console/pageerror collectors are
 * registered once per page, before the first goto (assertion 15), and
 * cleared on each subsequent goto so sub-scenarios start clean.
 */
async function openGame(
  page: Page,
  query: Record<string, number> = {},
): Promise<Collectors> {
  let collectors = collectorsByPage.get(page);
  if (!collectors) {
    collectors = { external: [], consoleErrors: [], pageErrors: [], requests: [] };
    collectorsByPage.set(page, collectors);
    const c = collectors;
    page.on('request', (req) => {
      const url = req.url();
      try {
        const u = new URL(url);
        if ((u.protocol === 'http:' || u.protocol === 'https:') &&
            !['127.0.0.1', 'localhost', '::1'].includes(u.hostname) &&
            !c.external.includes(url)) c.external.push(url);
      } catch { /* data:/blob: */ }
    });
    page.on('requestfailed', (req) => {
      c.consoleErrors.push(`requestfailed: ${req.url()}`);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') c.consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      c.pageErrors.push(String(err && err.message ? err.message : err));
    });
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      c.requests.push(url);
      let external = false;
      try {
        const u = new URL(url);
        external =
          (u.protocol === 'http:' || u.protocol === 'https:') &&
          !['127.0.0.1', 'localhost', '::1'].includes(u.hostname);
      } catch {
        external = false; // data:/blob:/about: are not network egress
      }
      if (external) {
        c.external.push(url);
        await route.abort('blockedbyclient');
      } else {
        await route.continue();
      }
    });
  } else {
    collectors.external = [];
    collectors.consoleErrors = [];
    collectors.pageErrors = [];
    collectors.requests = [];
  }
  const params = new URLSearchParams(
    Object.entries({ seed: 42, duration: 60, players: 4, bots: 0, ...query }).map(
      ([k, v]) => [k, String(v)],
    ),
  );
  await page.goto(`/${TARGET}/?${params.toString()}`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => typeof (window as any).__GAME_STATE__ === 'function',
    undefined,
    { timeout: 5_000 },
  );
  return collectors;
}

/** Fail fast and honestly when the reference test hook is absent. */
async function requireHook(page: Page): Promise<any> {
  const info = await page.evaluate(() => {
    const w = window as any;
    const gs = typeof w.__GAME_STATE__ === 'function' ? w.__GAME_STATE__() : null;
    const t = w.__NEON_RELAY_TEST__;
    return {
      implemented: gs ? gs.implemented : null,
      engineVersion: gs ? gs.engineVersion : null,
      phase: gs ? gs.phase : null,
      hasHook: !!t,
      hookKeys: t ? Object.keys(t) : [],
      hasState: !!(t && t.state),
      hasSim: !!(t && (t.sim || w.NeonRelaySim)),
      hasStepOnce: !!(t && typeof t.stepOnce === 'function'),
      hasSetHeld: !!(t && typeof t.setHeld === 'function'),
    };
  });
  expect(
    info.implemented,
    `implemented must be true (target=${TARGET}); starter/partial must FAIL here`,
  ).toBe(true);
  expect(
    info.hasHook && info.hasState && info.hasSim && info.hasStepOnce && info.hasSetHeld,
    '__NEON_RELAY_TEST__ {state, sim, stepOnce, setHeld} is missing or ' +
      `incomplete (keys=${JSON.stringify(info.hookKeys)}); failing honestly, not skipping`,
  ).toBe(true);
  return info;
}

/** Fresh page state + hook check; the reset mechanism for sub-scenarios. */
async function fresh(page: Page, query: Record<string, number> = {}): Promise<Collectors> {
  const collectors = await openGame(page, query);
  await requireHook(page);
  return collectors;
}

/**
 * In-page scenario driver. Self-contained: Playwright serializes this
 * function into the page, so it must not close over Node-side values.
 * One scenario per fresh goto; returns plain JSON data for assertions.
 */
function driveInPage(arg: { name: string; hold?: number }): any {
  const w = window as any;
  const T = w.__NEON_RELAY_TEST__;
  if (!T) throw new Error('__NEON_RELAY_TEST__ missing');
  const snap = () => (typeof T.state === 'function' ? T.state() : w.__GAME_STATE__());
  let cur = snap();

  function setHeldAll(pressed: boolean[]): void {
    if (typeof T.setHeld !== 'function') return;
    if (T.setHeld.length >= 2) pressed.forEach((v, i) => T.setHeld(i, !!v));
    else T.setHeld(pressed.slice());
  }
  /** One tick with explicit inputs for every seat (overrides bots). */
  function step(pressed: boolean[]): any {
    setHeldAll(pressed);
    const out = T.stepOnce(pressed.map((v) => ({ pressed: !!v })));
    cur = out && typeof out.tick === 'number' ? out : snap();
    return cur;
  }
  /** One tick with held humans (via setHeld) + live bot inputs. */
  function stepBot(humanPressed: boolean[] = []): any {
    setHeldAll(cur.players.map((p: any) => !!humanPressed[p.id]));
    const out = T.stepOnce();
    cur = out && typeof out.tick === 'number' ? out : snap();
    return cur;
  }
  const idle = () => cur.players.map(() => false);
  const only = (id: number) => cur.players.map((p: any) => p.id === id);
  function stepIdleUntil(tick: number): void {
    let guard = 0;
    while (cur.tick < tick && guard++ < 5000) step(idle());
  }
  function stepBotUntil(tick: number): void {
    let guard = 0;
    while (cur.tick < tick && guard++ < 5000) stepBot();
  }
  /** Events of the given types that fired on the current tick. */
  const eventsNow = (types: string[]) =>
    (cur.events || []).filter((e: any) => e.tick === cur.tick && types.includes(e.type));

  function chargeThrow(holdTicks: number, holder = 0): any {
    for (let i = 0; i < holdTicks; i++) step(only(holder));
    const charging = cur;
    step(idle());
    return { charging, after: cur };
  }
  /**
   * After a throw: step until arriveTick+extra, pressing each player in
   * pressAt for exactly the tick arriveTick+offset.
   */
  function flyAndPress(
    pressAt: Record<number, number>,
    extra = 20,
    probeOffsets: number[] = [],
  ): any {
    const arrive = cur.ball.arriveTick;
    const probes: Record<string, any> = {};
    let guard = 0;
    while (cur.tick < arrive + extra && guard++ < 1000) {
      const next = cur.tick + 1;
      step(
        cur.players.map(
          (p: any) => pressAt[p.id] !== undefined && next - arrive === pressAt[p.id],
        ),
      );
      if (probeOffsets.includes(cur.tick - arrive)) probes[String(cur.tick - arrive)] = cur;
    }
    return { arrive, probes, after: cur, events: cur.events || [] };
  }

  switch (arg.name) {
    case 'charge': {
      const initial = cur;
      const r = chargeThrow(arg.hold ?? 30, 0);
      return { initial, ...r };
    }
    case 'catch': {
      chargeThrow(30, 0);
      return flyAndPress({ 1: 10 }, 20);
    }
    case 'miss': {
      chargeThrow(30, 0);
      return flyAndPress({ 1: -30 }, 40);
    }
    case 'perfect': {
      chargeThrow(30, 0);
      return flyAndPress({ 1: 0 }, 10);
    }
    case 'intercept': {
      chargeThrow(30, 0);
      return flyAndPress({ 2: 0 }, 10);
    }
    case 'rescue': {
      const thrown = chargeThrow(60, 0);
      const rescued = flyAndPress({ 2: 0 }, 10);
      return { thrown, rescued };
    }
    case 'drop': {
      // P2 scores a perfect catch (combo 1), overloads, nobody rescues.
      chargeThrow(30, 0);
      flyAndPress({ 1: 0 }, 10);
      const beforeOverload = cur;
      const overloadThrow = chargeThrow(60, 1);
      const dropped = flyAndPress({}, 40);
      return { beforeOverload, overloadThrow, dropped };
    }
    case 'determinism-run': {
      // Align both runs to tick 300 idle (holder P1, no score events),
      // then apply identical scripted inputs for 300 ticks.
      const startTick = cur.tick;
      stepIdleUntil(300);
      const alignedTick = cur.tick;
      for (let i = 0; i < 300; i++) {
        step(cur.players.map((p: any) => (i + p.id * 7) % 50 < 25));
      }
      return { startTick, alignedTick, after: cur };
    }
    case 'divergence-run': {
      const pulseSpeed: any[] = [];
      let guard = 0;
      while (cur.tick < 1000 && guard++ < 5000) {
        step(idle());
        pulseSpeed.push(...eventsNow(['pulse', 'pulse-hit', 'speed']));
      }
      return { pulseSpeed, after: cur };
    }
    case 'grace-within': {
      chargeThrow(30, 0);
      return flyAndPress({ 3: -2, 1: 0 }, 10, [-2, -1, 0]);
    }
    case 'grace-beyond': {
      chargeThrow(30, 0);
      return flyAndPress({ 3: -2, 1: 3 }, 10, [-2, 0, 1]);
    }
    case 'grace-tie': {
      chargeThrow(60, 0); // overload: P2+P4 same layer, same tick = exact tie
      return flyAndPress({ 1: 0, 3: 0 }, 10);
    }
    case 'pulse': {
      // Seed 13, all bots: at tick 600 the pulse sector covers the holder
      // (combo >= 1) and clears the combo (verified against sim).
      stepBotUntil(599);
      const before = cur;
      stepBot();
      return { before, after: cur, pulseEvents: eventsNow(['pulse', 'pulse-hit']) };
    }
    case 'speed': {
      const speedEvents: any[] = [];
      let guard = 0;
      while (cur.tick < 1800 && guard++ < 5000) {
        stepBot();
        speedEvents.push(...eventsNow(['speed']));
      }
      return { speedEvents, after: cur };
    }
    case 'shrink': {
      const radii: number[] = [cur.ringRadius];
      const eliminations: any[] = [];
      let guard = 0;
      while (cur.phase !== 'settlement' && guard++ < 5000) {
        const scoresBefore = cur.players.map((p: any) => ({
          id: p.id, score: p.score, alive: p.alive,
        }));
        stepBot();
        if (radii[radii.length - 1] !== cur.ringRadius) radii.push(cur.ringRadius);
        for (const e of eventsNow(['eliminate'])) eliminations.push({ ...e, scoresBefore });
      }
      return { radii, eliminations, after: cur };
    }
    case 'bot-loop': {
      const initial = cur;
      chargeThrow(30, 0); // human P1 throws; a bot must complete the catch
      let guard = 0;
      while (cur.ball.flying && guard++ < 300) stepBot();
      return {
        initial,
        after: cur,
        catchEvents: (cur.events || []).filter((e: any) =>
          ['catch', 'perfect', 'intercept', 'rescue'].includes(e.type),
        ),
      };
    }
    case 'settlement': {
      let guard = 0;
      while (cur.phase !== 'settlement' && guard++ < 1000) stepBot();
      const settled = cur;
      const scores = settled.players.map((p: any) => p.score);
      for (let i = 0; i < 60; i++) step(cur.players.map(() => true));
      return { settled, scores, afterLockedInput: cur };
    }
    case 'bot-run': {
      for (let i = 0; i < 120; i++) stepBot();
      return { after: cur };
    }
    default:
      throw new Error(`unknown scenario ${arg.name}`);
  }
}

async function drive(page: Page, name: string, hold?: number): Promise<any> {
  return page.evaluate(driveInPage, { name, hold });
}

test('01 charge-release pass: target is next alive player, power matches hold time', async ({ page }) => {
  await fresh(page, { humans: 4 });
  const hold30 = await drive(page, 'charge', 30);
  expect(hold30.initial.ball.holder).toBe(0);
  expect(hold30.charging.players[0].charging).toBe(true);
  expect(hold30.charging.players[0].chargePower).toBeGreaterThanOrEqual(40);
  // 30-tick hold = 50 power; 12-tick hold = 20 power (60 ticks = 100).
  expect(hold30.after.ball).toMatchObject({
    flying: true, from: 0, target: 1, power: 50, overload: false,
  });
  await fresh(page, { humans: 4 });
  const hold12 = await drive(page, 'charge', 12);
  expect(hold12.after.ball).toMatchObject({
    flying: true, from: 0, target: 1, power: 20, overload: false,
  });
  expect(hold30.after.ball.power).toBeGreaterThan(hold12.after.ball.power);
});

test('02 catch window: press inside window catches, judgement detail exposed, early press misses', async ({ page }) => {
  await fresh(page, { humans: 4 });
  const caught = await drive(page, 'catch');
  const j = caught.after.lastJudgement;
  expect(caught.after.ball.holder).toBe(1);
  expect(j).toMatchObject({ player: 1, kind: 'catch', dtTicks: 10, hit: true, overload: false });
  expect(j.closestApproach).toBeLessThanOrEqual(1.6);
  expect(typeof j.rayDistance).toBe('number');
  expect(caught.after.players[1].score).toBe(1);
  expect(caught.after.players[1].catches).toBe(1);
  // Window-outside press must not be misjudged as a catch.
  await fresh(page, { humans: 4 });
  const missed = await drive(page, 'miss');
  expect(missed.after.lastJudgement).toMatchObject({ player: 1, kind: 'miss', dtTicks: -30 });
  expect(missed.after.players[1].catches).toBe(0);
  expect(missed.after.players[1].score).toBe(0);
  expect(missed.events.some((e: any) => e.type === 'drop')).toBe(true);
});

test('03 perfect window intercept scores more than a plain catch', async ({ page }) => {
  await fresh(page, { humans: 4 });
  const perfect = await drive(page, 'perfect');
  expect(perfect.after.lastJudgement).toMatchObject({ player: 1, kind: 'perfect', dtTicks: 0 });
  expect(perfect.after.ball.holder).toBe(1);
  await fresh(page, { humans: 4 });
  const plainCatch = await drive(page, 'catch');
  expect(plainCatch.after.lastJudgement.kind).toBe('catch');
  expect(perfect.after.players[1].score).toBeGreaterThan(plainCatch.after.players[1].score);
  // Non-target perfect-window press steals the ball (intercept).
  await fresh(page, { humans: 4 });
  const intercept = await drive(page, 'intercept');
  expect(intercept.after.lastJudgement).toMatchObject({ player: 2, kind: 'intercept', dtTicks: 0 });
  expect(intercept.after.ball.holder).toBe(2);
  expect(intercept.after.players[2].intercepts).toBe(1);
  expect(intercept.after.players[2].score).toBeGreaterThan(plainCatch.after.players[1].score);
});

test('04 overload pass can be rescued; unrescued overload drops and clears combo', async ({ page }) => {
  await fresh(page, { humans: 4 });
  const r = await drive(page, 'rescue');
  expect(r.thrown.after.ball).toMatchObject({ flying: true, power: 100, overload: true });
  expect(r.rescued.after.lastJudgement).toMatchObject({ player: 2, kind: 'rescue', overload: true });
  expect(r.rescued.after.ball.holder).toBe(2);
  expect(r.rescued.after.players[2].rescues).toBe(1);
  expect(r.rescued.after.players[2].score).toBe(2);
  await fresh(page, { humans: 4 });
  const d = await drive(page, 'drop');
  expect(d.beforeOverload.players[1].combo).toBeGreaterThanOrEqual(1);
  expect(d.overloadThrow.after.ball).toMatchObject({ from: 1, overload: true });
  expect(d.dropped.events.some((e: any) => e.type === 'drop' && e.from === 1)).toBe(true);
  expect(d.dropped.after.players[1].combo).toBe(0);
  expect(d.dropped.after.ball.flying).toBe(false);
});

test('05 same seed + same inputs produce identical snapshots', async ({ page }) => {
  await fresh(page, { humans: 4, seed: 42 });
  const first = await drive(page, 'determinism-run');
  await fresh(page, { humans: 4, seed: 42 });
  const second = await drive(page, 'determinism-run');
  expect(first.alignedTick).toBe(300);
  expect(second.alignedTick).toBe(300);
  expect(first.after.tick).toBe(600);
  expect(JSON.stringify(second.after)).toBe(JSON.stringify(first.after));
});

test('06 different seeds diverge in pulse/speed sequence', async ({ page }) => {
  await fresh(page, { humans: 4, seed: 42 });
  const a = await drive(page, 'divergence-run');
  await fresh(page, { humans: 4, seed: 43 });
  const b = await drive(page, 'divergence-run');
  expect(a.pulseSpeed.length).toBeGreaterThan(0);
  expect(b.pulseSpeed.length).toBeGreaterThan(0);
  expect(JSON.stringify(b.pulseSpeed)).not.toBe(JSON.stringify(a.pulseSpeed));
  expect(JSON.stringify(b.after)).not.toBe(JSON.stringify(a.after));
});

test('07 same-press grace: <=50ms resolves together, >50ms first press wins, exact tie shares', async ({ page }) => {
  await fresh(page, { humans: 4 });
  const within = await drive(page, 'grace-within');
  // Same-layer interceptor (P4, layer 1 like target P2) pressed first
  // (-2) but the ball is still flying at -1 (not resolved early); the
  // target press at 0 resolves together and wins on closer approach.
  expect(within.probes['-1'].ball.flying).toBe(true);
  expect(within.after.ball.holder).toBe(1);
  expect(within.after.lastJudgement).toMatchObject({ player: 1, kind: 'perfect' });
  await fresh(page, { humans: 4 });
  const beyond = await drive(page, 'grace-beyond');
  // Target press at +3 is 5 ticks after the first attempt: first wins.
  expect(beyond.after.ball.holder).toBe(3);
  expect(beyond.after.lastJudgement).toMatchObject({ player: 3, kind: 'intercept' });
  expect(beyond.after.players[1].score).toBe(0);
  await fresh(page, { humans: 4 });
  const tie = await drive(page, 'grace-tie');
  expect(tie.after.lastJudgement.kind).toBe('rescue');
  expect(tie.after.lastJudgement.tiedPlayers).toEqual([1, 3]);
  expect(tie.after.players[1].score).toBe(2);
  expect(tie.after.players[3].score).toBe(2);
  expect(tie.after.ball.holder).toBe(1);
});

test('08 four keys and four touch zones register per player; long-press repeat does not retrigger', async ({ page }) => {
  const heldZones = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll('.zone')).map((z) =>
        z.classList.contains('held'),
      ),
    );
  const waitZoneHeld = (id: number, value: boolean) =>
    page.waitForFunction(
      ({ id, value }) =>
        document.querySelectorAll('.zone')[id].classList.contains('held') === value,
      { id, value },
      { timeout: 5_000 },
    );
  const waitThrow = () =>
    page.waitForFunction(
      () => {
        const b = (window as any).__GAME_STATE__().ball;
        return b.flying === true && b.from === 0;
      },
      undefined,
      { timeout: 5_000 },
    );

  // Single key maps to its own player only (L -> P2).
  await fresh(page, { humans: 4 });
  await page.keyboard.down('KeyL');
  await waitZoneHeld(1, true);
  expect(await heldZones()).toEqual([false, true, false, false]);
  await page.keyboard.up('KeyL');
  await waitZoneHeld(1, false);

  // All four keys at once; holder charges; repeat keydowns do not
  // restart the charge (chargePower keeps growing instead of resetting).
  await fresh(page, { humans: 4 });
  for (const code of ['KeyA', 'KeyL', 'KeyV', 'KeyN']) await page.keyboard.down(code);
  await page.waitForFunction(
    () => (window as any).__GAME_STATE__().players[0].charging === true,
    undefined,
    { timeout: 5_000 },
  );
  await waitZoneHeld(3, true);
  expect(await heldZones()).toEqual([true, true, true, true]);
  // Sample mid-charge (power caps at 100; sampling late under load
  // would make "keeps growing" unobservable).
  await page.waitForFunction(
    () => {
      const p = (window as any).__GAME_STATE__().players[0];
      return p.charging && p.chargePower >= 5 && p.chargePower <= 60;
    },
    undefined,
    { timeout: 5_000 },
  );
  const powerBefore = await page.evaluate(
    () => (window as any).__GAME_STATE__().players[0].chargePower,
  );
  await page.evaluate(() => {
    for (let i = 0; i < 5; i++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', repeat: true }));
    }
  });
  await page.waitForFunction(
    (before) => (window as any).__GAME_STATE__().players[0].chargePower > before,
    powerBefore,
    { timeout: 5_000 },
  );
  const afterRepeat = await page.evaluate(() => {
    const s = (window as any).__GAME_STATE__();
    return { power: s.players[0].chargePower, charging: s.players[0].charging, flying: s.ball.flying };
  });
  expect(afterRepeat.charging).toBe(true);
  expect(afterRepeat.flying).toBe(false);
  expect(afterRepeat.power).toBeGreaterThan(powerBefore);
  for (const code of ['KeyA', 'KeyL', 'KeyV', 'KeyN']) await page.keyboard.up(code);
  await waitThrow();

  // Touch zones: single zone maps to its own player (zone 3 -> P3).
  await fresh(page, { humans: 4 });
  const zonePointer = (zone: number, type: string, pointerId: number) =>
    page.evaluate(
      ({ zone, type, pointerId }) => {
        document
          .querySelectorAll('.zone')
          [zone].dispatchEvent(
            new PointerEvent(type, { pointerId, pointerType: 'touch', bubbles: true }),
          );
      },
      { zone, type, pointerId },
    );
  await zonePointer(2, 'pointerdown', 101);
  await waitZoneHeld(2, true);
  expect(await heldZones()).toEqual([false, false, true, false]);
  await zonePointer(2, 'pointerup', 101);
  await waitZoneHeld(2, false);

  // All four zones at once, then release throws.
  await fresh(page, { humans: 4 });
  for (let z = 0; z < 4; z++) await zonePointer(z, 'pointerdown', 201 + z);
  await waitZoneHeld(3, true);
  expect(await heldZones()).toEqual([true, true, true, true]);
  for (let z = 0; z < 4; z++) await zonePointer(z, 'pointerup', 201 + z);
  await waitThrow();
});

test('09 obstacle pulse hitting the holder clears combo', async ({ page }) => {
  await fresh(page, { humans: 0, bots: 1, duration: 60, seed: 13 });
  const r = await drive(page, 'pulse');
  expect(r.before.tick).toBe(599);
  const holder = r.before.ball.holder;
  expect(holder).not.toBeNull();
  expect(r.before.players[holder].combo).toBeGreaterThanOrEqual(1);
  expect(r.after.tick).toBe(600);
  expect(r.pulseEvents.some((e: any) => e.type === 'pulse-hit' && e.player === holder)).toBe(true);
  expect(r.after.players[holder].combo).toBe(0);
});

test('10 ring speed changes happen and stay inside the speed table', async ({ page }) => {
  await fresh(page, { humans: 0, bots: 1, duration: 60 });
  const r = await drive(page, 'speed');
  expect(r.speedEvents.length).toBeGreaterThanOrEqual(1);
  for (const e of r.speedEvents) expect(SPEED_TABLE).toContain(e.discSpeed);
  expect(SPEED_TABLE).toContain(r.after.discSpeed);
  expect(r.after.discSpeed).toBe(r.speedEvents[r.speedEvents.length - 1].discSpeed);
});

test('11 shrink stages eliminate the lowest score, ring radius 10 -> 8 -> 6', async ({ page }) => {
  await fresh(page, { humans: 0, bots: 1, duration: 10 });
  const r = await drive(page, 'shrink');
  expect(r.radii).toEqual([10, 8, 6]);
  expect(r.eliminations).toHaveLength(2);
  expect(r.eliminations[0]).toMatchObject({ stage: 1, ringRadius: 8 });
  expect(r.eliminations[1]).toMatchObject({ stage: 2, ringRadius: 6 });
  for (const elim of r.eliminations) {
    const aliveScores = elim.scoresBefore.filter((p: any) => p.alive).map((p: any) => p.score);
    const eliminated = elim.scoresBefore.find((p: any) => p.id === elim.player);
    expect(eliminated.score).toBe(Math.min(...aliveScores));
  }
  expect(r.after.players.filter((p: any) => p.alive)).toHaveLength(2);
  expect(r.after.ringRadius).toBe(6);
});

test('12 bots fill to four players and complete a catch loop', async ({ page }) => {
  await fresh(page, { humans: 1, bots: 1, players: 4 });
  const r = await drive(page, 'bot-loop');
  expect(r.initial.players).toHaveLength(4);
  expect(r.initial.players.map((p: any) => p.bot)).toEqual([false, true, true, true]);
  expect(r.catchEvents.length).toBeGreaterThanOrEqual(1);
  expect(r.initial.players[r.catchEvents[0].player].bot).toBe(true);
  expect(r.after.ball.flying).toBe(false);
  expect(r.initial.players[r.after.ball.holder].bot).toBe(true);
  const botCatches = r.after.players
    .filter((p: any) => p.bot)
    .reduce((n: number, p: any) => n + p.catches + p.intercepts + p.rescues, 0);
  expect(botCatches).toBeGreaterThanOrEqual(1);
});

test('13 pause freezes tick and resume does not jump', async ({ page }) => {
  await fresh(page, { humans: 4 });
  await page.waitForFunction(
    () => (window as any).__GAME_STATE__().tick >= 10,
    undefined,
    { timeout: 5_000 },
  );
  await page.keyboard.press('KeyP');
  await page.waitForFunction(
    () => (window as any).__GAME_STATE__().phase === 'paused',
    undefined,
    { timeout: 5_000 },
  );
  const pausedTick = await page.evaluate(() => (window as any).__GAME_STATE__().tick);
  await page.waitForTimeout(300);
  const stillTick = await page.evaluate(() => (window as any).__GAME_STATE__().tick);
  expect(stillTick).toBe(pausedTick);
  await page.keyboard.press('KeyP');
  await page.waitForFunction(
    (t) => (window as any).__GAME_STATE__().tick > t,
    pausedTick,
    { timeout: 5_000 },
  );
  const resumedTick = await page.evaluate(() => (window as any).__GAME_STATE__().tick);
  // A catch-up burst after 300ms paused would add ~18 ticks at once;
  // allow generous scheduling slack but not a burst.
  expect(resumedTick - pausedTick).toBeLessThanOrEqual(30);
});

test('14 settlement ranking is correct, input locks, restart clears scores', async ({ page }) => {
  await fresh(page, { humans: 0, bots: 1, duration: 3 });
  const r = await drive(page, 'settlement');
  expect(r.settled.phase).toBe('settlement');
  const best = Math.max(...r.scores);
  const leaders = r.scores.filter((s: number) => s === best);
  if (leaders.length === 1) expect(r.settled.winner).toBe(r.scores.indexOf(best));
  else expect(r.settled.winner).toBeNull();
  // Input lock: 60 ticks of all-pressed after settlement change nothing.
  expect(r.afterLockedInput.phase).toBe('settlement');
  expect(r.afterLockedInput.tick).toBe(r.settled.tick);
  expect(r.afterLockedInput.players.map((p: any) => p.score)).toEqual(r.scores);
  // Ranking DOM matches state, sorted descending.
  await page.waitForFunction(
    () => document.querySelectorAll('#ranking li').length === 4,
    undefined,
    { timeout: 5_000 },
  );
  const ranking = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#ranking li')).map((li) => ({
      player: Number((li as HTMLElement).dataset.player),
      score: Number((li as HTMLElement).dataset.score),
    })),
  );
  expect(ranking.map((x) => x.score)).toEqual([...r.scores].sort((a, b) => b - a));
  for (const row of ranking) expect(r.scores[row.player - 1]).toBe(row.score);
  // Restart via the real button clears scores and resumes play.
  await page.click('#restart');
  await page.waitForFunction(
    () => {
      const s = (window as any).__GAME_STATE__();
      return s.phase === 'playing' && s.players.every((p: any) => p.score === 0);
    },
    undefined,
    { timeout: 5_000 },
  );
});

test('15 offline zero external requests, zero console/page errors, engine present', async ({ page }, testInfo) => {
  const collectors = await openGame(page, { humans: 1, bots: 1, duration: 10 });
  const info = await requireHook(page);
  await drive(page, 'bot-run');
  await page.waitForTimeout(300); // let any late request/error surface
  const engineErrorVisible = await page.evaluate(() => {
    const el = document.getElementById('engine-error');
    return !!el && getComputedStyle(el).display !== 'none' && el.textContent!.trim() !== '';
  });
  testInfo.annotations.push(
    { type: 'external-requests', description: JSON.stringify(collectors.external) },
    { type: 'console-errors', description: JSON.stringify(collectors.consoleErrors) },
    { type: 'page-errors', description: JSON.stringify(collectors.pageErrors) },
    { type: 'engine-version', description: String(info.engineVersion) },
  );
  const failures: string[] = [];
  if (collectors.external.length) failures.push(`external requests: ${collectors.external.join(', ')}`);
  if (collectors.consoleErrors.length) failures.push(`console errors: ${collectors.consoleErrors.join(' | ')}`);
  if (collectors.pageErrors.length) failures.push(`page errors: ${collectors.pageErrors.join(' | ')}`);
  if (!/^2\./.test(String(info.engineVersion))) {
    failures.push(
      `engineVersion=${info.engineVersion} (expected PlayCanvas v2.x; ` +
        'vendor/playcanvas.min.js missing or not loaded)',
    );
  }
  if (engineErrorVisible) failures.push('#engine-error overlay is visible');
  expect(failures, failures.join('\n')).toEqual([]);
});

test('16 HUD scores/timer/phase match __GAME_STATE__, engine v2.x', async ({ page }, testInfo) => {
  await fresh(page, { humans: 1, bots: 1, duration: 60 });
  await drive(page, 'bot-run');
  await page.keyboard.press('KeyP'); // freeze state so HUD and state can be compared
  await page.waitForFunction(
    () => (window as any).__GAME_STATE__().phase === 'paused',
    undefined,
    { timeout: 5_000 },
  );
  await page.waitForTimeout(200); // HUD refresh while paused
  const dom = await page.evaluate(() => {
    const w = window as any;
    const state = w.__GAME_STATE__();
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    return {
      state,
      timer: document.getElementById('timer')!.textContent,
      phase: document.getElementById('phase')!.textContent,
      scores: Array.from(document.querySelectorAll('#scores .player-card')).map((el) => ({
        player: Number((el as HTMLElement).dataset.player),
        score: Number((el as HTMLElement).dataset.score),
      })),
      canvasWidth: rect.width,
      canvasHeight: rect.height,
    };
  });
  testInfo.annotations.push({
    type: 'engine-version',
    description: String(dom.state.engineVersion),
  });
  const failures: string[] = [];
  if (dom.timer !== String(Math.ceil(dom.state.timeLeftSec))) {
    failures.push(`HUD timer ${dom.timer} != ceil(timeLeftSec)=${Math.ceil(dom.state.timeLeftSec)}`);
  }
  if ((dom.phase || '').toLowerCase() !== dom.state.phase) {
    failures.push(`HUD phase ${dom.phase} != state ${dom.state.phase}`);
  }
  if (dom.scores.length !== dom.state.players.length) {
    failures.push(`HUD score cards ${dom.scores.length} != players ${dom.state.players.length}`);
  }
  for (const row of dom.scores) {
    if (dom.state.players[row.player].score !== row.score) {
      failures.push(`HUD P${row.player + 1} score ${row.score} != state ${dom.state.players[row.player].score}`);
    }
  }
  if (!/^2\./.test(String(dom.state.engineVersion))) {
    failures.push(
      `engineVersion=${dom.state.engineVersion} (expected PlayCanvas v2.x; ` +
        'vendor/playcanvas.min.js missing or not loaded)',
    );
  }
  if (!(dom.canvasWidth > 0 && dom.canvasHeight > 0)) failures.push('canvas has zero size');
  // Anti-cheat pixel sanity: confirm rendered frame is genuinely non-black/non-blank.
  const shotBuf = await page.screenshot();
  const dataUrl = `data:image/png;base64,${shotBuf.toString('base64')}`;
  const shotStats = await page.evaluate(async (src) => {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('failed to decode screenshot PNG'));
      img.src = src;
    });
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    let bright = 0;
    let n = 0;
    const buckets = new Set<number>();
    for (let i = 0; i < d.length; i += 16) {
      const r = d[i];
      const gr = d[i + 1];
      const b = d[i + 2];
      const l = (r + gr + b) / 3;
      sum += l;
      if (l > 40) bright += 1;
      buckets.add(((r >> 5) << 6) | ((gr >> 5) << 3) | (b >> 5));
      n += 1;
    }
    return {
      width: img.width,
      height: img.height,
      meanLuma: +(sum / n).toFixed(2),
      brightRatio: +(bright / n).toFixed(4),
      rgbBuckets: buckets.size,
    };
  }, dataUrl);
  testInfo.annotations.push({
    type: 'screenshot-stats',
    description: JSON.stringify(shotStats),
  });
  if (!(shotStats.meanLuma > 5 && shotStats.brightRatio > 0.05 && shotStats.rgbBuckets >= 4)) {
    failures.push(`rendered frame appears blank/black: ${JSON.stringify(shotStats)}`);
  }
  expect(failures, failures.join('\n')).toEqual([]);
});
