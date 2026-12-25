/**
 * Quick Service: a 10-second matching game that can add up to $5 to the current meal.
 * Pure rules only (no DOM, no timers). The run stores everything, so a refresh resumes the
 * same orders with the same answers and time left, and can't pay twice.
 */
import { catalog, COURSES, Dish, getDish } from './catalog';
import { nextFloat } from './rng';

export const BONUS = {
  enabled: true,
  /** The player's 2nd game, then every 4th one after it: 2, 6, 10, 14… */
  firstGame: 2,
  everyGames: 4,
  /** Offered once this many dishes are served. */
  afterPick: 3,
  orders: 3,
  choices: 3,
  /** For all the orders together. */
  totalMs: 10000,
  /** Total payout by number of correct orders. */
  rewardCents: [0, 100, 200, 500],
};

export interface BonusOrder {
  target: string;
  /** Dish ids in display order; exactly one is the target. */
  choices: string[];
}

export interface BonusState {
  /** due: this game gets the bonus, not reached yet. */
  status: 'due' | 'offered' | 'playing' | 'done';
  orders: BonusOrder[];
  /** The dish tapped for each order; null = not answered. An answer never changes. */
  answers: (string | null)[];
  msLeft: number;
  /** Set when done. unavailable: the pictures couldn't load. */
  outcome?: 'played' | 'skipped' | 'unavailable';
}

export function isBonusGame(gameNumber: number): boolean {
  return BONUS.enabled && gameNumber >= BONUS.firstGame && (gameNumber - BONUS.firstGame) % BONUS.everyGames === 0;
}

export function dueBonus(): BonusState {
  return { status: 'due', orders: [], answers: [], msLeft: BONUS.totalMs };
}

/**
 * Three orders from three different courses, so no dish repeats. The wrong choices come from
 * the target's own course: similar plates, so the player has to know the dish from its name.
 * Uses its own random stream, so the main game's inspirations are the same with or without it.
 */
export function makeOrders(seed: number, unlocked: string[]): BonusOrder[] {
  let state = (seed ^ 0x9e3779b9) >>> 0;
  const shuffle = <T>(items: T[]): T[] => {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const [f, next] = nextFloat(state);
      state = next;
      const j = Math.floor(f * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const menu: Dish[] = [...catalog.dishes, ...unlocked.map(getDish)].filter((d) => d.imageSrc);
  return shuffle(COURSES)
    .slice(0, BONUS.orders)
    .map((course) => {
      const picked: Dish[] = [];
      for (const d of shuffle(menu.filter((x) => x.course === course))) {
        // Two dishes share the name "Creamy Tomato Soup": never put both in one order.
        if (picked.length < BONUS.choices && !picked.some((p) => p.name === d.name)) picked.push(d);
      }
      return { target: picked[0].id, choices: shuffle(picked.map((d) => d.id)) };
    });
}

export function correctCount(b: BonusState): number {
  return b.orders.filter((o, i) => b.answers[i] === o.target).length;
}

/** What this bonus has paid: derived from the answers, so it can never be added twice. */
export function bonusCents(b: BonusState | undefined): number {
  return b?.status === 'done' && b.outcome === 'played' ? BONUS.rewardCents[correctCount(b)] : 0;
}

/** Checks a restored bonus. `allowed` says whether a dish may appear in this run. */
export function validBonus(b: BonusState, picks: number, inBonusPhase: boolean, allowed: (id: string) => boolean): boolean {
  if (!b || typeof b !== 'object' || !Array.isArray(b.orders) || !Array.isArray(b.answers)) return false;
  if (b.status === 'due') return !inBonusPhase && picks <= BONUS.afterPick;
  if (!['offered', 'playing', 'done'].includes(b.status)) return false;
  if (b.status !== 'done' && !inBonusPhase) return false;
  if (inBonusPhase ? picks !== BONUS.afterPick : picks < BONUS.afterPick) return false;
  if (!Number.isFinite(b.msLeft) || b.msLeft < 0 || b.msLeft > BONUS.totalMs) return false;
  if (b.orders.length !== BONUS.orders || b.answers.length !== BONUS.orders) return false;
  return b.orders.every((o, i) => {
    const ids = o.choices;
    if (!Array.isArray(ids) || new Set(ids).size !== BONUS.choices || !ids.includes(o.target)) return false;
    return ids.every(allowed) && (b.answers[i] === null || ids.includes(b.answers[i]!));
  });
}
