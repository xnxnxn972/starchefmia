/**
 * Long-term progression: every finished game adds its restaurant rating (e.g. 4.48 stars)
 * to the player's total. Reaching a milestone unlocks a reward dish (catalog.unlockables,
 * each with its own `unlockStars`), which can then be offered in future games.
 *
 * Stored in this browser only, like the personal best. Unlocks are derived from the total,
 * so they can never disagree with it.
 */
import { Dish, UNLOCKABLES } from './catalog';

const KEY = 'fsc.stars.v1';
/** Seeds of games already counted, so a refresh on the results screen never counts twice. */
const MAX_REMEMBERED = 50;

export interface StarBank {
  /** Total stars earned, in hundredths (12345 = 123.45 stars). */
  totalHundredths: number;
  games: number;
  counted: number[];
  /** Reward dishes the player has been told about. Missing in banks saved before 25 Dec 2026. */
  announced?: string[];
}

/** Rewards added after launch, below milestones some players had already passed. */
const ADDED_LATER = new Set(['mx-appetizer-04']);

/** What an older bank had already announced: everything it reached, except dishes added since. */
function alreadyAnnounced(bank: StarBank): string[] {
  return bank.announced ?? unlockedIds(bank.totalHundredths).filter((id) => !ADDED_LATER.has(id));
}

function empty(): StarBank {
  return { totalHundredths: 0, games: 0, counted: [] };
}

export function loadStars(): StarBank {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && Number.isFinite(raw.totalHundredths) && raw.totalHundredths >= 0 && Array.isArray(raw.counted)) {
      return { totalHundredths: Math.floor(raw.totalHundredths), games: Number(raw.games) || 0, counted: raw.counted.slice(-MAX_REMEMBERED), ...(Array.isArray(raw.announced) ? { announced: raw.announced } : {}) };
    }
  } catch {
    /* no storage or bad data: start from zero */
  }
  return empty();
}

function save(bank: StarBank) {
  try {
    localStorage.setItem(KEY, JSON.stringify(bank));
  } catch {
    /* storage unavailable: progress just won't persist */
  }
}

/** Whole stars, rounded down: what the counter shows and what milestones compare against. */
export function wholeStars(totalHundredths: number): number {
  return Math.floor(totalHundredths / 100);
}

export function unlockedDishes(totalHundredths: number): Dish[] {
  return UNLOCKABLES.filter((d) => wholeStars(totalHundredths) >= d.unlockStars!);
}

export function unlockedIds(totalHundredths: number): string[] {
  return unlockedDishes(totalHundredths).map((d) => d.id);
}

/** The next reward still ahead, with how many stars are left to reach it; null when all are unlocked. */
export function nextUnlock(totalHundredths: number): { dish: Dish; starsLeft: number } | null {
  const dish = UNLOCKABLES.find((d) => wholeStars(totalHundredths) < d.unlockStars!);
  return dish ? { dish, starsLeft: dish.unlockStars! - wholeStars(totalHundredths) } : null;
}

/** How full the bar is, 0 to 1: the total as a share of the next goal, so 20 stars toward a dish at 50 is 0.4. */
export function goalProgress(totalHundredths: number): number {
  const next = nextUnlock(totalHundredths);
  return next ? totalHundredths / (next.dish.unlockStars! * 100) : 1;
}

export interface GameCredit {
  before: number;
  after: number;
  /**
   * Reward dishes to announce after this game (usually none): the ones it unlocked, plus any
   * added to the game since, at a milestone the player had already passed.
   */
  newlyUnlocked: Dish[];
  /** False when this game had already been counted (refresh on the results screen). */
  counted: boolean;
}

/** This page load's credits, so re-renders (and React StrictMode) see the same result. */
const creditedThisLoad = new Map<number, GameCredit>();

/** Add one finished game's rating to the total. Idempotent per game seed. */
export function creditGame(seed: number, hundredths: number): GameCredit {
  const seen = creditedThisLoad.get(seed);
  if (seen) return seen;
  const result = creditOnce(seed, hundredths);
  creditedThisLoad.set(seed, result);
  return result;
}

function creditOnce(seed: number, hundredths: number): GameCredit {
  const bank = loadStars();
  const before = bank.totalHundredths;
  if (bank.counted.includes(seed)) {
    return { before, after: before, newlyUnlocked: [], counted: false };
  }
  const after = before + Math.max(0, Math.round(hundredths));
  const had = new Set(alreadyAnnounced(bank));
  save({
    totalHundredths: after,
    games: bank.games + 1,
    counted: [...bank.counted, seed].slice(-MAX_REMEMBERED),
    announced: unlockedIds(after),
  });
  return { before, after, newlyUnlocked: unlockedDishes(after).filter((d) => !had.has(d.id)), counted: true };
}
