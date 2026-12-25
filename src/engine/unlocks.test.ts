import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { catalog, getDish, minCostByCourse, UNLOCKABLES, validateCatalog } from './catalog';
import { candidatePairs, finishReveal, isLegal, newRun, purchase, RunState, sanitizeRestored } from './engine';
import { creditGame, goalProgress, loadStars, nextUnlock, unlockedIds } from './progress';

const ALL = UNLOCKABLES.map((d) => d.id);

describe('reward dishes', () => {
  it('are valid, one per cuisine, at 20/50/100/200/500/1000 stars', () => {
    expect(validateCatalog()).toEqual([]);
    expect(UNLOCKABLES.map((d) => d.unlockStars)).toEqual([20, 50, 100, 200, 500, 1000]);
    expect(new Set(UNLOCKABLES.map((d) => d.cuisine)).size).toBe(6);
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
    expect(nextUnlock(0)).toEqual({ dish: UNLOCKABLES[0], starsLeft: 20 });
    let seed = 1000;
    const unlockedAt: number[] = [];
    for (let i = 0; i < 11; i++) {
      const c = creditGame(seed++, 460); // 4.60 stars
      if (c.newlyUnlocked.length) unlockedAt.push(i + 1);
    }
    expect(unlockedAt).toEqual([5, 11]); // 5 × 4.60 = 23 stars, 11 × 4.60 = 50.6
    expect(unlockedIds(loadStars().totalHundredths)).toEqual(['mx-appetizer-04', 'fr-dessert-04']);
    // The same game again (a refresh) changes nothing.
    const total = loadStars().totalHundredths;
    creditGame(1005, 460);
    expect(loadStars().totalHundredths).toBe(total);
    expect(loadStars().games).toBe(11);
  });

  it('fills the bar with the total as a share of the next goal', () => {
    expect(goalProgress(0)).toBe(0);
    expect(goalProgress(1000)).toBe(0.5); // 10 of 20
    expect(goalProgress(2000)).toBe(0.4); // the 20-star dish is unlocked: 20 of 50
    expect(goalProgress(5000)).toBe(0.5); // 50 of 100
    expect(goalProgress(100000)).toBe(1); // everything unlocked
  });

  const names = (seed: number) => creditGame(seed, 450).newlyUnlocked.map((d) => d.id);

  it('announces a dish added later once to players already past its milestone', () => {
    // A bank saved by the version with five rewards, 60 stars in: the tart was announced then.
    store.set('fsc.stars.v1', JSON.stringify({ totalHundredths: 6000, games: 13, counted: [1] }));
    expect(names(2001)).toEqual(['mx-appetizer-04']);
    expect(names(2002)).toEqual([]);
    expect(loadStars().totalHundredths).toBe(6900);
  });

  it('announces it together with a milestone reached in the same game', () => {
    store.set('fsc.stars.v1', JSON.stringify({ totalHundredths: 4700, games: 10, counted: [] }));
    expect(names(2101)).toEqual(['mx-appetizer-04', 'fr-dessert-04']);
    expect(names(2102)).toEqual([]);
  });
});
