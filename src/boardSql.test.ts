import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalog } from './engine/catalog';

/**
 * The leaderboard server scores menus from its own copy of the dishes (sc_dishes) and
 * rejects any menu with a dish it doesn't know. If this fails, run
 * `python tools/gen_board_sql.py .` and then run the SQL in the Supabase editor.
 */
describe('leaderboard SQL', () => {
  it('has a matching row for every dish, reward dishes included', () => {
    const sql = readFileSync('supabase/starchef-leaderboard.sql', 'utf8');
    const rows = [...sql.matchAll(/^\s*\('([a-z]{2}-[a-z]+-\d+)', '([a-z]+)', (\d+), (\d+)\)/gm)].map(
      ([, id, course, cost, rating]) => ({ id, course, costCents: Number(cost), ratingTenths: Number(rating) }),
    );
    const dishes = [...catalog.dishes, ...catalog.unlockables].map(({ id, course, costCents, ratingTenths }) => ({
      id,
      course,
      costCents,
      ratingTenths,
    }));
    expect(rows).toEqual(dishes);
  });
});
