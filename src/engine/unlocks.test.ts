import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { catalog, getDish, minCostByCourse, UNLOCKABLES, validateCatalog } from './catalog';
import { candidatePairs, finishReveal, isLegal, newRun, purchase, RunState, sanitizeRestored } from './engine';
import { creditGame, loadStars, nextUnlock, unlockedIds } from './progress';

const ALL = UNLOCKABLES.map((d) => d.id);

describe('reward dishes', () => {
  it('are valid, one per course, at 50/100/200/500/1000 stars', () => {
    expect(validateCatalog()).toEqual([]);
    expect(UNLOCKABLES.map((d) => d.unlockStars)).toEqual([50, 100, 200, 500, 1000]);
    expect(new Set(UNLOCKABLES.map((d) => d.course)).size).toBe(5);
  });

  it('each beats the base catalog average stars per dollar', () => {
    const per = (d: { ratingTenths: number; costCents: number }) => d.ratingTenths / 10 / (d.costCents / 100);
    const avg = catalog.dishes.reduce((s, d) => s + per(d), 0) / catalog.dishes.length;
    for (const d of UNLOCKABLES) expect(per(d), d.id).toBeGreaterThan(avg);
  });

  it('do not change the completion reserve', () => {
    expect(minCostByCourse.main).toBe(1000);
  });

  it('are never offered before they are unlocked', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const run = newRun(seed);
      for (const c of candidatePairs(run)) for (const id of c.matching) expect(ALL).not.toContain(id);
    }
  });

  it('join their cuisine pairs once unlocked, and can be served', () => {
    const run = newRun(7, ALL);
    const ids = new Set(candidatePairs(run).flatMap((c) => c.matching));
    for (const id of ALL) expect(ids.has(id), id).toBe(true);
    // Play many unlocked runs: no dead ends, and reward dishes do get bought.
    let bought = 0;
    for (let seed = 1; seed <= 500; seed++) {
      let r: RunState = finishReveal(newRun(seed, ALL));
      while (r.phase !== 'results') {
        const legal = r.offer!.dishIds.filter((id) => isLegal(r, id));
        expect(legal.length).toBeGreaterThan(0);
        const pick = legal.find((id) => ALL.includes(id)) ?? legal[0];
        const res = purchase(r, pick);
        expect(res.ok).toBe(true);
        r = res.run.phase === 'serving' ? { ...res.run, phase: res.run.picks.length >= 5 ? 'results' : 'choosing' } : res.run;
        if (r.picks.length < 5) expect(r.spentCents).toBeLessThanOrEqual(r.budgetCents);
      }
      bought += r.picks.filter((id) => ALL.includes(id)).length;
    }
    expect(bought).toBeGreaterThan(0);
  });

  it('restore rejects a reward dish that was not unlocked for the run', () => {
    const run = finishReveal(newRun(11, ALL));
    const reward = run.offer!.dishIds.find((id) => ALL.includes(id));
    const tampered = { ...run, unlocked: [] };
    if (reward) expect(sanitizeRestored(tampered)).toBeNull();
    expect(sanitizeRestored({ ...run, unlocked: ['not-a-dish'] })).toBeNull();
    expect(sanitizeRestored(run)).not.toBeNull();
    expect(getDish('in-main-04').costCents).toBe(800);
  });
});

describe('star bank', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
  });
  afterEach(() => delete (globalThis as { localStorage?: unknown }).localStorage);

  it('adds each game once and unlocks at the milestones', () => {
    expect(nextUnlock(0)).toEqual({ dish: UNLOCKABLES[0], starsLeft: 50 });
    let seed = 1000;
    let unlockedAt = 0;
    for (let i = 0; i < 11; i++) {
      const c = creditGame(seed++, 460); // 4.60 stars
      if (c.newlyUnlocked.length) unlockedAt = i + 1;
    }
    expect(unlockedAt).toBe(11); // 11 × 4.60 = 50.6 stars
    expect(unlockedIds(loadStars().totalHundredths)).toEqual(['fr-dessert-04']);
    // The same game again (a refresh) changes nothing.
    const total = loadStars().totalHundredths;
    creditGame(1005, 460);
    expect(loadStars().totalHundredths).toBe(total);
    expect(loadStars().games).toBe(11);
  });
});
