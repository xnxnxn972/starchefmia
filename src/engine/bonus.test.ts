import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BONUS, bonusCents, isBonusGame, makeOrders } from './bonus';
import { catalog, getDish, UNLOCKABLES } from './catalog';
import {
  answerBonus,
  continueAfterBonus,
  finishReveal,
  finishServing,
  isLegal,
  newRun,
  purchase,
  remainingCents,
  RunState,
  sanitizeRestored,
  skipBonus,
  startBonus,
  tickBonus,
} from './engine';
import { mealsPlayed, recordMeal } from './persist';
import { creditGame } from './progress';

const ALL = UNLOCKABLES.map((d) => d.id);
const BASE = catalog.config.budgetCents;

/** Serves one dish: the dearest one allowed (the hardest case for finishing a meal). */
function serveOne(run: RunState): RunState {
  const legal = run.offer!.dishIds.filter((id) => isLegal(run, id));
  expect(legal.length).toBeGreaterThan(0);
  const pick = legal.reduce((a, b) => (getDish(b).costCents > getDish(a).costCents ? b : a));
  return finishServing((purchase(run, pick) as { run: RunState }).run);
}

function toBonus(seed: number, unlocked: string[] = []): RunState {
  let run = newRun(seed, unlocked, true);
  for (let i = 0; i < BONUS.afterPick; i++) run = serveOne(finishReveal(run));
  return run;
}

function play(run: RunState, right: number): RunState {
  let r = startBonus(run);
  r.bonus!.orders.forEach((o, i) => {
    r = answerBonus(r, i, i < right ? o.target : o.choices.find((c) => c !== o.target)!, 5000 - i * 1000);
  });
  return r;
}

const reload = (run: RunState) => sanitizeRestored(JSON.parse(JSON.stringify(run)));

describe('Quick Service schedule', () => {
  it('comes in the 2nd game and every 4th one after it', () => {
    const games = Array.from({ length: 20 }, (_, i) => i + 1).filter(isBonusGame);
    expect(games).toEqual([2, 6, 10, 14, 18]);
  });
});

describe('Quick Service orders', () => {
  it('three orders, three different choices each, one match, no dish twice', () => {
    const positions = [0, 0, 0];
    for (let seed = 1; seed <= 2000; seed++) {
      const orders = makeOrders(seed * 7919, seed % 2 ? ALL : []);
      expect(orders).toHaveLength(3);
      expect(new Set(orders.flatMap((o) => o.choices)).size).toBe(9);
      for (const o of orders) {
        expect(o.choices.filter((c) => c === o.target)).toHaveLength(1);
        expect(new Set(o.choices.map((c) => getDish(c).name)).size).toBe(3);
        positions[o.choices.indexOf(o.target)]++;
        if (seed % 2 === 0) for (const c of o.choices) expect(ALL).not.toContain(c);
      }
    }
    for (const n of positions) expect(n / 6000).toBeCloseTo(1 / 3, 1);
  });

  it('does not change the inspirations of the meal', () => {
    const withIt = continueAfterBonus(play(toBonus(42), 3));
    let without = newRun(42);
    for (let i = 0; i < 3; i++) without = serveOne(finishReveal(without));
    expect(withIt.offer).toEqual(without.offer);
    expect(withIt.rng).toBe(without.rng);
  });
});

