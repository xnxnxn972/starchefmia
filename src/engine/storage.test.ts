import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Persist = typeof import('./persist');
type Progress = typeof import('./progress');
type Storage_ = typeof import('./storage');
let persist: Persist, progress: Progress, storage: Storage_;

function working() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}
const refuse = () => {
  throw new DOMException('refused', 'SecurityError');
};

/** A fresh page load: module memory is gone, only the browser's storage survives. */
async function loadPage() {
  vi.resetModules();
  storage = await import('./storage');
  persist = await import('./persist');
  progress = await import('./progress');
}

beforeEach(loadPage);
afterEach(() => vi.unstubAllGlobals());

const blocked: [string, () => unknown][] = [
  ['every access throws', () => ({ getItem: refuse, setItem: refuse, removeItem: refuse })],
  ['only saving throws', () => ({ ...working(), setItem: refuse })],
  ['saving is silently dropped', () => ({ ...working(), setItem: () => {} })],
  ['there is no storage at all', () => null],
];

describe.each(blocked)('when the browser will not save: %s', (_name, make) => {
  beforeEach(() => vi.stubGlobal('localStorage', make()));

  it('adds up stars and games while the page is open', () => {
    progress.creditGame(1, 438);
    progress.creditGame(2, 436);
    progress.creditGame(3, 444);
    expect(progress.loadStars()).toMatchObject({ totalHundredths: 1318, games: 3 });
  });

  it('reaches the bonus round in the second game', () => {
    expect(persist.mealsPlayed()).toBe(0);
    persist.recordMeal(1);
    progress.creditGame(1, 438);
    expect(persist.mealsPlayed()).toBe(1);
    persist.recordMeal(2);
    persist.recordMeal(2); // the same game never counts twice
    expect(persist.mealsPlayed()).toBe(2);
  });

  it('remembers the personal best and settings', () => {
    const best = { hundredths: 450, savedCents: 0, dishIds: [], date: '2026-12-26' };
    expect(persist.recordBest(best)).toBe(true);
    expect(persist.recordBest({ ...best, hundredths: 400 })).toBe(false);
    persist.savePrefs({ muted: true, reduceMotion: false, restaurantName: 'Mia' });
    expect(persist.loadPrefs()).toMatchObject({ muted: true, restaurantName: 'Mia' });
  });

  it('starts over after a reload', async () => {
    progress.creditGame(1, 438);
    await loadPage();
    expect(progress.loadStars().totalHundredths).toBe(0);
  });
});

describe('when saving works', () => {
  it('keeps progress across a reload', async () => {
    vi.stubGlobal('localStorage', working());
    progress.creditGame(1, 438);
    persist.recordMeal(1);
    await loadPage();
    expect(progress.loadStars().totalHundredths).toBe(438);
    expect(persist.mealsPlayed()).toBe(1);
  });

  it('saves again once the browser allows it, and removes what was cleared', () => {
    const s = working();
    let full = true;
    vi.stubGlobal('localStorage', { ...s, setItem: (k: string, v: string) => (full ? refuse() : s.setItem(k, v)) });
    storage.writeStored('k', 1);
    expect(storage.readStored('k')).toBe(1);
    full = false;
    storage.writeStored('k', 2);
    expect(s.data.get('k')).toBe('2');
    storage.writeStored('k', null);
    expect(storage.readStored('k')).toBeNull();
    expect(s.data.has('k')).toBe(false);
  });
});