describe('Quick Service play', () => {
  it('appears after the third dish only, and only in bonus games', () => {
    const run = toBonus(5);
    expect(run.phase).toBe('bonus');
    expect(run.picks).toHaveLength(3);
    let plain = newRun(5);
    for (let i = 0; i < 3; i++) plain = serveOne(finishReveal(plain));
    expect(plain.phase).toBe('revealing');
  });

  it.each([[0, 0], [1, 100], [2, 200], [3, 500]])('%i correct adds %i cents', (right, cents) => {
    const before = toBonus(11);
    const after = play(before, right);
    expect(after.bonus!.status).toBe('done');
    expect(bonusCents(after.bonus)).toBe(cents);
    expect(after.budgetCents).toBe(BASE + cents);
    expect(remainingCents(after)).toBe(remainingCents(before) + cents);
  });

  it('keeps the first choice for an order', () => {
    const run = startBonus(toBonus(3));
    const [o] = run.bonus!.orders;
    const wrong = o.choices.find((c) => c !== o.target)!;
    const once = answerBonus(run, 0, wrong, 6000);
    expect(answerBonus(once, 0, o.target, 5900)).toBe(once);
    expect(answerBonus(run, 0, 'not-a-choice', 6000)).toBe(run);
  });

  it('time up: unanswered orders are misses, answered ones still pay', () => {
    let run = startBonus(toBonus(9));
    run = answerBonus(run, 1, run.bonus!.orders[1].target, 3000);
    expect(tickBonus(run, 4000)).toBe(run); // the clock never goes back up
    run = tickBonus(run, 0);
    expect(run.bonus!.status).toBe('done');
    expect(run.budgetCents).toBe(BASE + 100);
    expect(answerBonus(run, 0, run.bonus!.orders[0].target, 0)).toBe(run);
  });

  it('pays once, whatever is repeated', () => {
    const done = play(toBonus(21), 3);
    expect(tickBonus(done, 0)).toBe(done);
    expect(startBonus(done)).toBe(done);
    expect(skipBonus(done, 'skipped')).toBe(done);
    const on = continueAfterBonus(done);
    expect(on.phase).toBe('revealing');
    expect(continueAfterBonus(on)).toBe(on);
    expect(on.budgetCents).toBe(BASE + 500);
  });

  it('skipping pays nothing and moves on', () => {
    const run = skipBonus(toBonus(8), 'skipped');
    expect(run.phase).toBe('revealing');
    expect(run.budgetCents).toBe(BASE);
  });
});

describe('Quick Service and the saved game', () => {
  it('every step survives a reload unchanged', () => {
    const offered = toBonus(77, ALL);
    const playing = answerBonus(startBonus(offered), 0, offered.bonus!.orders[0].target, 5200);
    const done = play(offered, 2);
    const on = continueAfterBonus(done);
    for (const r of [newRun(77, ALL, true), offered, playing, done, on, skipBonus(offered, 'skipped')]) expect(reload(r)).toEqual(r);
  });

  it('rejects a save whose money does not match its answers', () => {
    const done = play(toBonus(77), 1);
    expect(reload({ ...done, budgetCents: BASE + 500 })).toBeNull();
    expect(reload({ ...newRun(1), budgetCents: BASE + 500 })).toBeNull();
    expect(reload({ ...done, bonus: undefined })).toBeNull();
  });

  it('still accepts games saved before the bonus existed', () => {
    const old = newRun(1);
    expect('bonus' in old).toBe(false);
    expect(reload(old)).toEqual(old);
  });

  it('every meal can be finished, for any result', () => {
    for (let seed = 1; seed <= 400; seed++) {
      let run = toBonus(seed * 104729, seed % 2 ? ALL : []);
      run = seed % 5 === 4 ? skipBonus(run, 'skipped') : continueAfterBonus(play(run, seed % 4));
      while (run.phase !== 'results') run = serveOne(finishReveal(run));
      expect(run.picks).toHaveLength(5);
      expect(run.spentCents).toBeLessThanOrEqual(run.budgetCents);
      expect(reload(run)).toEqual(run);
    }
  }, 60_000);
});

describe('counting games', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('counts each game once', () => {
    expect(mealsPlayed()).toBe(0);
    recordMeal(1);
    recordMeal(1);
    expect(mealsPlayed()).toBe(1);
    recordMeal(2);
    expect(mealsPlayed()).toBe(2);
  });

  it('existing players carry on from the games they have finished', () => {
    creditGame(10, 400);
    creditGame(11, 420);
    expect(mealsPlayed()).toBe(2);
    recordMeal(11); // reopening the last finished game doesn't count it again
    expect(mealsPlayed()).toBe(2);
    recordMeal(12);
    expect(mealsPlayed()).toBe(3);
  });
});
